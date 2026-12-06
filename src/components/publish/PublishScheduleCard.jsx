import { Clock, Calendar, X } from 'lucide-react';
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
 * the description box already uses, one hairline, one heading — so the eye sees
 * three questions of equal weight and knows the step is not finished until each
 * one is answered. The unselected answers are white tiles on that fill, which is
 * what makes the chosen one unmistakable.
 */
export default function PublishScheduleCard({
  form, set, t, fieldOn,
  hasScheduleField, scheduleMinutes, scheduleSlots, formatDuration,
}) {
  const anyQuestion = fieldOn('expiry') || fieldOn('urgency') || fieldOn('exact_datetime');
  if (!anyQuestion) return null;

  const panel = {
    background: 'var(--input-bg)',
    border: '1px solid var(--border-1)',
    borderRadius: 14,
    padding: '13px 13px 11px',
  };
  const heading = { fontSize: 16, fontWeight: 700, color: 'var(--text-1)', marginBottom: 10 };

  return (
    <SectionCard>
      {fieldOn('expiry') && (
        <div style={panel}>
          <Label className="font-bold flex items-center gap-1" style={{ color: 'var(--text-1)', margin: 0, marginBottom: 10 }}>
            <Clock size={15} /> {t('ct_expiry')}
          </Label>
          <SelectionSheet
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
      )}

      {fieldOn('urgency') && (
        <div style={{ ...panel, marginTop: fieldOn('expiry') ? 10 : 0 }}>
          {/* Two columns, two rows, four short answers. The selected one is the
              brand's own blue rather than four different accent colours: four
              unrelated hues turned a simple question into a colour-coded quiz. */}
          <div style={heading}>{t('ct_when_worker')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {URGENCY_TAGS.map((tag) => {
              const isActive = form.urgency_tag === tag.value;
              return (
                <button
                  key={tag.value}
                  type="button"
                  onClick={() => set('urgency_tag', isActive ? '' : tag.value)}
                  style={{
                    minHeight: 46, padding: '0 10px', borderRadius: 12, fontSize: 14.5,
                    fontWeight: isActive ? 700 : 500,
                    cursor: 'pointer', textAlign: 'center',
                    background: isActive ? 'var(--brand-primary-light)' : 'var(--surface-2)',
                    color: isActive ? 'var(--brand-primary)' : 'var(--text-2)',
                    border: `1.5px solid ${isActive ? 'var(--brand-primary)' : 'var(--border-1)'}`,
                    transition: 'all 0.15s',
                  }}
                >
                  {t(tag.i18n_key)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Specific date and time — hidden when the category has its own schedule
          table, which would ask the same thing twice. */}
      {fieldOn('exact_datetime') && !hasScheduleField && (
        <div style={{ ...panel, marginTop: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
            <Calendar size={15} color="var(--text-2)" strokeWidth={1.8} />
            <span style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--text-1)' }}>{t('ct_exact_dt')}</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="datetime-local"
              value={form.scheduled_time ? toLocalDatetimeInput(form.scheduled_time) : ''}
              onChange={(e) => {
                const val = e.target.value;
                set('scheduled_time', val ? new Date(val).toISOString() : '');
              }}
              style={{ flex: 1, height: 48, borderRadius: 12, border: '1.5px solid var(--border-1)', background: 'var(--surface-2)', padding: '0 14px', color: 'var(--text-1)', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }}
            />
            {form.scheduled_time && (
              <button
                type="button"
                onClick={() => set('scheduled_time', '')}
                style={{ width: 48, height: 48, borderRadius: 12, border: '1.5px solid var(--border-1)', background: 'var(--surface-2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--text-2)' }}
                title={t('ct_reset_dt')}
              >
                <X size={18} />
              </button>
            )}
          </div>
          <p style={{ color: 'var(--text-3)', marginTop: 6 }}>{t('ct_exact_dt_help')}</p>
        </div>
      )}

      {fieldOn('exact_datetime') && hasScheduleField && scheduleMinutes != null && (
        <div style={{ ...panel, marginTop: 10 }}>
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