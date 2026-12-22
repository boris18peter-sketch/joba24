import { globalCategoryFor } from '@/lib/brand/categoryRegistry';

export const CATEGORIES = [
  { value: 'plumbing',      label: '🔧 אינסטלציה' },
  { value: 'electricity',   label: '⚡ חשמלאות' },
  { value: 'handyman',      label: '🔨 הנדימן / תיקונים' },
  { value: 'cleaning',      label: '🧹 ניקיון' },
  { value: 'moving',        label: '🚛 הובלה' },
  { value: 'heavy_lifting', label: '💪 עזרה פיזית' },
  { value: 'painting',      label: '🖌️ צביעה' },
  { value: 'carpentry',     label: '🪵 נגרות' },
  { value: 'ac',            label: '❄️ מזגנים' },
  { value: 'locksmith',     label: '🔐 מנעולן' },
  { value: 'gardening',     label: '🌿 גינון' },
  { value: 'home_maintenance', label: '🏠 תחזוקת בית' },
  { value: 'car',           label: '🚗 רכב' },
  { value: 'transportation', label: '🚙 הסעות וטרמפים' },
  { value: 'delivery',      label: '📦 משלוח' },
  { value: 'shopping',      label: '🛒 קניות' },
  { value: 'pets',          label: '🐶 בעלי חיים' },
  { value: 'babysitting',   label: '👶 בייביסיטר' },
  { value: 'elderly_care',  label: '👵 סיוע לקשישים' },
  { value: 'tutoring',      label: '📚 שיעורים פרטיים' },
  { value: 'fitness',       label: '🏋️ כושר וספורט' },
  { value: 'photography',   label: '📸 צילום ותוכן' },
  { value: 'events',        label: '🎉 אירועים' },
  { value: 'personal_help', label: '🤝 עזרה אישית' },
  { value: 'it_support',    label: '💻 מחשבים' },
  { value: 'other',         label: '📋 אחר' },
];

export const getCategoryLabel = (value, t) => {
  if (t) {
    const key = `cat_${value}`;
    const translated = t(key);
    if (translated && translated !== key) return translated;
  }
  // The fixed list first — it carries the emoji-prefixed labels the app has
  // always shown — then the CATALOGUE, which is the only place a root such as
  // "התקנות והרכבות" or one of its services exists. Reading it here is what
  // stops a real category from being labelled "אחר".
  return CATEGORIES.find(c => c.value === value)?.label
    || globalCategoryFor(value)?.label
    || '📋 אחר';
};

export const getCategoryPluralLabel = (value, t) => {
  if (t) {
    const key = `catp_${value}`;
    const translated = t(key);
    if (translated && translated !== key) return translated;
  }
  return CATEGORIES.find(c => c.value === value)?.label || 'עובדים';
};

// Categories that use hourly pricing (rate × hours = total).
//
// The work here is sold by TIME, not by the job: a babysitter, a cleaner or a
// tutor quotes a rate and the publisher says for how long. Everything else in
// the catalogue (plumbing, moving, delivery…) is priced per task.
//
// Cleaning was missing from this list, so "ניקיון" asked for a single total and
// the publisher had to work out the hourly arithmetic in their head.
export const HOURLY_CATEGORIES = [
  'babysitting', 'elderly_care', 'pets', 'tutoring', 'fitness',
  'cleaning', 'personal_help', 'gardening', 'events',
];
/**
 * Is this category priced by the hour?
 * Matches the ROOT and any service under it (`cleaning` and `cleaning_deep`),
 * so a task filed under a child service is still hourly — before this, only the
 * exact root key matched and a child silently fell back to a single total.
 */
export const isHourlyCategory = (category) => {
  if (!category) return false;
  const key = String(category);
  return HOURLY_CATEGORIES.some(root => key === root || key.startsWith(`${root}_`));
};