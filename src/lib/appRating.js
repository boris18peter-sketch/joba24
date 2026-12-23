import { Capacitor } from '@capacitor/core';
import { openExternalBrowser } from '@/lib/nativeEnv';

/**
 * appRating — the store rating ask, and the rule for when it may appear.
 *
 * ── WHEN IT MAY APPEAR ─────────────────────────────────────────────────────
 * Only after a task SUCCEEDED — never on publishing one, and never on applying.
 * The ask is raised once the whole completion sequence is over (see
 * TaskCompletedCongratsPopup), for the publisher and the worker alike.
 *
 * It is offered to someone who has not rated the app yet, and a "not now" is
 * respected only briefly (ASK_DEBOUNCE_MS, just enough to stop a double ask in
 * the same flow) — so the NEXT successful task asks again, instead of the offer
 * being locked away for a month. Anyone who rated never sees it again; the only
 * way back is the permanent entry in the support chat (SupportRatingCard).
 *
 * ── HOW IT RATES ───────────────────────────────────────────────────────────
 * The official store flow. If the native build exposes the OS review dialog
 * (`window.base44NativeBridge.appReview.request()` — iOS SKStoreReviewController
 * / Android In-App Review) that is used first, because it keeps the visitor
 * inside the app. Otherwise the store's own review page is opened: Apple's
 * `?action=write-review` on the App Store listing, and the Play listing's
 * reviews section on Android. Neither path invents a rating or a review.
 */

const RATED_PREFIX = 'joba24_app_rated_';
const ASKED_KEY = 'joba24_app_rating_asked_at'; // timestamp of the last ask
// Only a de-duplication window, NOT a cooldown: it stops the same completion
// from asking twice (a remount, a double event) and nothing more. The next
// successful task is free to ask again.
const ASK_DEBOUNCE_MS = 60000;

// The App Store id from index.html's Smart App Banner. Only used when the admin
// has not set a store URL in the dashboard.
const APP_STORE_ID = '6793680290';

/** The event any success flow fires to offer the rating. */
export const APP_RATING_EVENT = 'joba:app-rating-ask';

function key(userId) {
  return `${RATED_PREFIX}${userId || 'guest'}`;
}

export function hasRatedApp(userId) {
  try {
    return localStorage.getItem(key(userId)) === '1';
  } catch {
    return false;
  }
}

export function markAppRated(userId) {
  try {
    localStorage.setItem(key(userId), '1');
  } catch {
    /* storage blocked — the ask simply may return in a later session */
  }
}

function askedMomentsAgo() {
  try {
    const at = Number(sessionStorage.getItem(ASKED_KEY) || 0);
    if (!at) return false;
    return Date.now() - at < ASK_DEBOUNCE_MS;
  } catch {
    return false;
  }
}

/** Records that the ask was shown (and answered with "not now" or a rating). */
export function markRatingAsked() {
  try {
    sessionStorage.setItem(ASKED_KEY, String(Date.now()));
  } catch {
    /* not fatal */
  }
}

/**
 * ── OPENING THE STORE IS NOT A RATING ──────────────────────────────────────
 * Neither Apple nor Google tells an app whether the person actually rated, so
 * "they tapped the button" was the only signal this app had — and it marked
 * them as rated for ever, even if they closed the store without rating. That is
 * the desync: the popup and the support entry both disappeared for someone who
 * never rated.
 *
 * The store visit is now recorded as PENDING, and "rated" is only written when
 * the person confirms it. Until then the ask stays available.
 */
const PENDING_KEY = 'joba24_app_rating_pending_at';
const PENDING_WINDOW_MS = 30 * 60 * 1000;

export function markStoreOpened() {
  try {
    sessionStorage.setItem(PENDING_KEY, String(Date.now()));
  } catch {
    /* not fatal */
  }
}

export function hasPendingRatingConfirm() {
  try {
    const at = Number(sessionStorage.getItem(PENDING_KEY) || 0);
    if (!at) return false;
    return Date.now() - at < PENDING_WINDOW_MS;
  } catch {
    return false;
  }
}

export function clearRatingConfirm() {
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* not fatal */
  }
}

/** The ONLY way "rated" is set: the person confirmed it. */
export function confirmAppRated(userId) {
  markAppRated(userId);
  clearRatingConfirm();
  markRatingAsked();
}

/** May the ask appear for this person right now? */
export function canAskForRating(userId) {
  return !hasRatedApp(userId) && !askedMomentsAgo();
}

/**
 * Ask for a rating. Safe to call from anywhere: the prompt itself decides
 * whether this person should see it, and holds off until the screen is clear.
 */
export function askForAppRating(reason) {
  try {
    window.dispatchEvent(new CustomEvent(APP_RATING_EVENT, { detail: { reason } }));
  } catch {
    /* no window — nothing to ask */
  }
}

function reviewUrl({ appStoreUrl, playStoreUrl }) {
  const platform = Capacitor.getPlatform();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIOS = platform === 'ios' || /iPhone|iPad|iPod/.test(ua);
  const isAndroid = platform === 'android' || /Android/i.test(ua);

  if (isIOS) {
    const base = (appStoreUrl || `https://apps.apple.com/app/id${APP_STORE_ID}`).trim();
    if (!base) return '';
    return base.includes('?') ? `${base}&action=write-review` : `${base}?action=write-review`;
  }
  if (isAndroid) {
    const base = (playStoreUrl || '').trim();
    if (!base) return '';
    return base.includes('?') ? `${base}&showAllReviews=true` : `${base}?showAllReviews=true`;
  }
  return '';
}

/**
 * Open the official rating screen. Returns true when something was opened.
 * `alreadyRated` is the caller's job — this only performs the ask.
 */
export async function openStoreReview({ appStoreUrl, playStoreUrl } = {}) {
  // The OS dialog, when the native build provides it.
  const native = typeof window !== 'undefined' ? window.base44NativeBridge?.appReview : null;
  if (native?.request) {
    try {
      await native.request();
      markStoreOpened();
      return true;
    } catch {
      /* fall through to the store page */
    }
  }

  const url = reviewUrl({ appStoreUrl, playStoreUrl });
  if (!url) return false;

  try {
    await openExternalBrowser(url);
    // Pending, not done: we only learn whether a rating happened by asking.
    markStoreOpened();
    return true;
  } catch {
    return false;
  }
}