/**
 * The publish form's static data: the empty form, and the payment options.
 *
 * It lives here rather than inside the page so the page can stay a page — the
 * form itself is already the largest screen in the app, and these are plain
 * constants that never change with its state.
 */

export const DEFAULT_FORM = {
  title: '',
  description: '',
  price: '',
  max_price: '',
  auto_bump_enabled: false,
  requires_invoice: false,
  contactPhone: '',
  location_name: '',
  city: '',
  lat: null,
  lng: null,
  address_building: '',
  address_floor: '',
  address_apartment: '',
  address_notes: '',
  estimated_time: '1h',
  category: '',
  approval_mode: 'manual',
  expiry_hours: null,
  custom_time: '',
  is_story: false,
  images: [],
  video_url: '',
  requirements: { vehicle: false, two_people: false, experience: false },
  verification_required: false,
  payment_method: '',
  urgency_tag: '',
  scheduled_time: '',
  custom_expiry_hours: '',
  category_details: {},
  hourly_rate: '',
  hours: '',
};

export const PAYMENT_METHODS = [
  { value: 'Cash', label: 'מזומן', i18n_key: 'cash' },
  { value: 'Bit', label: 'Bit', i18n_key: 'bit' },
  { value: 'PayBox', label: 'PayBox', i18n_key: 'paybox' },
  { value: 'Other', label: 'אחר', i18n_key: 'payment_other' },
];

export const TIME_OPTIONS = [
  { value: '15m', label: '15 דקות', i18n_key: 'time_15m' },
  { value: '30m', label: '30 דקות', i18n_key: 'time_30m' },
  { value: '1h', label: 'שעה', i18n_key: 'time_1h' },
  { value: '2h', label: 'שעתיים', i18n_key: 'time_2h' },
  { value: '3h', label: '3 שעות', i18n_key: 'time_3h' },
  { value: '4h', label: '4 שעות', i18n_key: 'time_4h' },
  { value: '6h', label: '6 שעות', i18n_key: 'time_6h' },
  { value: 'day', label: 'יום שלם', i18n_key: 'time_day' },
  { value: 'week', label: 'שבוע', i18n_key: 'time_week' },
  { value: 'custom', label: 'מותאם אישית', i18n_key: 'time_custom' },
];