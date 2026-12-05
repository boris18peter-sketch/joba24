/**
 * Meta Pixel (website) — ONE loader, ONE initialisation, ONE place that decides
 * whether the browser may talk to Meta at all.
 *
 * ── WHY THE PIXEL IS NOT IN index.html ─────────────────────────────────────
 * Meta's snippet tracks a PageView the moment it runs. Pasting it into the HTML
 * head would therefore measure every visitor BEFORE they had a chance to answer
 * the consent banner — and the banner's "Decline" could not undo a hit that had
 * already left the page. The same reason rules out the snippet's <noscript>
 * beacon: an image tag in the HTML cannot ask anyone's permission, so it is
 * deliberately not shipped.
 *
 * Instead the pixel is installed from here, and only once the visitor has
 * granted advertising storage (src/lib/consent.js — the same single choice the
 * Google tag reads). Decline never loads it, and a later Decline removes what it
 * set.
 *
 * ── WHY IT IS WEB-ONLY ─────────────────────────────────────────────────────
 * The native app already reports through the Meta App Events SDK
 * (src/lib/metaAppEvents.js), which this module never touches. The iOS/Android
 * WebView also loads this website, so without the platform guard every native
 * action would be counted twice — once by the app SDK, once by this pixel.
 *
 * ── DEDUPLICATION ──────────────────────────────────────────────────────────
 * Every conversion carries a stable `eventID`. The same id is handed to the
 * Conversions API twin, which is how Meta recognises a browser event and a
 * server event as ONE conversion instead of two. Within a session the ids are
 * remembered too, so a React re-render (or StrictMode's double effect) can
 * never send the same conversion twice.
 */
import { Capacitor } from '@capacitor/core';
import { CONSENT_GRANTED, CONSENT_DENIED, readConsent } from '@/lib/consent';
import { readCampaign } from '@/lib/analytics/campaign';

// Joba24 Business Portfolio pixel. This is the ONLY pixel id the website sends
// to: the previous pixel is retired and its id must never reappear anywhere in
// the app, or the same conversion would be counted twice, in two datasets.
export const META_PIXEL_ID = '1464029631951268';

const INSTALLED_FLAG = '__JOBA24_META_PIXEL__';
const SENT_KEY = 'joba24_meta_pixel_sent_v1';
const MAX_SENT = 200;

let installed = false;
// The page the app is on — tracked even before consent, so a grant that arrives
// mid-session can report the page the visitor actually reached.
let lastPageKey = null;
// The page that was ACTUALLY reported. Kept apart from the key above so the same
// URL can never be reported twice in one page load: a re-grant after a decline
// used to send a second PageView for a page that had already been counted.
let reportedPageKey = null;

/** The pixel is a WEBSITE integration only; the native app has its own SDK. */
function isWeb() {
  try {
    return Capacitor.getPlatform() === 'web';
  } catch {
    return true;
  }
}

function consentGranted() {
  return readConsent() === CONSENT_GRANTED;
}

/* ── Session-level id memory (re-render / StrictMode guard) ───────────────── */

