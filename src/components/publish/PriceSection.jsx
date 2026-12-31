import { useRef } from 'react';
import { HelpCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import SectionCard from '@/components/publish/SectionCard';

/**
 * PriceSection — the budget question, in both forms the app offers.
 *
 * The long form keeps exactly the block it always had. The slider asks the same
 * question in the order a person answers it: the reassurance that the number is
 * theirs to set, then the recommendation, then the field they type into. The
 * recommendation used to sit UNDER the field, so the answer arrived after the
 * question had already been answered — which is why it was so easy to miss.
 *
 * Both variants write through the same `set` / `updateHourly` handlers, so the
 * value published is identical whichever form was used.
 */
export default function PriceSection({
  form, set, t, isHourly, errors, hasActiveApplications, updateHourly,
  scheduleDriven, formatDuration, scheduleMinutes,
  showPriceHelp, onTogglePriceHelp, fieldOn, suggestion, clearError, slider = false,
}) {
  const fieldStyle = (extra = {}) => ({
    background: 'var(--input-bg)',
    border: `1px solid ${errors.price ? '#ef4444' : 'var(--border-1)'}`,
    borderRadius: 12,
    opacity: hasActiveApplications ? 0.5 : 1,
    ...extra,
  });

  // ── THE HOURLY ANSWER: a rate, a number of hours, and the total ────────────
  // An hourly job is TWO answers, and the second one is the one people forget:
  // finishing the rate and closing the keyboard felt like finishing the
  // question, so the hours stayed empty and the total stayed ₪0. Confirming the
  // rate therefore hands the cursor straight to the hours — one less tap, and
  // the second box is impossible to miss.
  const rateRef = useRef(null);
  const hoursRef = useRef(null);
  const handOverToHours = () => {
    if (scheduleDriven || hasActiveApplications) return;
    if (!form.hourly_rate || form.hours) return;
    hoursRef.current?.focus();
  };

  const hourlyFields = (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
        <div>
          <Input type="text" inputMode="numeric" pattern="[0-9]*" placeholder="50"
            ref={rateRef}
            value={form.hourly_rate}
            onChange={e => { if (hasActiveApplications) return; const v = e.target.value.replace(/[^0-9]/g, ''); updateHourly('hourly_rate', v); clearError?.(); }}
            onBlur={handOverToHours}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handOverToHours(); } }}
            disabled={hasActiveApplications}
            className={slider ? 'j-answer-lg' : undefined}
            style={fieldStyle({ height: slider ? 60 : 48, fontSize: 18, fontWeight: 600 })}
          />
          <p style={{ fontSize: 10, color: 'var(--text-3)', marginTop: 4, fontWeight: 600 }}>{t('ct_per_hour')}</p>
        </div>
        <div>
          {scheduleDriven ? (
            <div style={{ height: 48, borderRadius: 12, border: '1.5px solid #bbf7d0', background: 'linear-gradient(135deg,#f0fdf4,#dcfce7)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 800, color: '#166534' }}>
              {formatDuration(scheduleMinutes)}
            </div>
          ) : (
            <Input type="text" inputMode="decimal" pattern="[0-9.]*" placeholder="3"
              ref={hoursRef}
              value={form.hours}
              onChange={e => { if (hasActiveApplications) return; const v = e.target.value.replace(/[^0-9.]/g, ''); updateHourly('hours', v); clearError?.(); }}
              disabled={hasActiveApplications}
              className={slider ? 'j-answer-lg' : undefined}
              style={fieldStyle({ height: slider ? 60 : 48, fontSize: 18, fontWeight: 600 })}
            />
          )}
          <p style={{ fontSize: 10, color: 'var(--text-3)', marginTop: 4, fontWeight: 600 }}>{scheduleDriven ? t('ct_from_schedule') : t('ct_num_hours')}</p>
        </div>
      </div>

      {form.hourly_rate && form.hours ? (
        scheduleDriven ? (
          <div style={{ background: 'linear-gradient(135deg,#f0fdf4,#dcfce7)', border: '1px solid #bbf7d0', borderRadius: 12, padding: '12px 14px', marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 11, color: 'var(--color-success)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>{t('ct_auto_calc')}</span>
              <span style={{ fontSize: 11, color: '#166534', fontWeight: 600 }}>{scheduleMinutes < 60 ? formatDuration(scheduleMinutes) : `₪${form.hourly_rate} לשעה · ${formatDuration(scheduleMinutes)}`}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid #bbf7d0' }}>
              <span style={{ fontSize: 14.5, color: '#166534', fontWeight: 800 }}>{t('ct_total')}</span>
              <span style={{ fontSize: 22, fontWeight: 900, color: '#059669' }}>₪{Math.round((Number(form.hourly_rate) || 0) * (parseFloat(form.hours) || 0))}</span>
            </div>
          </div>
        ) : (
          <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, padding: '10px 14px', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 14.5, color: '#166534', fontWeight: 800 }}>{t('ct_total')}</span>
            <span style={{ fontSize: 22, fontWeight: 900, color: '#059669' }}>₪{Math.round((Number(form.hourly_rate) || 0) * (parseFloat(form.hours) || 0))}</span>
          </div>
        )
      ) : (
        /* Guidance, not a warning. This was an orange banner with a frame and a
           fill, which read as an error on a screen where nothing had gone wrong
           yet — the publisher had simply not finished typing. */
        <p style={{ color: 'var(--text-3)', marginTop: 2, marginBottom: 8 }}>
          {scheduleDriven ? t('ct_enter_rate') : t('ct_enter_rate_hours')}
        </p>
      )}
    </>
  );

  // ── THE FIXED BUDGET: one field, with the shekel on the side the digits are
  // not, so it follows the writing direction instead of a screen edge. ────────
  // The step-by-step form gives the one number on its screen the size of the
  // answer it is — the long form keeps the field it has always had.
  const budgetField = (
    <div style={{ position: 'relative', marginBottom: 8 }}>
      <Input type="text" inputMode="numeric" pattern="[0-9]*" placeholder=""
        value={form.price}
        onChange={e => { if (hasActiveApplications) return; const v = e.target.value.replace(/[^0-9]/g, ''); set('price', v); clearError?.(); }}
        disabled={hasActiveApplications}
        style={slider
          ? fieldStyle({ height: 56, fontSize: 22, fontWeight: 700, paddingInlineEnd: 42, boxShadow: 'none' })
          : fieldStyle({ height: 48, fontSize: 18, fontWeight: 600, paddingInlineEnd: 40, boxShadow: 'none' })}
      />
      <span
        aria-hidden="true"
        style={{
          position: 'absolute', insetInlineEnd: 14, top: '50%', transform: 'translateY(-50%)',
          fontSize: slider ? 19 : 17, fontWeight: 700, color: 'var(--text-3)', pointerEvents: 'none',
        }}
      >
        ₪
      </span>
    </div>
  );

  const bump = fieldOn('auto_bump') && (
    <>
      <button type="button" onClick={() => set('auto_bump_enabled', !form.auto_bump_enabled)}
        style={{ marginTop: 12, width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, textAlign: 'right', cursor: 'pointer', background: form.auto_bump_enabled ? '#fffbeb' : 'var(--surface-3)', border: `1px solid ${form.auto_bump_enabled ? '#fcd34d' : 'var(--border-1)'}` }}
      >
        <div style={{ width: 20, height: 20, borderRadius: 6, border: `2px solid ${form.auto_bump_enabled ? '#f59e0b' : '#cbd5e1'}`, background: form.auto_bump_enabled ? '#f59e0b' : 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {form.auto_bump_enabled && <span style={{ color: 'var(--brand-btn-primary-text, white)', fontSize: 11 }}>✓</span>}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-1)' }}>{t('ct_bump_title')}</div>
          <div style={{ fontSize: 12.5, color: 'var(--pub-muted)', marginTop: 2, lineHeight: 1.45, fontWeight: 400 }}>{t('ct_bump_desc')}</div>
        </div>
      </button>
      {form.auto_bump_enabled && (
        <div style={{ marginTop: 10, padding: '12px 14px', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 14 }}>
          <Label className="text-sm font-semibold block" style={{ color: '#92400e', marginBottom: 4 }}>{isHourly ? t('ct_max_price_total') : t('ct_max_price')}</Label>
          <div style={{ fontSize: 11, color: '#b45309', marginBottom: 8, lineHeight: 1.4 }}>{isHourly ? t('ct_bump_help_hourly', { price: form.price || '?' }) : t('ct_bump_help', { price: form.price || '?' })}</div>
          <Input type="text" inputMode="numeric" pattern="[0-9]*" placeholder="250"
            value={form.max_price}
            onChange={e => set('max_price', e.target.value.replace(/[^0-9]/g, ''))}
            style={{ background: 'white', border: `1.5px solid ${form.max_price && Number(form.max_price) <= Number(form.price) ? '#ef4444' : '#fcd34d'}`, borderRadius: 12, height: 44, fontSize: 16, fontWeight: 700 }}
          />
          {form.max_price && Number(form.max_price) <= Number(form.price) && (
            <p style={{ fontSize: 12, color: '#ef4444', marginTop: 6, fontWeight: 700 }}>{t('ct_bump_err', { price: form.price })}</p>
          )}
        </div>
      )}
    </>
  );

  // ── THE ANSWER, AT THE SIZE OF AN ANSWER ─────────────────────────────────
  // On the step-by-step form this field is the only thing the publisher types,
  // and it sat at the same weight as every other field in the form. The number
  // now has the room of a real answer: a tall field, the shekel on the reading
  // side, and the digits large and centred, so the figure can be read from an
  // arm's length the way a price should be.
  const sliderBudgetField = (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8,
      height: 72, padding: '0 18px',
      borderRadius: 14,
      background: 'var(--input-bg)',
      border: `1.5px solid ${errors.price ? '#ef4444' : 'var(--border-1)'}`,
      opacity: hasActiveApplications ? 0.5 : 1,
    }}>
      <span aria-hidden="true" style={{ fontSize: 28, fontWeight: 800, color: 'var(--text-3)', lineHeight: 1 }}>₪</span>
      <Input type="text" inputMode="numeric" pattern="[0-9]*" placeholder=""
        value={form.price}
        onChange={e => { if (hasActiveApplications) return; const v = e.target.value.replace(/[^0-9]/g, ''); set('price', v); clearError?.(); }}
        disabled={hasActiveApplications}
        className="j-price-input"
        style={{
          flex: 1, minWidth: 0, height: '100%', padding: 0, borderRadius: 0,
          background: 'transparent', border: 'none', boxShadow: 'none',
          textAlign: 'center',
        }}
      />
    </div>
  );

  // ── THE STEP-BY-STEP FORM ─────────────────────────────────────────────────
  // The question, and the reassurance that the number is the publisher's to set,
  // are the step's own headline above this block — so the screen runs straight
  // from them into the recommendation and then into the field it fills. Nothing
  // here repeats the question or explains the obvious.
  if (slider) {
    return (
      <SectionCard>
        {suggestion}
        {isHourly ? (
          <div style={{ marginTop: 16 }}>{hourlyFields}</div>
        ) : (
          // The field is the publisher's own answer, so it is named as such and
          // stands apart from the recommendation above it: taking the suggested
          // figure fills this field, and it stays fully editable afterwards.
          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-2)', marginBottom: 8 }}>
              {suggestion
                ? t('ps_or_your_price', 'או קבע מחיר משלך')
                : t('ps_your_price', 'המחיר שלך')}
            </div>
            {sliderBudgetField}
          </div>
        )}
        {hasActiveApplications && <p style={{ fontSize: 12, color: 'var(--color-danger)', marginBottom: 6 }}>{t('ct_price_locked')}</p>}
        {errors.price && <p style={{ fontSize: 12, color: '#ef4444', marginBottom: 6 }}>{t('ct_required')}</p>}
        {bump}
      </SectionCard>
    );
  }

  // ── THE LONG FORM — unchanged ─────────────────────────────────────────────
  return (
    <SectionCard>
      {isHourly ? (
        <>
          <Label className="j-pubhead" style={{ display: 'block', marginBottom: 8 }}>{t('ct_price_hour')}</Label>
          {hourlyFields}
        </>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
            <Label className="j-pubhead" style={{ margin: 0 }}>
              {t('price_label')} *
            </Label>
            <button
              type="button"
              onClick={onTogglePriceHelp}
              aria-label={t('ct_price_note')}
              aria-expanded={showPriceHelp}
              className="j-icon-btn"
              style={{
                background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                display: 'flex', alignItems: 'center', color: 'var(--text-3)',
              }}
            >
              <HelpCircle size={17} />
            </button>
          </div>
          {showPriceHelp && (
            <div style={{
              background: 'var(--surface-3)', border: '1px solid var(--border-1)',
              borderRadius: 12, padding: '10px 12px', marginBottom: 8,
              fontSize: 12, color: 'var(--text-2)', fontWeight: 600, lineHeight: 1.55,
            }}>
              {t('ct_budget_explain')} {t('ct_price_note')}
            </div>
          )}
          {budgetField}
        </>
      )}
      {hasActiveApplications && <p style={{ fontSize: 12, color: 'var(--color-danger)', marginBottom: 6 }}>{t('ct_price_locked')}</p>}
      {errors.price && <p style={{ fontSize: 11, color: '#ef4444', marginBottom: 6 }}>{t('ct_required')}</p>}
      {suggestion}
      {bump}
    </SectionCard>
  );
}