/**
 * Meta CompleteRegistration — the single conversion the ad campaign optimises
 * on, so it gets a delivery contract of its own instead of the generic
 * fire-and-forget dispatch.
 *
 * Three separate faults were losing it, all visible in the code:
 *
 *  1. THE DATE WAS UNPARSEABLE ON iOS.
 *     `created_date` is stored with SIX fractional digits
 *     ("2026-11-15T05:41:32.500000"). WebKit's Date.parse returns NaN for that
 *     (it accepts at most three), so on iOS the "is this a new account" test
 *     was false for every single user and the event was never even attempted.
 *     This is the same timestamp quirk the admin date filter already had to
 *     work around.
 *
 *  2. THE ONE-SHOT GUARD BURNED THE ACCOUNT ON FAILURE.
 *     The shared dedup map claimed `sign_up:<userId>` BEFORE the native call,
 *     and the native call swallows every error. One early failure — the bridge
 *     not yet registered while the WebView is still booting, the SDK not yet
 *     active — marked the account as "already reported" for ever: no retry, no
 *     log, nothing to see.
 *
 *  3. THE NAME WAS A CUSTOM EVENT, NOT THE STANDARD ONE.
 *     The plugin logged the JS string verbatim, so Meta stored a CUSTOM event
 *     that merely shares the display name. A standard
 *     fb_mobile_complete_registration never arrived, which is exactly what a
 *     campaign waiting on CompleteRegistration reports as "no results".
 *     (Fixed in the native plugin: the canonical names now map to the SDK's
 *     standard AppEvents.Name constants.)
 *
 * So this module: parses the creation date defensively, dispatches through the
 * native SDK, and marks the account as reported ONLY once the SDK accepted the
 * event. Until then every launch tries again, so a device that was offline, or
 * that opened the app before the bridge was ready, recovers on the next one.
 */
import { Capacitor } from '@capacitor/core';
import { trackEvent } from '@/lib/analytics';
import { sendPixelConversion } from '@/lib/analytics/providers/pixel';
import { MetaEvents, trackMetaEventConfirmed } from '@/lib/metaAppEvents';

const SENT_PREFIX = 'meta_registration_sent_';
const NEW_ACCOUNT_DAYS = 7;
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 1200;

// ── A PRICE AND A CURRENCY ARE REQUIRED ON THIS EVENT ──────────────────────
// Events Manager reported "100% of your app fb_mobile_complete_registration
// events are not sending valid price and currency information"
// (app_missing_or_invalid_value_and_currency_single_event_actions). The event
// carried NEITHER: it was logged with no parameters and no value at all, so
// Meta could not treat it as a value-bearing conversion and dropped it from its
// return-on-ad-spend modelling.
//
// The value is 0 on purpose: nobody pays to register, and putting the signup
// bonus here would tell Meta a registration is worth about 100 ILS, which would
// make it bid far above what a registration actually returns. Real revenue
// reaches Meta through the Purchase event; this one only has to be VALID, which
// means a numeric value and a real ISO-4217 currency code.
const REGISTRATION_VALUE = 0;
const REGISTRATION_CURRENCY = 'ILS';

/**
 * Parses an account timestamp from any of the formats the backend returns.
 * A fraction longer than three digits is trimmed, and a missing zone designator
 * is read as UTC — both are what make the same value mean the same instant in
 * WebKit, Chromium and Node.
 */
export function parseAccountDate(value) {
  if (!value) return NaN;
  let s = String(value).trim();
  s = s.replace(/(\.\d{3})\d+/, '$1');
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) s += 'Z';
  return Date.parse(s);
}

/** True when the account was created recently enough to count as a registration. */
export function isRecentAccount(createdDate, days = NEW_ACCOUNT_DAYS) {
  const createdAt = parseAccountDate(createdDate);
  return Number.isFinite(createdAt) && Date.now() - createdAt < days * 24 * 60 * 60 * 1000;
}

function alreadySent(userId) {
  try {
    return localStorage.getItem(SENT_PREFIX + userId) === '1';
  } catch {
    return false;
  }
}

function markSent(userId) {
  try {
    localStorage.setItem(SENT_PREFIX + userId, '1');
  } catch {
    // Storage unavailable — the retry loop simply runs again next launch.
  }
}

async function sendMetaRegistration(user) {
  if (Capacitor.getPlatform() === 'web') return false;
  if (alreadySent(user.id)) return true;

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const result = await trackMetaEventConfirmed(
      MetaEvents.CompleteRegistration,
      // `fb_currency` is the SDK's own reserved parameter name. A parameter
      // called plain "currency" is a CUSTOM field: Meta stores it, and still
      // reports the event as having no currency.
      { fb_currency: REGISTRATION_CURRENCY },
      REGISTRATION_VALUE,
    );
    if (result.sent) {
      markSent(user.id);
      return true;
    }
    if (attempt < ATTEMPTS - 1) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
  return false;
}

/**
 * Report a registration to every provider. Call on each signed-in load; it is
 * idempotent by design.
 *
 * Firebase and TikTok keep their existing once-per-account dispatch. Meta gets
 * the confirmed, retried path above.
 */
export function reportRegistration(user) {
  if (!user?.id) return;
  try {
    if (!isRecentAccount(user.created_date)) return;

    trackEvent('sign_up', {}, { dedupeKey: user.id });

    // ── THE WEBSITE'S OWN REGISTRATION CONVERSION ───────────────────────────
    // The native path below cannot run in a browser, and the generic dispatch
    // leaves Meta out of `sign_up` on purpose, so the website reports
    // CompleteRegistration here: once per account (the same marker the native
    // path uses), only for a recently created account, with an event id the
    // Conversions API twin reuses so Meta counts it once.
    if (Capacitor.getPlatform() === 'web' && !alreadySent(user.id)) {
      const sent = sendPixelConversion(
        'CompleteRegistration',
        { platform: 'web' },
        `registration_${user.id}`,
      );
      if (sent) markSent(user.id);
    }

    void sendMetaRegistration(user);
  } catch {
    // Analytics must never break sign-in.
  }
}