function readSent() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(SENT_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function markSent(id) {
  try {
    const map = readSent();
    map[id] = Date.now();
    const entries = Object.entries(map);
    if (entries.length > MAX_SENT) {
      entries.sort((a, b) => b[1] - a[1]);
      sessionStorage.setItem(SENT_KEY, JSON.stringify(Object.fromEntries(entries.slice(0, MAX_SENT))));
      return;
    }
    sessionStorage.setItem(SENT_KEY, JSON.stringify(map));
  } catch {
    // Storage unavailable — dedup degrades, the pixel still works.
  }
}

/* ── Attribution ──────────────────────────────────────────────────────────── */

/**
 * Meta's own click cookie, written from the fbclid this visitor arrived with.
 *
 * The pixel normally sets `_fbc` itself the moment it loads, but it only loads
 * after consent — by then the landing URL (and its fbclid) is long gone. The
 * campaign module captured that click id at boot, so the cookie is rebuilt in
 * Meta's documented format and the ad click is still credited.
 */
function ensureFbcCookie() {
  try {
    if (document.cookie.includes('_fbc=')) return;
    const campaign = readCampaign();
    if (!campaign?.fbclid) return;
    const ts = Date.parse(campaign.captured_at) || Date.now();
    document.cookie = `_fbc=fb.1.${ts}.${encodeURIComponent(campaign.fbclid)};path=/;max-age=${90 * 24 * 3600};SameSite=Lax`;
  } catch {
    // Cookies unavailable — nothing to write, nothing breaks.
  }
}

/* ── Installation ─────────────────────────────────────────────────────────── */

/**
 * Install the pixel exactly once, and only with advertising consent.
 * Returns true when `fbq` is ready to receive events.
 */
export function loadPixel() {
  if (typeof window === 'undefined' || !isWeb()) return false;
  if (!consentGranted()) return false;
  if (window[INSTALLED_FLAG]) return true;

  try {
    /* eslint-disable */
    // The official Meta base code, verbatim apart from formatting. Its own
    // `if (f.fbq) return;` guard is the second line of defence against a second
    // installation.
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      t = b.createElement(e);
      t.async = true;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */

    window.fbq('init', META_PIXEL_ID, {}, { agent: 'Base44' });
    window[INSTALLED_FLAG] = true;
    installed = true;
    ensureFbcCookie();
    return true;
  } catch {
    return false;
  }
}

/** Withdraw measurement: stop sending, and remove the identifiers it wrote. */
function revokePixel() {
  try {
    if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
      window.fbq('consent', 'revoke');
    }
  } catch {
    /* the script may not have loaded yet — nothing to revoke */
  }
  try {
    for (const name of ['_fbp', '_fbc']) {
      document.cookie = `${name}=;path=/;max-age=0;SameSite=Lax`;
    }
  } catch {
    /* cookies unavailable */
  }
}

/* ── Events ───────────────────────────────────────────────────────────────── */

/**
 * Send one event to the pixel.
 *
 * @param {string} eventName  the Meta event name (standard or custom)
 * @param {object} [params]   approved, non-sensitive parameters only
 * @param {object} [options]
 * @param {boolean} [options.custom]  true → trackCustom, false → track
 * @param {string} [options.eventId]  stable conversion id (also used by CAPI)
 */
export function pixelTrack(eventName, params = {}, { custom = false, eventId } = {}) {
  if (!eventName) return false;
  if (!loadPixel()) return false;

  if (eventId) {
    if (readSent()[eventId]) return false;
    markSent(eventId);
  }

  try {
    const payload = { ...params, platform: 'web' };
    const options = eventId ? { eventID: eventId } : undefined;
    if (custom) window.fbq('trackCustom', eventName, payload, options);
    else window.fbq('track', eventName, payload, options);
    return true;
  } catch {
    return false;
  }
}

function sendPageView() {
  try {
    window.fbq('track', 'PageView');
    return true;
  } catch {
    return false;
  }
}

/**
 * Report one navigation. Called on every route change (and once on load).
 * The key is remembered even before consent, so granting mid-session reports
 * the page the visitor is actually on.
 */
export function pixelPageView(key) {
  const changed = key !== lastPageKey;
  lastPageKey = key;
  if (!loadPixel()) return false;
  if (!changed || key === reportedPageKey) return false;
  reportedPageKey = key;
  return sendPageView();
}

/* ── Boot ─────────────────────────────────────────────────────────────────── */

let listening = false;

/**
 * Apply the visitor's choice now and whenever it changes. Idempotent — the app
 * calls it once on mount.
 */
export function initMetaPixel() {
  if (typeof window === 'undefined' || !isWeb()) return;

  if (consentGranted()) loadPixel();

  if (listening) return;
  listening = true;

  window.addEventListener('joba24:consent', (event) => {
    const choice = event?.detail?.choice || readConsent();
    if (choice === CONSENT_GRANTED) {
      // Only the page that was withheld — never a page already reported.
      if (loadPixel() && lastPageKey && lastPageKey !== reportedPageKey) {
        reportedPageKey = lastPageKey;
        sendPageView();
      }
    } else if (choice === CONSENT_DENIED) {
      revokePixel();
    }
  });
}

export function isPixelReady() {
  return typeof window !== 'undefined' && !!window[INSTALLED_FLAG];
}