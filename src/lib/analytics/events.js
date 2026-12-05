/**
 * Canonical Joba24 event taxonomy — the single definition of every business
 * event and how it reaches each advertising provider.
 *
 * Business logic fires ONE Joba24 event name. This table decides what each
 * provider receives, so adding a provider or renaming an event never requires
 * touching the user flows that fire it.
 *
 * Columns
 *   meta     — Meta App Events name. A REAL Meta standard event where one
 *              genuinely exists; a custom name otherwise. Never an invented
 *              "standard" name.
 *   firebase — Firebase Analytics / GA4 name. Google's standard event where one
 *              exists (sign_up, purchase), a valid custom name otherwise.
 *   tiktok   — TikTok App Events name. A REAL TikTok standard event where one
 *              exists; a custom name otherwise.
 *   googleads — Google Ads conversion DESTINATION ("AW-<id>/<label>") for the
 *              website tag. Unlike the columns above this is not an event name:
 *              the provider always sends Google's standard 'conversion' event
 *              with this value as send_to. Omitted = the website reports
 *              nothing for this event.
 *   auto     — true when the provider's own SDK logs this on app activation, so
 *              Joba24 must NOT dispatch it manually (that would double-count).
 *   dedup    — idempotency strategy, applied per provider-agnostic event:
 *              'once'    → once per user id
 *              'session' → once per app session (guards rerenders/navigation)
 *              'id'      → once per entity id (task / application / transaction)
 *
 * Canonical names are used verbatim for Firebase and TikTok custom events, so
 * the same name is greppable across all three platforms.
 */

export const EVENTS = {
  /* ── Acquisition / onboarding ── */
  app_open: {
    // Logged automatically by all three SDKs on activation
    // (Meta activateApp, Firebase session_start/first_open, TikTok LaunchAPP).
    // Manual dispatch would double-count, so this entry is auto-only.
    meta: null,
    firebase: null,
    tiktok: null,
    auto: true,
  },
  sign_up: {
    // Meta is deliberately NOT dispatched from here. CompleteRegistration is
    // the conversion the ad campaign optimises on, so it must be CONFIRMED by
    // the native SDK and retried until it is — a contract this generic
    // one-shot dispatch cannot offer (see ./registration.js).
    meta: null,
    firebase: 'sign_up',
    tiktok: 'Registration',
    dedup: 'once',
  },
  worker_profile_completed: {
    meta: 'WorkerProfileCompleted',
    firebase: 'worker_profile_completed',
    tiktok: 'CompleteTutorial',
    dedup: 'once',
  },
  location_enabled: {
    meta: 'LocationEnabled',
    firebase: 'location_enabled',
    tiktok: 'location_enabled',
    dedup: 'once',
  },
  notifications_enabled: {
    meta: 'NotificationsEnabled',
    firebase: 'notifications_enabled',
    tiktok: 'notifications_enabled',
    dedup: 'once',
  },
  kyc_completed: {
    meta: 'KYCCompleted',
    firebase: 'kyc_completed',
    tiktok: 'kyc_completed',
    dedup: 'once',
  },

  /* ── Publisher funnel ── */
  task_creation_started: {
    meta: 'TaskCreationStarted',
    firebase: 'task_creation_started',
    tiktok: 'task_creation_started',
    dedup: 'session',
  },
  task_form_completed: {
    // The visitor finished every required field on the publish form — the
    // mid-funnel step between opening the form and actually publishing. Fires
    // for signed-out visitors too, which is what makes it usable for
    // retargeting the people who nearly published.
    meta: 'TaskFormCompleted',
    firebase: 'task_form_completed',
    tiktok: 'task_form_completed',
    dedup: 'session',
  },
  task_published: {
    meta: 'TaskPublished',
    firebase: 'task_published',
    tiktok: 'task_published',
    // Website conversion action "TaskPublished". Fired only after the server
    // returns a persisted task, with the task id as transaction_id.
    googleads: 'AW-18513050750/i_fFCKHu7Z0dEP742vtE',
    dedup: 'id',
  },

  /* ── Worker funnel ── */
  task_viewed: {
    // Meta and TikTok both have a real ViewContent standard event — the
    // closest honest match for opening a task listing. Meta's column carries
    // the event's RESERVED raw name (see metaAppEvents.js), which is what makes
    // it count as the standard event rather than a same-named custom one.
    meta: 'fb_mobile_content_view',
    firebase: 'task_viewed',
    tiktok: 'ViewContent',
    dedup: 'session',
  },
  application_submitted: {
    // Meta's SubmitApplication is a real standard event and matches exactly.
    meta: 'fb_mobile_submit_application',
    firebase: 'application_submitted',
    tiktok: 'application_submitted',
    dedup: 'id',
  },

  /* ── Marketplace ── */
  worker_selected: {
    meta: 'WorkerSelected',
    firebase: 'worker_selected',
    tiktok: 'worker_selected',
    dedup: 'id',
  },
  task_completed: {
    meta: 'TaskCompleted',
    firebase: 'task_completed',
    tiktok: 'task_completed',
    dedup: 'id',
  },

  /* ── Journey choice (website) ── */
  publisher_flow_started: {
    // The visitor picked the "I need help" journey. Meta is deliberately null:
    // the website pixel reports it (see providers/pixel.js), the app does not.
    meta: null,
    firebase: 'publisher_flow_started',
    tiktok: 'publisher_flow_started',
    dedup: 'session',
  },
  worker_flow_started: {
    meta: null,
    firebase: 'worker_flow_started',
    tiktok: 'worker_flow_started',
    dedup: 'session',
  },
  first_application_received: {
    // Once per task, on the publisher's device, when the first candidate
    // arrives. Meta is null here — the pixel provider maps it.
    meta: null,
    firebase: 'first_application_received',
    tiktok: 'first_application_received',
    dedup: 'id',
  },
  ai_price_recommendation_used: {
    meta: null,
    firebase: 'ai_price_recommendation_used',
    tiktok: 'ai_price_recommendation_used',
    dedup: 'session',
  },

  /* ── Internal only — never transmitted to Meta ── */
  identity_verification_completed: {
    meta: null,
    firebase: 'identity_verification_completed',
    tiktok: 'identity_verification_completed',
    dedup: 'once',
  },
  social_account_connected: {
    meta: null,
    firebase: 'social_account_connected',
    tiktok: 'social_account_connected',
    dedup: 'once',
  },

  /* ── Monetization ── */
  purchase: {
    meta: 'fb_mobile_purchase',
    firebase: 'purchase',
    tiktok: 'Purchase',
    dedup: 'id',
  },
};

export const CANONICAL_EVENT_NAMES = Object.keys(EVENTS);