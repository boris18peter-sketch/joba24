// Meta App Events bridge — JS → native (iOS/Android) via Capacitor plugin.
// No-op on web (Meta App Events SDK requires native iOS/Android).
import { Capacitor, registerPlugin } from '@capacitor/core';

const MetaAppEventsNative = registerPlugin('MetaAppEvents', {
  web: () => Promise.resolve({
    logEvent: () => {},
    setUserId: () => {},
    requestATT: () => Promise.resolve({ status: 3 }),
  }),
});

// ── STANDARD EVENTS USE THEIR RESERVED RAW NAMES ──────────────────────────
// A standard Meta event is identified by the RESERVED string Meta assigned it,
// not by its display name: CompleteRegistration is `fb_mobile_complete_registration`
// and Purchase is `fb_mobile_purchase`. Sending "CompleteRegistration" creates a
// CUSTOM event that merely shares the display name, which an ad set optimising on
// the standard event never sees.
//
// These names are sent as-is and understood by both native SDKs (they are exactly
// what the SDKs' own constants contain), so the same code is correct on iOS and
// Android without a platform-specific mapping. Custom Joba24 events keep their
// own readable names, which is correct — they have no standard equivalent.
export const MetaEvents = {
  CompleteRegistration: 'fb_mobile_complete_registration',
  Purchase: 'fb_mobile_purchase',
  WorkerProfileCompleted: 'WorkerProfileCompleted',
  LocationEnabled: 'LocationEnabled',
  NotificationsEnabled: 'NotificationsEnabled',
  KYCCompleted: 'KYCCompleted',
};

/**
 * Log a Meta App Event. No-op on web.
 * @param {string} eventName — standard or custom event name
 * @param {object} params — event parameters
 * @param {number|null} valueToSum — numeric value to sum (e.g. price)
 */
export async function trackMetaEvent(eventName, params = {}, valueToSum = null) {
  if (Capacitor.getPlatform() === 'web') return;
  try {
    // ── MONEY EVENTS NEED META'S OWN PARAMETER NAME ───────────────────────
    // A purchase carrying a value but no currency is reported by Meta as an
    // invalid price, and an ad set optimising on Purchase then has nothing to
    // learn from. The generic analytics layer sends `currency` (the name every
    // other provider uses), while Meta's SDK reads the reserved `fb_currency`:
    // a parameter called `currency` is stored as a custom field and ignored.
    //
    // Normalising here fixes EVERY money event on both platforms at once,
    // instead of each caller having to remember the reserved name.
    const outgoing = params?.currency && !params.fb_currency
      ? { ...params, fb_currency: params.currency }
      : params;
    await MetaAppEventsNative.logEvent({ name: eventName, params: outgoing, valueToSum });
  } catch {
    // Silent fail — events are non-critical, app must not break
  }
}

/**
 * Log a Meta App Event and REPORT whether the native SDK accepted it.
 *
 * `trackMetaEvent` above swallows failures, which is right for decorative
 * events but wrong for a conversion the ad campaign optimises on: a swallowed
 * failure is indistinguishable from a delivery, so the caller can never know to
 * retry. This variant resolves `{ sent: true }` only when the native bridge
 * confirmed the event.
 *
 * @returns {Promise<{ sent: boolean, reason?: string }>}
 */
export async function trackMetaEventConfirmed(eventName, params = {}, valueToSum = null) {
  const platform = Capacitor.getPlatform();
  if (platform === 'web') return { sent: false, reason: 'web' };
  try {
    await MetaAppEventsNative.logEvent({ name: eventName, params, valueToSum });
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: String(err?.message || err || 'error') };
  }
}

/**
 * Set the user ID for Meta attribution. Call after login, clear on logout.
 */
export async function setMetaUserId(userId) {
  if (Capacitor.getPlatform() === 'web') return;
  try {
    await MetaAppEventsNative.setUserId({ userId: userId || '' });
  } catch {}
}

/**
 * Request ATT (App Tracking Transparency) permission on iOS.
 * No-op on Android. Returns { status: 0-3 }.
 */
export async function requestMetaATT() {
  if (Capacitor.getPlatform() !== 'ios') return { status: 3 };
  try {
    return await MetaAppEventsNative.requestATT();
  } catch {
    return { status: 0 };
  }
}

/**
 * Send a harmless CUSTOM event so the pipeline can be proven from a device.
 * Deliberately not a standard event: a test must never look like a real
 * CompleteRegistration or Purchase to Meta. Reports what actually happened
 * instead of swallowing it, because this is a diagnostic.
 *
 * @returns {Promise<{ platform: string, sent: boolean }>}
 */
export async function sendMetaTestEvent() {
  const platform = Capacitor.getPlatform();
  if (platform === 'web') return { platform, sent: false };
  try {
    await MetaAppEventsNative.logEvent({
      name: 'JobaTestEvent',
      params: { source: 'admin_check' },
      valueToSum: null,
    });
    return { platform, sent: true };
  } catch {
    return { platform, sent: false };
  }
}

/**
 * Track an event only once per device (uses localStorage flag).
 * Used for permission-based events (Location, Notifications).
 */
export async function trackMetaEventOnce(eventName, flagKey, params = {}) {
  if (localStorage.getItem(flagKey)) return;
  localStorage.setItem(flagKey, '1');
  await trackMetaEvent(eventName, params);
}

// Dedup guard for real-money events. The same payment can legitimately be
// confirmed more than once — a retried browser callback, a re-delivered
// StoreKit transaction, a webhook arriving alongside the status poll — and Meta
// must see exactly ONE Purchase per transaction. Each transaction id is
// remembered the moment it is reported, so a second confirmation is a no-op.
const PURCHASE_DEDUP_PREFIX = 'meta_purchase_logged_';

/**
 * Report Meta's standard Purchase event for a payment that has ALREADY been
 * confirmed successful by the provider (Apple receipt verification or Tranzila
 * status). Never call this when checkout opens, when the payment starts, is
 * pending, fails or is cancelled.
 *
 * Only the amount, the currency and a non-sensitive content type are sent —
 * no card data, no tokens, no provider payloads.
 *
 * @param {object} o
 * @param {string} o.transactionId — unique payment id, used as the dedup key
 * @param {number} o.value         — the real amount paid
 * @param {string} [o.currency]    — ISO 4217 code, defaults to ILS
 * @param {object} [o.params]      — optional extra non-sensitive parameters
 */
export async function trackMetaPurchase({ transactionId, value, currency = 'ILS', params = {} }) {
  if (!transactionId) return;
  const key = PURCHASE_DEDUP_PREFIX + transactionId;
  try {
    if (localStorage.getItem(key)) return;
    // Claim the transaction BEFORE reporting, so two confirmations racing each
    // other can't both get through.
    localStorage.setItem(key, '1');
  } catch {
    // localStorage unavailable — still report, dedup is best-effort here
  }
  const amount = Number(value);
  await trackMetaEvent(
    MetaEvents.Purchase,
    // `fb_currency` — the SDK's reserved parameter name. Passing a parameter
    // called "currency" stores a custom field and leaves the purchase with no
    // currency, which Meta then reports as an invalid price.
    { ...params, fb_currency: currency },
    Number.isFinite(amount) && amount > 0 ? amount : null
  );
}

export default MetaAppEventsNative;