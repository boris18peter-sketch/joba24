import { Clock, Calendar, X, Check } from 'lucide-react';
import { Label } from '@/components/ui/label';
import SelectionSheet from '@/components/SelectionSheet';
import SectionCard from '@/components/publish/SectionCard';
import { EXPIRY_OPTIONS, URGENCY_TAGS, toLocalDatetimeInput } from '@/lib/publishScheduleOptions';

/**
 * PublishScheduleCard — the "when does this job happen?" step.
 *
 * ── WHY EACH QUESTION IS A PANEL ───────────────────────────────────────────
 * The expiry answer was a field with a fill, but the urgency question under it
 * was four loose buttons sitting straight on the page: no surface, no frame, so
 * "מתי צריך את זה?" read as a caption rather than as a question that still
 * needs an answer. Every question in this card is now the same panel — the fill
 * the description box already uses, one hairline — so the eye sees three
 * questions of equal weight and knows the step is not finished until each one
 * is answered. The unselected answers are white tiles on that fill, which is
 * what makes the chosen one unmistakable.
 *
 * ── AND THE HEADING SITS OUTSIDE THE PANEL ─────────────────────────────────
 * A heading INSIDE the fill made this step speak a different language from every
 * other step of the form, where the question sits on the page and the answer
 * sits in a field under it. All three questions here follow that rule now: the
 * heading is on the page at the form's heading weight, and only the answer is
 * inside the panel.
 */
