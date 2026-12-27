import { TASK_FORM_SECTIONS } from '@/lib/taskFormFields';

/**
 * publishWizardCopy — what each step of the slider form SAYS.
 *
 * ── ONE QUESTION PER SCREEN ─────────────────────────────────────────────────
 * A step gets a headline phrased as the question the publisher is answering, and
 * nothing else. The longer explanations this file used to carry ("כתבו בחופשיות
 * מה התקלה…", "כמה דחוף שהעובד יגיע…") were read once and then sat between the
 * question and the thing to press on every screen, which is what made a five
 * question flow feel like paperwork. When the title and the action are already
 * clear, an extra sentence is noise.
 *
 * A hint is only written where the question genuinely cannot stand alone — the
 * price, where the reassurance that the publisher sets the number is the whole
 * point of the screen.
 *
 * The copy is keyed by the same keys the admin orders and switches in the
 * dashboard. A section added later without copy falls back to its own label from
 * taskFormFields, so no step can render untitled.
 */

function scheduleCopy() {
  // The three timing questions share one step, so the step asks the one thing
  // they all answer. Each question keeps its own short heading under it.
  return { title: 'מתי צריך את העזרה?', hint: '' };
}

function locationCopy() {
  return { title: 'איפה צריך לבצע את המשימה?', hint: '' };
}

const COPY = {
  category: {
    title: 'איזה סוג של עזרה צריך?',
    hint: '',
  },
  category_form: {
    title: 'עוד כמה פרטים',
    hint: '',
  },
  description: {
    title: 'במה צריך עזרה?',
    // The one screen where the publisher faces an empty box: a sentence saying
    // that detail pays off is worth more here than anywhere else in the flow.
    hint: 'ככל שתפרטו יותר, כך יגיעו אליכם פניות מדויקות יותר.',
  },
  story: {
    title: 'רוצים עוד חשיפה?',
    hint: '',
  },
  requirements: {
    title: 'מה חייב להיות לעובד?',
    hint: '',
  },
  verification: {
    title: 'מי יכול להגיש בקשה?',
    hint: '',
  },
  price: {
    title: 'כמה תרצה לשלם?',
    // The one line this screen cannot do without: the number is the publisher's
    // to set, not the app's.
    hint: 'ב-Joba24 אתה קובע את המחיר!',
  },
  payment_method: {
    title: 'איך תשלמו?',
    hint: '',
  },
  contactPhone: {
    title: 'איך ניצור קשר?',
    // The one screen where the publisher may hesitate: why does the app want a
    // number? Said plainly, and said truthfully — the number is never public.
    hint: 'נדרש כדי שנוכל ליצור קשר בנוגע למשימה. המספר מוצג רק לעובד שאושר.',
  },
};

/**
 * The step's question. `hasCategory` is only meaningful for the category step:
 * before a service is chosen that screen asks WHICH service; once one is chosen
 * it asks the service's own extra questions.
 */
export function wizardCopy(key, fieldOn = () => true, hasCategory = true) {
  if (key === 'schedule') return scheduleCopy(fieldOn);
  if (key === 'location_name') return locationCopy(fieldOn);
  if (key === 'category_form' && !hasCategory) return COPY.category;
  if (COPY[key]) return COPY[key];
  const section = TASK_FORM_SECTIONS.find(s => s.key === key);
  return { title: section?.label || '', hint: '' };
}