/**
 * publishScheduleOptions — the "when does this job happen?" vocabulary.
 *
 * These lists were defined inside the publish page, which meant the page carried
 * both the questions and the options for them. The schedule card renders those
 * questions now, so the lists live here where both sides read the same values and
 * an option can never exist on one side only.
 */

export const EXPIRY_OPTIONS = [
  { label: 'ללא תוקף', hours: null, i18n_key: 'expiry_never' },
  { label: "30 דק'", hours: 0.5, i18n_key: 'expiry_30min' },
  { label: 'שעה', hours: 1, i18n_key: 'expiry_1hour' },
  { label: '2 שעות', hours: 2, i18n_key: 'expiry_2hours' },
  { label: '4 שעות', hours: 4, i18n_key: 'expiry_4hours' },
  { label: '6 שעות', hours: 6, i18n_key: 'expiry_6hours' },
  { label: 'יום', hours: 24, i18n_key: 'expiry_day' },
  { label: '2 ימים', hours: 48, i18n_key: 'expiry_2days' },
  { label: 'שבוע', hours: 168, i18n_key: 'expiry_week' },
  { label: 'מותאם', hours: 'custom', i18n_key: 'expiry_custom' },
];

export const URGENCY_TAGS = [
  { value: 'immediate', emoji: '🔥', label: 'צריך עובד דחוף', i18n_key: 'urgency_immediate' },
  { value: 'few_hours', emoji: '⏰', label: 'עובד לשעות הקרובות', i18n_key: 'urgency_few_hours' },
  { value: 'evening', emoji: '🌅', label: 'עובד לקראת הערב', i18n_key: 'urgency_evening' },
  { value: 'flexible', emoji: '😌', label: 'לא לחוץ בזמן', i18n_key: 'urgency_flexible' },
];

/** An ISO timestamp as the value a `datetime-local` input expects (local time). */
export function toLocalDatetimeInput(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}