export default function PublishScheduleCard({
  form, set, t, fieldOn,
  hasScheduleField, scheduleMinutes, scheduleSlots, formatDuration,
  slider = false,
}) {
  const anyQuestion = fieldOn('expiry') || fieldOn('urgency') || fieldOn('exact_datetime');
  if (!anyQuestion) return null;

  const panel = {
    background: 'var(--input-bg)',
    border: '1px solid var(--border-1)',
    borderRadius: 14,
    padding: '13px 13px 11px',
  };

  return (
    <SectionCard>
      {fieldOn('expiry') && (
        <div>
          {/* In the step-by-step form the step's own header asks the question, so
              the card holds only the answers. */}
          {!slider && (
            <Label className="j-pubhead" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0, marginBottom: 8 }}>
              <Clock size={16} /> {t('ct_expiry')}
            </Label>
          )}
          <div style={panel}>
            <SelectionSheet
              large={slider}
              value={form.expiry_hours === null ? 'null' : String(form.expiry_hours)}
              options={EXPIRY_OPTIONS.map((opt) => ({ value: opt.hours === null ? 'null' : String(opt.hours), label: t(opt.i18n_key) }))}
              onChange={(v) => set('expiry_hours', v === 'null' ? null : v === 'custom' ? 'custom' : parseFloat(v))}
            />
            {form.expiry_hours === 'custom' && (
              <input
                type="number" min="0.5" step="0.5" placeholder={t('ct_custom_hours_ph')}
                value={form.custom_expiry_hours}
                onChange={(e) => set('custom_expiry_hours', e.target.value)}
                style={{ width: '100%', marginTop: 8, padding: '10px 14px', borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--border-1)', outline: 'none', boxSizing: 'border-box' }}
              />
            )}
          </div>
        </div>
      )}

      {fieldOn('urgency') && (
        <div style={{ marginTop: fieldOn('expiry') ? 16 : 0 }}>
          {/* The question is this step's heading, so it sits on the page with the
              form's other headings — the panel holds only the answers. */}
          {!slider && <div className="j-pubhead" style={{ marginBottom: 8 }}>{t('ct_when_worker')}</div>}
          {/* Two columns, two rows, four short answers. The selected one is the
              brand's own blue rather than four different accent colours: four
              unrelated hues turned a simple question into a colour-coded quiz. */}
          {/* ── FOUR ANSWERS, TWO SHAPES ─────────────────────────────────────
              In the long form the four timing answers are a compact 2×2 block,
              because six more questions are waiting under them. On the
              step-by-step form this is the whole screen: the answers are full
              width, one under the other, tall enough to press without aiming,
              and the chosen one is marked on the side the eye finishes on. */}
          <div style={slider
            ? { ...panel, display: 'grid', gap: 9, padding: 10 }
            : { ...panel, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {URGENCY_TAGS.map((tag) => {
              const isActive = form.urgency_tag === tag.value;
              return (
                <button
                  key={tag.value}
                  type="button"
                  onClick={() => set('urgency_tag', isActive ? '' : tag.value)}
                  style={{
                    minHeight: slider ? 60 : 46,
                    padding: slider ? '0 16px' : '0 10px',
                    borderRadius: slider ? 14 : 12,
                    fontSize: slider ? 16.5 : 14.5,
                    fontWeight: isActive ? 700 : 500,
                    cursor: 'pointer',
                    textAlign: slider ? 'start' : 'center',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: slider ? 'space-between' : 'center',
                    gap: 8,
                    background: isActive ? 'var(--brand-primary-light)' : 'var(--surface-2)',
                    color: isActive ? 'var(--brand-primary)' : 'var(--text-2)',
                    border: `1.5px solid ${isActive ? 'var(--brand-primary)' : 'var(--border-1)'}`,
                    transition: 'all 0.15s',
                  }}
                >
                  <span>{t(tag.i18n_key)}</span>
                  {slider && isActive && <Check size={19} strokeWidth={3} style={{ flexShrink: 0 }} />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Specific date and time — hidden when the category has its own schedule
          table, which would ask the same thing twice. */}
      {fieldOn('exact_datetime') && !hasScheduleField && (
        <div style={{ marginTop: 16 }}>
          {!slider && (
            <div className="j-pubhead" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <Calendar size={16} color="var(--text-2)" strokeWidth={1.8} />
              <span>{t('ct_exact_dt')}</span>
            </div>
          )}
          <div style={panel}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="datetime-local"
                value={form.scheduled_time ? toLocalDatetimeInput(form.scheduled_time) : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  set('scheduled_time', val ? new Date(val).toISOString() : '');
                }}
                style={{ flex: 1, height: slider ? 54 : 48, borderRadius: slider ? 14 : 12, border: '1.5px solid var(--border-1)', background: 'var(--surface-2)', padding: '0 14px', color: 'var(--text-1)', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }}
              />
              {form.scheduled_time && (
                <button
                  type="button"
                  onClick={() => set('scheduled_time', '')}
                  style={{ width: slider ? 54 : 48, height: slider ? 54 : 48, borderRadius: slider ? 14 : 12, border: '1.5px solid var(--border-1)', background: 'var(--surface-2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--text-2)' }}
                  title={t('ct_reset_dt')}
                >
                  <X size={18} />
                </button>
              )}
            </div>
            <p style={{ color: 'var(--text-3)', marginTop: 6 }}>{t('ct_exact_dt_help')}</p>
          </div>
        </div>
      )}

      {fieldOn('exact_datetime') && hasScheduleField && scheduleMinutes != null && (
        <div style={{ ...panel, marginTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
            <Calendar size={15} color="var(--color-success)" strokeWidth={1.8} />
            <span style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--color-success)' }}>{t('ct_schedule_selected')}</span>
          </div>
          <div style={{ background: 'linear-gradient(135deg,#f0fdf4,#dcfce7)', border: '1px solid #bbf7d0', borderRadius: 10, padding: '9px 12px', fontSize: 13, color: '#166534', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Clock size={14} color="var(--color-success)" />
            {t('ct_total_time')} {formatDuration(scheduleMinutes)}
            {scheduleSlots.length > 1 ? ` · ${scheduleSlots.length} ${t('ct_slots')}` : ''}
          </div>
        </div>
      )}
    </SectionCard>
  );
}