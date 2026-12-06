import { useState } from 'react';
import { Sparkles, ChevronDown, ChevronUp } from 'lucide-react';
import CategoryServiceSelector from '@/components/CategoryServiceSelector';
import { getCategoryLabel } from '@/lib/categories';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * PublishCategoryRow — the service, inside the description card.
 *
 * The category is derived from what the publisher writes (useServiceSync), so
 * asking for it on a screen of its own asked a taxonomy question before the task
 * existed. Here it is a single line under the text: it shows what the app
 * decided, it updates as the text grows, and it is tappable for the publisher
 * who would rather choose it by hand — which keeps the manual route alive
 * without making it a required step.
 */
export default function PublishCategoryRow({ value, onChange, allowHistorical, onRootChange }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  return (
    <div style={{ marginTop: 10 }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 8,
          background: 'var(--pub-field)', border: '1px solid var(--pub-border)',
          borderRadius: 12, padding: '9px 12px', cursor: 'pointer',
          textAlign: 'start', minHeight: 44,
        }}
      >
        <span style={{ fontSize: 12, color: 'var(--pub-muted)', fontWeight: 600, flexShrink: 0 }}>
          {t('ct_category')}
        </span>
        <span style={{
          flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700,
          color: value ? 'var(--text-1)' : 'var(--text-3)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {value ? `🏷️ ${getCategoryLabel(value, t)}` : t('ct_category_pick', 'בחירת קטגוריה')}
        </span>
        {open
          ? <ChevronUp size={15} color="var(--text-3)" style={{ flexShrink: 0 }} />
          : <ChevronDown size={15} color="var(--text-3)" style={{ flexShrink: 0 }} />}
      </button>

      {open ? (
        <div style={{ marginTop: 8 }}>
          <CategoryServiceSelector
            value={value}
            allowHistorical={allowHistorical}
            onRootChange={onRootChange}
            onChange={(next) => {
              onChange(next);
              if (next) setOpen(false);
            }}
          />
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 5, marginTop: 5, fontSize: 11.5, color: 'var(--pub-muted)', lineHeight: 1.45 }}>
          <Sparkles size={11} color="var(--brand-primary)" style={{ flexShrink: 0, marginTop: 2 }} />
          {value
            ? t('ct_category_auto', 'נבחר אוטומטית לפי התיאור — אפשר לשנות בלחיצה')
            : t('ct_category_pick_hint', 'נבחר אוטומטית לפי התיאור, או בחרו ידנית')}
        </div>
      )}
    </div>
  );
}