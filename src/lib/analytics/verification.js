import { trackEvent } from '@/lib/analytics';

/**
 * Identity verification was approved.
 *
 * Two events, one transition: `kyc_completed` is the existing Joba24 event, and
 * `identity_verification_completed` is the website's own record of the same
 * moment. Neither reaches the Meta website pixel — verification concerns
 * identity documents, which Meta's advertising policies exclude — so both stay
 * inside the app's own analytics.
 */
export function trackIdentityVerified(userId) {
  if (!userId) return;
  trackEvent('kyc_completed', {}, { dedupeKey: userId });
  trackEvent('identity_verification_completed', {}, { dedupeKey: userId });
}