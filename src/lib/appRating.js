import { Capacitor } from '@capacitor/core';
import { openExternalBrowser } from '@/lib/nativeEnv';

/**
 * appRating — the store rating ask, and the rule for when it may appear.
 *
 * ── WHEN IT MAY APPEAR ─────────────────────────────────────────────────────
 * Only after a real success (a task published, an application sent, a job
 * completed) and only if this person has NOT already rated the app. A "not
 * now" is respected too: the ask steps aside for a month rather than returning
 * on the next success a minute later.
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
const ASKED_KEY = 'joba24_app_rating_asked_at';
const COOLDOWN_DAYS = 30;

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

function recentlyAsked() {
  try {
    const at = Number(localStorage.getItem(ASKED_KEY) || 0);
    if (!at) return false;
    return Date.now() - at < COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export function markRatingAsked() {
  try {
    localStorage.setItem(ASKED_KEY, String(Date.now()));
  } catch {
    /* not fatal */
  }
}

/** May the ask appear for this person right now? */
export function canAskForRating(userId) {
  return !hasRatedApp(userId) && !recentlyAsked();
}

/**
 * Ask for a rating. Safe to call from anywhere: the prompt itself decides
 * whether this person should see it, and holds off while another popup is up.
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
      return true;
    } catch {
      /* fall through to the store page */
    }
  }

  const url = reviewUrl({ appStoreUrl, playStoreUrl });
  if (!url) return false;

  try {
    await openExternalBrowser(url);
    return true;
  } catch {
    return false;
  }
}