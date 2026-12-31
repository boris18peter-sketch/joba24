/**
 * Which sections the step-by-step publish form shows, and in what order.
 *
 * ── A STEP PER SECTION THE ADMIN LEFT SWITCHED ON ─────────────────────────
 * The 'schedule' card holds three separate questions, so it stands as long as
 * ANY of them is on — exactly the rule the card itself follows, which is what
 * stops the slider from ever showing an empty step.
 *
 * ── THE FIRST SCREEN LEADS, AND IT IS THE DESCRIPTION'S ───────────────────
 * The tiles form's opening screen asks the category, then the service, then for
 * the words — all on one screen. It IS the description step, so the description
 * leads the slider and every other step keeps the order the admin gave it.
 *
 * It lives here rather than inside the form so the rule can be read (and tested)
 * on its own, and so the page that uses it stays a page.
 */
export const STEP_CONTAINERS = { schedule: ['expiry', 'urgency', 'exact_datetime'] };

export function wizardSectionKeysFor({ sectionOrder = [], fieldOn, isTilesForm }) {
  const keys = sectionOrder.filter((key) => (STEP_CONTAINERS[key] || [key]).some(fieldOn));
  if (!isTilesForm) return keys;
  return keys.includes('description')
    ? ['description', ...keys.filter((k) => k !== 'description')]
    : keys;
}