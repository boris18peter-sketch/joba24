/**
 * Meta Pixel provider for the website.
 *
 * It plugs into the SAME canonical taxonomy every other provider uses, so the
 * business flows keep firing one Joba24 event and this file decides what Meta
 * receives for it. The mobile App Events mapping (src/lib/analytics/events.js)
 * is untouched: this is the website's own column.
 *
 * Standard vs custom is deliberate. Meta only optimises an ad set on a STANDARD
 * event, so PageView / ViewContent / CompleteRegistration / SubmitApplication /
 * Purchase are sent with `track`. Everything Joba24 invented has no standard
 * equivalent and is sent with `trackCustom` — sending a custom name through
 * `track` would create an event that merely looks standard.
 */
import { Capacitor } from '@capacitor/core';
import { base44 } from '@/api/base44Client';
import { pixelTrack } from '@/lib/metaPixel';

/** canonical Joba24 event → Meta website event */
const PIXEL_EVENTS = {
  // Standard
  task_viewed: { event: 'ViewContent', custom: false },
  application_submitted: { event: 'SubmitApplication', custom: false },
  purchase: { event: 'Purchase', custom: false },

  // Custom — Joba24's own funnel
  worker_profile_completed: { event: 'WorkerProfileCompleted', custom: true },
  location_enabled: { event: 'LocationEnabled', custom: true },
  notifications_enabled: { event: 'NotificationsEnabled', custom: true },
  task_creation_started: { event: 'TaskCreationStarted', custom: true },
  task_form_completed: { event: 'TaskFormCompleted', custom: true },
  task_published: { event: 'TaskPublished', custom: true },
  worker_selected: { event: 'WorkerSelected', custom: true },
  task_completed: { event: 'TaskCompleted', custom: true },
  publisher_flow_started: { event: 'PublisherFlowStarted', custom: true },
  worker_flow_started: { event: 'WorkerFlowStarted', custom: true },
  first_application_received: { event: 'FirstApplicationReceived', custom: true },
  ai_price_recommendation_used: { event: 'AIPriceRecommendationUsed', custom: true },

  // Deliberately absent — never sent to Meta from the website:
  //   kyc_completed              (identity verification details)
  //   identity_verification_completed
  //   social_account_connected   (social account identifiers)
  //   app_open                   (the native SDK logs it)
  //   sign_up                    (CompleteRegistration is reported by
  //                               ./registration.js, which retries and dedupes)
};

/**
 * Conversions also reported from the server, with the SAME event id, so Meta
 * counts one conversion rather than two. Kept small on purpose: every entry here
 * costs one backend call per conversion.
 */
const CAPI_EVENTS = new Set([
  'CompleteRegistration',
  'WorkerProfileCompleted',
  'TaskPublished',
  'SubmitApplication',
  'FirstApplicationReceived',
  'WorkerSelected',
  'TaskCompleted',
]);

/** Analytics debug switch — the same key src/lib/analytics/index.js reads. */
function debugEnabled() {
  try {
    return localStorage.getItem('joba24_analytics_debug') === '1';
  } catch {
    return false;
  }
}

/**
 * ── TEMPORARY META TEST EVENTS ──────────────────────────────────────────────
 * Set this once in the browser console, publish ONE real task, then clear it:
 *
 *   localStorage.setItem('joba24_meta_test_event_code', 'TEST12345')
 *   localStorage.removeItem('joba24_meta_test_event_code')
 *
 * While it is set, the server-side copy of the conversion is sent with Meta's
 * test_event_code, so it appears in the pixel's Test Events feed instead of
 * counting as a production conversion. Unset, nothing is added; a value that is
 * not shaped like a Meta test code is ignored rather than forwarded.
 */
const TEST_EVENT_CODE_KEY = 'joba24_meta_test_event_code';

function readTestEventCode() {
  try {
    const code = String(localStorage.getItem(TEST_EVENT_CODE_KEY) || '').trim().toUpperCase();
    return /^[A-Z0-9]{4,32}$/.test(code) ? code : '';
  } catch {
    return '';
  }
}

function readCookie(name) {
  try {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : '';
  } catch {
    return '';
  }
}

/**
 * Report one conversion to the browser pixel AND, when the event is on the
 * server list, to its Conversions API twin with the same event id.
 *
 * Exported because registration needs the same pair (its own dedupe and retry
 * live in ./registration.js, so it calls this directly instead of going through
 * the generic dispatch).
 */
export function sendPixelConversion(eventName, params = {}, eventId, { custom = false } = {}) {
  const sent = pixelTrack(eventName, params, { custom, eventId });
  if (!sent) return false;
  if (!CAPI_EVENTS.has(eventName)) return true;
  if (Capacitor.getPlatform() !== 'web') return true;

  // The URL is trimmed to origin + path: a query string can carry an access
  // token during an OAuth return, and nothing from it may leave the app.
  let sourceUrl = '';
  try {
    sourceUrl = `${window.location.origin}${window.location.pathname}`;
  } catch {
    sourceUrl = '';
  }

  // Fire-and-forget: a Meta problem must never block a publish or a signup.
  // With analytics debug on, the server's answer is printed — the only way to
  // confirm from a browser that the Conversions API accepted the event.
  base44.functions
    .invoke('metaConversions', {
      event_name: eventName,
      event_id: eventId,
      event_source_url: sourceUrl,
      custom_data: params,
      fbp: readCookie('_fbp'),
      fbc: readCookie('_fbc'),
      test_event_code: readTestEventCode() || undefined,
    })
    .then((response) => {
      if (!debugEnabled()) return;
      // eslint-disable-next-line no-console
      console.log('[Meta CAPI]', eventName, eventId, response?.data ?? response);
    })
    .catch((error) => {
      if (!debugEnabled()) return;
      // eslint-disable-next-line no-console
      console.warn('[Meta CAPI] failed', eventName, error?.message || error);
    });

  return true;
}

export const pixelProvider = {
  id: 'pixel',

  async dispatch({ providerEvent, params, eventId }) {
    const mapping = PIXEL_EVENTS[providerEvent];
    if (!mapping) return;
    sendPixelConversion(mapping.event, params, eventId, { custom: mapping.custom });
  },

  // No advanced matching: the pixel is initialised without hashed identifiers,
  // so no personal data is sent from the browser.
  async setUserId() {},
  async clearUser() {},
};