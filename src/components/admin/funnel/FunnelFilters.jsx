import { Search, X } from 'lucide-react';

/**
 * FunnelFilters — the narrowing controls of the publish panel.
 *
 * The panel already answered "where do attempts stop". What it could not answer
 * is "for WHICH traffic": a drop-off that belongs to one campaign, one category
 * or one device was buried inside the total, so every number described the whole
 * mix and none of them could be acted on. Each control here is a cut the
 * analysis is actually made along, and the panel below recomputes from the
 * selection — the same funnel, one audience at a time.
 *
 * The options are built from the rows themselves, so a filter can never offer a
 * value that no attempt carries (and therefore never produce an empty screen
 * the admin has to guess their way out of).
 */
const CONTROL = {
  height: 36,
  borderRadius: 10,
  border: '1px solid var(--border-1)',
  background: 'var(--surface-2)',
  color: 'var(--text-1)',
  fontSize: 12.5,
  fontWeight: 600,
  padding: '0 10px',
  width: '100%',
  boxSizing: 'border-box',
  minHeight: 36,
};

const STEP_LABELS = {
  opened: 'פתחו את הטופס',
  category: 'בחרו קטגוריה',
  details: 'כתבו תיאור',
  location: 'אישרו כתובת',
  pricing: 'קבעו מחיר',
  contact: 'הזינו טלפון',
  ready: 'השלימו הכול',
  published: 'פרסמו',
};

function uniqueSorted(values) {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b), 'he'));
}

export default function FunnelFilters({ events, value, onChange, shown, total, sourceLabel }) {
  const set = (key, next) => onChange({ ...value, [key]: next });
  const active = Object.values(value).some(Boolean);

  const sources = uniqueSorted(events.map(sourceLabel));
  const categories = uniqueSorted(events.map(e => e.category));
  const cities = uniqueSorted(events.map(e => e.city));
  const steps = uniqueSorted(events.map(e => e.furthest_step));

  return (
    <div style={{
      background: 'var(--surface-2)', border: '1px solid var(--border-1)',
      borderRadius: 16, padding: 14, display: 'flex', flexDirection: 'column', gap: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--text-1)' }}>סינון הנתונים</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 11.5, color: 'var(--text-3)', fontWeight: 700 }}>
            מציג {shown} מתוך {total}
          </span>
          {active && (
            <button
              type="button"
              onClick={() => onChange({ q: '', source: '', step: '', category: '', city: '', account: '', device: '' })}
              style={{
                display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none',
                color: 'var(--brand-primary)', fontSize: 11.5, fontWeight: 800, cursor: 'pointer',
                padding: 0, minHeight: 'unset', minWidth: 'unset',
              }}
            >
              <X size={12} /> נקה סינון
            </button>
          )}
        </div>
      </div>

      <div style={{ position: 'relative' }}>
        <Search size={14} color="var(--text-3)" style={{ position: 'absolute', insetInlineStart: 11, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
        <input
          value={value.q}
          onChange={e => set('q', e.target.value)}
          placeholder="חיפוש לפי שם, קטגוריה, עיר או קישור"
          style={{ ...CONTROL, paddingInlineStart: 32 }}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 8 }}>
        <select value={value.source} onChange={e => set('source', e.target.value)} style={CONTROL} aria-label="מקור תנועה">
          <option value="">כל מקורות התנועה</option>
          {sources.map(s => <option key={s} value={s}>{s}</option>)}
        </select>

        <select value={value.step} onChange={e => set('step', e.target.value)} style={CONTROL} aria-label="שלב">
          <option value="">כל השלבים</option>
          {steps.map(s => <option key={s} value={s}>{STEP_LABELS[s] || s}</option>)}
        </select>

        <select value={value.category} onChange={e => set('category', e.target.value)} style={CONTROL} aria-label="קטגוריה">
          <option value="">כל הקטגוריות</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        <select value={value.city} onChange={e => set('city', e.target.value)} style={CONTROL} aria-label="עיר">
          <option value="">כל הערים</option>
          {cities.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        <select value={value.account} onChange={e => set('account', e.target.value)} style={CONTROL} aria-label="חשבון">
          <option value="">הכל (חשבון)</option>
          <option value="signed">התחברו לחשבון</option>
          <option value="guest">אורחים בלבד</option>
        </select>

        <select value={value.device} onChange={e => set('device', e.target.value)} style={CONTROL} aria-label="מכשיר">
          <option value="">כל המכשירים</option>
          <option value="mobile">מובייל</option>
          <option value="desktop">מחשב</option>
        </select>
      </div>
    </div>
  );
}