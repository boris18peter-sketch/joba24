import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useJobaSettings } from '@/hooks/useJobaSettings';
import { toast } from 'sonner';
import { ArrowRight, CheckCircle, Loader2, Briefcase, Wrench } from 'lucide-react';

/**
 * Admin — the Welcome screen's own layout.
 *
 * The first screen a new visitor sees offers two boxes: "need help?" (publish a
 * task) and "want to earn?" (find work). Which one sits on top is a campaign
 * decision, not a design one — an ad that brings professionals must lead with
 * the earning box — so the admin owns it here instead of it being fixed in code.
 *
 * The highlighted (brand-coloured) button always belongs to the TOP box, so
 * swapping the order swaps the emphasis with it: the screen keeps reading as one
 * clear choice followed by its alternative.
 */
const OPTIONS = [
  {
    key: 'publisher_first',
    label: 'מפרסם המשימה למעלה',
    hint: 'מי שצריך עזרה רואה קודם את "פרסמו משימה בחינם"',
    top: { title: 'צריכים עזרה?', icon: Briefcase, cta: 'פרסמו משימה בחינם' },
    bottom: { title: 'רוצים להרוויח?', icon: Wrench, cta: 'מצאו משימות' },
  },
  {
    key: 'worker_first',
    label: 'בעל המקצוע למעלה',
    hint: 'מי שמחפש עבודה רואה קודם את "מצאו משימות"',
    top: { title: 'רוצים להרוויח?', icon: Wrench, cta: 'מצאו משימות' },
    bottom: { title: 'צריכים עזרה?', icon: Briefcase, cta: 'פרסמו משימות' },
  },
];

function MiniBox({ box, primary }) {
  const Icon = box.icon;
  return (
    <div
      style={{
        borderRadius: 14,
        border: `1.5px solid ${primary ? 'var(--brand-primary)' : 'var(--border-1)'}`,
        background: 'var(--surface-2)',
        padding: '10px 12px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <Icon size={13} color={primary ? 'var(--brand-primary)' : 'var(--text-3)'} />
        <span style={{ fontSize: 12.5, fontWeight: 900, color: 'var(--text-1)' }}>{box.title}</span>
      </div>
      <div
        style={{
          height: 26,
          borderRadius: 8,
          background: primary ? 'var(--brand-primary)' : 'var(--surface-3)',
          color: primary ? '#ffffff' : 'var(--text-2)',
          fontSize: 11,
          fontWeight: 800,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        }}
      >
        {box.cta}
        <ArrowRight size={11} style={{ transform: 'scaleX(-1)' }} />
      </div>
    </div>
  );
}

export default function WelcomeScreenTab() {
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const { settings, isLoading } = useJobaSettings();
  const [saving, setSaving] = useState('');
  const current = settings.welcome_box_order === 'worker_first' ? 'worker_first' : 'publisher_first';

  const save = async (key) => {
    if (key === current || saving) return;
    setSaving(key);
    try {
      const list = await base44.entities.JobaSettings.list('-updated_date', 5);
      const record = list[0];
      const payload = { welcome_box_order: key, updated_by: me?.full_name || 'admin' };
      if (record?.id) await base44.entities.JobaSettings.update(record.id, payload);
      else await base44.entities.JobaSettings.create(payload);
      await queryClient.invalidateQueries({ queryKey: ['jobaSettings'] });
      toast.success('סדר הקוביות עודכן — בתוקף מיידי');
    } catch (e) {
      toast.error('שגיאה בשמירה: ' + (e?.message || ''));
    } finally {
      setSaving('');
    }
  };

  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 50 }}>
        <Loader2 size={22} className="animate-spin" color="var(--brand-primary)" />
      </div>
    );
  }

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          background: 'var(--surface-2)',
          border: '1px solid var(--border-1)',
          borderRadius: 14,
          padding: '14px 16px',
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--text-1)', marginBottom: 4 }}>
          איזו קובייה מוצגת ראשונה במסך הפתיחה?
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.6 }}>
          המסך שמוצג למי שעוד לא בחר מסלול. הקובייה העליונה היא זו שמקבלת את הכפתור הצבעוני,
          והשינוי חל מיד על כל מי שפותח את המסך.
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
        {OPTIONS.map((opt) => {
          const selected = current === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => save(opt.key)}
              disabled={!!saving}
              style={{
                textAlign: 'right',
                cursor: saving ? 'wait' : 'pointer',
                background: 'var(--surface-2)',
                border: `2px solid ${selected ? 'var(--brand-primary)' : 'var(--border-1)'}`,
                borderRadius: 16,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ flex: 1, fontSize: 13.5, fontWeight: 900, color: 'var(--text-1)' }}>
                  {opt.label}
                </span>
                {saving === opt.key ? (
                  <Loader2 size={16} className="animate-spin" color="var(--brand-primary)" />
                ) : selected ? (
                  <CheckCircle size={17} color="var(--brand-primary)" />
                ) : null}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <MiniBox box={opt.top} primary />
                <MiniBox box={opt.bottom} primary={false} />
              </div>

              <div style={{ fontSize: 11.5, color: 'var(--text-3)', lineHeight: 1.5 }}>{opt.hint}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}