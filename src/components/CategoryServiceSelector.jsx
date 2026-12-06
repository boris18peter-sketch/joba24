import { useEffect, useState } from 'react';
import { useBrandCategories } from '@/lib/brand/brandCategories';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * CategoryServiceSelector — the category picker, built from the Brand's ACTUAL
 * catalogue. Nothing is hardcoded: every category the Brand offers is reachable,
 * and a category added globally appears here with no code change.
 *
 * ── ONE LEVEL ON THE PLATFORM, TWO ON A BRAND ───────────────────────────────
 * On the platform's own surface a publisher chooses the CATEGORY (אינסטלציה,
 * חשמל, הובלה) and that is the whole question. The jobs listed beneath a trade
 * ("נזילה", "סתימה"…) are the app's own vocabulary: asking for them was a second
 * question with no benefit, because a task is still FILED under an actionable
 * service. That service is resolved from what the publisher wrote (resolveRoot)
 * and the category's own generic service stands in when the text names none.
 *
 * A Brand's own surface is the opposite case: there the services ARE its
 * categories (a plumbers site lists exactly the plumbing jobs), so the two-level
 * picker stays exactly as it was.
 */
export default function CategoryServiceSelector({ value, onChange, allowHistorical = false, onRootChange, resolveRoot, compact = false }) {
  // `rootGroups` is the shared grouping (categoryTree.categoryRootGroups) — the
  // same list the published-tasks empty state renders, so the picker here and the
  // category rail there can never diverge in content or order.
  const { categories, rootGroups: roots, globalMap, isLoading, isPlatformBrand } = useBrandCategories();
  const { t } = useLanguage();

  const selectedRoot =
    roots.find((r) => r.key === value || r.services.some((s) => s.value === value))?.key || '';
  const [root, setRoot] = useState(selectedRoot);
  useEffect(() => { if (selectedRoot) setRoot(selectedRoot); }, [selectedRoot]);
  // The trade the picker is showing is published to the form, so a main category
  // chosen WITHOUT its service is still a known starting point: the description
  // picks the service from that trade instead of the choice being lost.
  useEffect(() => { if (selectedRoot) onRootChange?.(selectedRoot); }, [selectedRoot, onRootChange]);

  if (isLoading) return <p className="text-sm text-jtext-3">{t('loading')}</p>;
  if (!categories.length && !allowHistorical) return <p className="text-sm text-jtext-3">אין שירותים זמינים במותג זה.</p>;

  // localizedCategoryLabel already PREFIXES the label with the category's emoji
  // (taken from the Hebrew label or the legacy i18n entry). Reading the row's
  // icon as well printed it twice — "🚗 🚗 רכב". The leading emoji is split off
  // here so it becomes the icon and the label keeps only the words. This is the
  // same fix the market filter already applies.
  const option = (c) => {
    const lead = String(c.label || '').match(/^[^\p{L}\p{N}]+/u);
    const label = lead ? c.label.slice(lead[0].length) : c.label;
    const icon = (lead ? lead[0].trim() : '') || c.icon || '';
    return <option key={c.value} value={c.value}>{icon} {label}</option>;
  };
  const historical = allowHistorical && value && !categories.some((c) => c.value === value);
  const historicalOption = historical && <option value={value}>{globalMap[value]?.label || value} (היסטורי)</option>;

  // The inline picker inside the publish form's description box is a single
  // compact control, not a full-width field with the form's padding.
  const selectClass = compact ? 'j-input' : 'j-input p-3';
  const selectStyle = compact
    ? { height: 34, fontSize: 12.5, fontWeight: 700, padding: '0 6px', borderRadius: 10, flex: '1 1 auto', minWidth: 0, background: 'var(--surface-2)', borderColor: 'var(--pub-border)', color: 'var(--text-1)' }
    : undefined;

  // The actionable service a chosen CATEGORY is filed under: the one the text
  // names, else the category's generic service, else its first one.
  const serviceForRoot = (key) => {
    const r = roots.find((x) => x.key === key);
    const services = (r?.services || []).map((s) => s.value);
    if (!services.length) return key;
    if (services.length === 1) return services[0];
    return resolveRoot?.(key) || services.find((s) => /_other$/.test(s)) || services[0];
  };

  // ── THE PLATFORM: ONE LIST, THE CATEGORIES THEMSELVES ─────────────────────
  if (isPlatformBrand && roots.length > 1) {
    return <select
      className={selectClass}
      style={selectStyle}
      aria-label={t('ct_category')}
      value={selectedRoot || (historical ? value : '')}
      onChange={(e) => {
        const key = e.target.value;
        setRoot(key);
        onRootChange?.(key);
        onChange(serviceForRoot(key));
      }}
    >
      <option value="" disabled>בחרו קטגוריה</option>
      {historicalOption}
      {roots.map((r) => <option key={r.key} value={r.key}>{r.icon} {r.label}</option>)}
    </select>;
  }

  // Single niche — the Brand IS one root, so its services are the choice.
  if (roots.length <= 1) {
    return <select className={selectClass} style={selectStyle} aria-label={t('ct_category')} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>בחרו קטגוריה</option>
      {historicalOption}
      {categories.map(option)}
    </select>;
  }

  const active = roots.find((r) => r.key === root);
  // A root that is itself its only service is chosen in one step.
  const direct = !!active && active.services.length === 1 && active.services[0].value === active.key;

  return <div className="space-y-3">
    <select className={selectClass} style={selectStyle} aria-label={t('ct_category')} value={root} onChange={(e) => {
      const key = e.target.value;
      setRoot(key);
      onRootChange?.(key);
      const r = roots.find((x) => x.key === key);
      const isDirect = !!r && r.services.length === 1 && r.services[0].value === r.key;
      onChange(isDirect ? r.key : '');
    }}>
      <option value="" disabled>בחרו קטגוריה</option>
      {historicalOption}
      {roots.map((r) => <option key={r.key} value={r.key}>{r.icon} {r.label}</option>)}
    </select>
    {active && !direct && <select
      className={selectClass}
      style={selectStyle}
      aria-label="בחירת שירות"
      value={active.services.some((s) => s.value === value) ? value : ''}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="" disabled>בחרו שירות</option>
      {active.services.map(option)}
    </select>}
  </div>;
}