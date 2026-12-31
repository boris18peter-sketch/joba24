import { useEffect, useState } from 'react';
import { Sparkles, Loader2, Search, Wrench, Package, ChevronLeft, ChevronRight, ChevronDown, Check, RefreshCw, Calculator } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';
import { useGlobalCategories, globalFieldChain } from '@/lib/brand/globalCategories';
import { analyzePrice, getRateRange, priceSignature, peekPrice } from '@/lib/priceInsights';
import { trackEvent } from '@/lib/analytics';

// Confidence → chip styling. Keys match the `confidence` values the engine returns.
const CONFIDENCE_STYLE = {
  high:   { key: 'ps_conf_high',   label: 'גבוהה', bg: 'rgba(22,163,74,0.14)',  color: '#15803d' },
  medium: { key: 'ps_conf_medium', label: 'בינונית', bg: 'rgba(217,119,6,0.16)', color: '#b45309' },
  low:    { key: 'ps_conf_low',    label: 'בסיסית', bg: 'rgba(100,116,139,0.16)', color: '#475569' },
};

// One line of the analysis. Kept to a single short sentence: the panel is there
// to show the recommendation has a basis, not to explain the model.
function AnalysisRow({ icon, label, value }) {
  const text = String(value || '').trim();
  if (!text) return null;
  const short = text.length > 110 ? `${text.slice(0, 110).trimEnd()}…` : text;
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, marginTop: 4 }}>
      <span style={{ flexShrink: 0, marginTop: 1.5 }}>{icon}</span>
      <span style={{ fontSize: 11.5, color: 'var(--text-2)', lineHeight: 1.45, fontWeight: 400 }}>
        <strong style={{ fontWeight: 700, color: 'var(--text-1)' }}>{label}:</strong> {short}
      </span>
    </div>
  );
}

/**
 * PriceSuggestion — one recommended price for this task.
 *
 * ── IT OPENS WITH ITS ANSWER ────────────────────────────────────────────────
 * The calculation was started by this card, and this card only exists on the
 * price step — so the publisher arrived at "how much do you want to pay?" and
 * the recommendation for the task they had just described began loading at that
 * instant. It is now started ahead of time (usePricePrefetch) and read back here
 * from the same cache, so the card appears already answered. `prefetched` is that
 * answer, handed in directly when the caller has it.
 *
 * ── IT NEVER DISAPPEARS ─────────────────────────────────────────────────────
 * While a figure is being worked out the card stays on the screen, at its own
 * height, saying so. It used to return nothing in the moments between details,
 * so the slot collapsed and reopened — which read as the recommendation failing.
 *
 * ── IT NEVER TOUCHES THE PRICE ON ITS OWN ───────────────────────────────────
 * A number the publisher typed is theirs. The card only writes into the field
 * when it is pressed, and a failure never blocks publishing: the field is right
 * there and the form submits without a recommendation.
 *
 * `variant="slider"` is the light form of the card: the figure, the range and
 * one action, with no analysis panel — the step-by-step form shows one question
 * per screen and the recommendation is support for it, not a second screen.
 */
export default function PriceSuggestion({
  category, estimatedTime, description, location, isHourly, distance, images,
  detailsText, requirementsText, onAccept, prefetched, variant = 'default',
}) {
  const { t, isRTL, lang } = useLanguage();
  const { map: categoryMap } = useGlobalCategories();
  const compact = variant === 'slider';

  // The model must receive the category as a HUMAN NAME with its taxonomy
  // context, never the raw slug: "elec_panel" means nothing to it, while
  // "חשמל › לוח חשמל" pins both the trade and the specific job.
  const row = category ? categoryMap[category] : null;
  const categoryLabel = row
    ? globalFieldChain(row, categoryMap).map(n => n.label).filter(Boolean).join(' › ')
    : '';

  const photoKey = (images || []).join(',');
  const hasPhotos = photoKey.length > 0;

  // ── WHAT THE ANALYSIS NEEDS BEFORE IT CAN SAY ANYTHING TAILORED ──────────
  const hasDetails = (detailsText || '').trim().length > 0;
  const hasRequirements = (requirementsText || '').trim().length > 0;
  const hasText = (description || '').trim().length >= 15;
  // ── WHAT IT TAKES TO SAY SOMETHING ────────────────────────────────────────
  // The long form waits for a description (or the category's answers) before it
  // offers a figure. The step-by-step form is standing ON the price screen: the
  // service is chosen and the engine has a market range for it, so a short
  // description must not be the reason the recommendation is missing from the
  // one screen that asks for a price.
  const ready = compact
    ? !!category
    : !!category && (hasText || hasPhotos || hasDetails || hasRequirements);

  const input = {
    category, categoryLabel, estimatedTime, description, location, isHourly,
    distance, images, lang, detailsText, requirementsText,
  };

  // ── ONE STABLE KEY FOR "THE DETAILS THE PRICE DEPENDS ON" ────────────────
  // A signature of the actual content is the only thing that may trigger a new
  // recommendation, so a re-render can never change the number on screen — and
  // a recommendation for DIFFERENT details is replaced instead of being left
  // there as a stale figure.
  const signature = priceSignature(input);

  const cachedOnMount = prefetched || peekPrice(input) || null;
  const [result, setResult] = useState(cachedOnMount);
  const [status, setStatus] = useState(cachedOnMount ? 'ok' : 'loading');
  const [attempt, setAttempt] = useState(0);
  const [applied, setApplied] = useState(false);
  // The step-by-step form shows the figure first and the calculation on request:
  // a publisher who trusts the number never opens it, and one who does not can
  // read exactly what the recommendation was built from.
  const [explain, setExplain] = useState(false);

  useEffect(() => {
    if (!category || !ready) return;

    // An answer already computed for these exact details is shown at once: no
    // spinner, no recalculation, no change of mind a second later.
    const cached = prefetched || peekPrice(input);
    if (cached) {
      setResult(cached);
      setStatus('ok');
      return;
    }

    let cancelled = false;
    setResult(null);
    setStatus('loading');

    const fallback = () => {
      const r = getRateRange(category, isHourly);
      return { min: r.min, max: r.max, reason: t('ps_market_fallback'), confidence: 'low' };
    };

    const timer = setTimeout(async () => {
      try {
        const res = await analyzePrice(input);
        if (cancelled) return;
        if (res) {
          setResult(res);
          setStatus('ok');
        } else if (compact) {
          // The step-by-step form says what happened and offers another try,
          // rather than presenting a market range as if it were a recommendation.
          setStatus('error');
        } else {
          setResult(fallback());
          setStatus('ok');
        }
      } catch {
        if (cancelled) return;
        if (compact) setStatus('error');
        else { setResult(fallback()); setStatus('ok'); }
      }
    }, compact ? 200 : 900);

    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, ready, attempt]);

  const surface = {
    width: '100%',
    textAlign: isRTL ? 'right' : 'left',
    background: 'var(--brand-primary-light)',
    border: 'none',
    borderRadius: 12,
    padding: '10px 12px',
    marginTop: 8,
  };

  // ── NOTHING UNTIL THERE IS SOMETHING TO CALCULATE ────────────────────────
  // Offering to recommend a price for a task nobody has described yet is a
  // promise the app cannot keep. The card appears once there is something real
  // to read: a description, photos, or the category's own answers.
  if (!ready) return null;

  // ── STATE 2 — ANALYSING ───────────────────────────────────────────────────
  if (status === 'loading') {
    return (
      <div dir={isRTL ? 'rtl' : 'ltr'} style={{ ...surface, ...(compact ? { minHeight: 66 } : {}) }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={13} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-1)' }}>
            {compact ? t('ps_title_compact', 'המלצת AI למחיר') : t('ps_title', 'המלצת מחיר AI')}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 5 }}>
          <Loader2 size={13} className="animate-spin" color="var(--brand-primary)" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: 'var(--text-2)', fontWeight: 400 }}>
            {t('ps_analyzing_short', 'מנתחים את פרטי המשימה שלך…')}
          </span>
        </div>
      </div>
    );
  }

  // ── STATE 2b — COULD NOT CALCULATE (step-by-step form only) ──────────────
  if (status === 'error') {
    return (
      <div dir={isRTL ? 'rtl' : 'ltr'} style={{ ...surface, minHeight: 66 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={13} color="var(--text-3)" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-1)' }}>
            {t('ps_title_compact', 'המלצת AI למשימה שלך')}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 5 }}>
          <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
            {t('ps_error', 'לא הצלחנו לחשב המלצה כרגע')}
          </span>
          <button
            type="button"
            onClick={() => { setStatus('loading'); setAttempt(a => a + 1); }}
            style={{
              display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0,
              background: 'none', border: 'none', padding: '4px 2px', cursor: 'pointer',
              fontSize: 12.5, fontWeight: 800, color: 'var(--brand-primary)',
              minHeight: 'unset', minWidth: 'unset',
            }}
          >
            <RefreshCw size={12} /> {t('ps_retry', 'נסה שוב')}
          </button>
        </div>
      </div>
    );
  }

  // ── STATE 3 — THE RECOMMENDATION ──────────────────────────────────────────
  const round10 = (n) => Math.round(Number(n) / 10) * 10;
  const low = round10(result.min);
  const high = Math.max(round10(result.max), low + 10);
  // The single figure is the middle of the estimated range: the number the
  // budget field should hold. The range stays visible as context, never as a
  // choice — the recommendation is supposed to answer, not ask.
  const amount = round10((result.min + result.max) / 2);

  const conf = CONFIDENCE_STYLE[result.confidence] || CONFIDENCE_STYLE.low;
  // ── A MATERIALS LINE ONLY WHEN THERE ARE MATERIALS ────────────────────────
  const materialsText = String(result.materials || '').trim();
  const hasMaterials = Number(result.materials_cost_max) > 0
    && materialsText.length > 0
    && !/^(לא |אין |ללא |nothing|no )/i.test(materialsText);
  const hasAnalysis = !!(result.identified || result.requiredWork || hasMaterials);
  const Chevron = isRTL ? ChevronLeft : ChevronRight;
  const suffix = isHourly ? t('ps_hourly_suffix') : '';

  const accept = () => {
    onAccept(amount);
    setApplied(true);
    // The publisher took the recommendation — the mid-funnel signal that the
    // price assistant actually changed a decision.
    trackEvent('ai_price_recommendation_used', {}, { dedupeKey: 'ai-price' });
  };

  // ── THE STEP-BY-STEP FORM: a title, one figure, its range, one action ────
  // The card ANSWERS the question the screen asks, so it leads with the number
  // and closes with the one thing to press — and it is not itself a button any
  // more. A whole card that also contained a button gave the same action two
  // tap targets of different sizes; the figure is now read, and the button is
  // pressed.
  if (compact) {
    return (
      <div dir={isRTL ? 'rtl' : 'ltr'}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10,
          fontSize: 14, fontWeight: 800, color: 'var(--text-1)',
        }}>
          <Sparkles size={16} color="var(--brand-primary)" />
          {t('ps_title_compact', 'המלצת AI למחיר')}
        </div>

        <div style={{
          background: 'var(--brand-primary-light)',
          border: '1px solid var(--border-2)',
          borderRadius: 16,
          padding: '16px 16px 14px',
        }}>
          {/* ── THE FIGURE IS THE ACTION ─────────────────────────────────────
              Tapping the recommendation used to do nothing at all: the price
              only moved after a second, smaller button was pressed, so the one
              thing on screen that looks like the answer was the one thing that
              was not. The figure and its range are now the control that fills
              the budget — one tap, immediately — and the reasoning stays a
              separate control below it, so reading "איך חישבנו" never also
              changes the price. */}
          <button
            type="button"
            onClick={accept}
            aria-label={t('ps_use_recommended', 'השתמש במחיר המומלץ')}
            style={{
              display: 'block', width: '100%', padding: 0, border: 'none',
              background: 'none', textAlign: 'inherit', font: 'inherit',
              cursor: 'pointer', minHeight: 'unset', WebkitTapHighlightColor: 'transparent',
            }}
          >
            <div dir="ltr" style={{
              fontSize: 40, fontWeight: 900, color: 'var(--brand-primary)',
              letterSpacing: -1.6, lineHeight: 1,
              textAlign: isRTL ? 'right' : 'left',
            }}>
              ₪{amount}{suffix}
            </div>

            <div style={{ fontSize: 13.5, color: 'var(--text-2)', fontWeight: 500, marginTop: 9 }}>
              {t('ps_range_label', 'טווח מחירים משוער')}:{' '}
              <span dir="ltr" style={{ fontWeight: 700, color: 'var(--text-1)' }}>{low}–{high} ₪{suffix}</span>
            </div>

            <div style={{
              display: 'flex', alignItems: 'center', gap: 4, marginTop: 6,
              fontSize: 12.5, fontWeight: 800,
              color: applied ? 'var(--color-success)' : 'var(--brand-primary)',
            }}>
              {applied
                ? <><Check size={14} strokeWidth={3} /> {t('ps_price_updated', 'המחיר עודכן')}</>
                : <>{t('ps_tap_to_apply', 'לחץ לעדכון התקציב')} <Chevron size={14} /></>}
            </div>
          </button>

          {/* ── THE CALCULATION, ONE TAP AWAY ────────────────────────────────
              The figure answers the question the screen asks, so it stays the
              loudest thing here and the reasoning stays folded under it. Opening
              it shows the same rows the long form always shows — what the task
              was understood to be, what work it needs, the materials, the
              confidence and the model's own short explanation — so the publisher
              can see HOW the number was reached instead of taking it on trust. */}
          {hasAnalysis && (
            <div style={{ marginTop: 10 }}>
              <button
                type="button"
                onClick={() => setExplain((v) => !v)}
                aria-expanded={explain}
                style={{
                  display: 'flex', alignItems: 'center', gap: 5, width: '100%',
                  background: 'none', border: 'none', padding: '2px 0',
                  cursor: 'pointer', minHeight: 'unset', minWidth: 'unset',
                  fontSize: 12.5, fontWeight: 700, color: 'var(--brand-primary)',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                <Calculator size={13} />
                <span style={{ flex: 1, textAlign: isRTL ? 'right' : 'left' }}>
                  {t('ps_how_calc', 'איך חישבנו את ההמלצה?')}
                </span>
                <ChevronDown
                  size={15}
                  style={{ transition: 'transform 0.18s ease', transform: explain ? 'rotate(180deg)' : 'none' }}
                />
              </button>

              {explain && (
                <div style={{
                  marginTop: 8, paddingTop: 8,
                  borderTop: '1px solid var(--border-2)',
                }}>
                  <AnalysisRow icon={<Search size={11} color="var(--brand-primary)" />} label={t('ps_identified')} value={result.identified} />
                  <AnalysisRow icon={<Wrench size={11} color="var(--brand-primary)" />} label={t('ps_required')} value={result.requiredWork} />
                  {hasMaterials && <AnalysisRow icon={<Package size={11} color="var(--brand-primary)" />} label={t('ps_materials')} value={materialsText} />}
                  {String(result.reason || '').trim() && (
                    <AnalysisRow icon={<Calculator size={11} color="var(--brand-primary)" />} label={t('ps_reason', 'הסבר החישוב')} value={result.reason} />
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-2)' }}>{t('ps_confidence')}:</span>
                    <span style={{ fontSize: 10.5, fontWeight: 700, background: conf.bg, color: conf.color, borderRadius: 999, padding: '1px 7px' }}>
                      {t(conf.key, conf.label)}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 400, lineHeight: 1.45, marginTop: 6 }}>
                    {t('ps_estimate_only', 'זוהי הערכת מחיר בלבד, בהתאם לפרטים שהזנת. התקציב לבחירתך.')}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={accept}
            style={{
              marginTop: 14, width: '100%', height: 48, borderRadius: 12,
              border: applied ? '1px solid var(--color-success-border)' : 'none',
              cursor: 'pointer',
              background: applied ? 'var(--color-success-bg)' : 'var(--brand-primary)',
              color: applied ? 'var(--color-success)' : 'var(--brand-btn-primary-text, #ffffff)',
              fontSize: 15, fontWeight: 800,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            {applied
              ? <><Check size={17} strokeWidth={3} /> {t('ps_price_updated', 'המחיר עודכן')}</>
              : <>{t('ps_use_recommended', 'השתמש במחיר המומלץ')} <Chevron size={17} /></>}
          </button>
        </div>
      </div>
    );
  }

  const divider = <div style={{ height: 1, background: 'var(--border-2)', margin: '7px 0' }} />;

  return (
    <div dir={isRTL ? 'rtl' : 'ltr'} style={{ marginTop: 8 }}>
      {/* THE WHOLE BOX IS THE ACTION — price, range, analysis and note are one
          element, so nothing inside needs its own control. */}
      <button
        type="button"
        onClick={accept}
        style={{ ...surface, marginTop: 0, cursor: 'pointer', boxShadow: 'none', minHeight: 'unset', WebkitTapHighlightColor: 'transparent', display: 'block' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <Sparkles size={12} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-2)' }}>
            {t('ps_title', 'המלצת מחיר AI')}
          </span>
        </div>

        {/* THE RECOMMENDED PRICE — the largest thing on the card */}
        <div dir="ltr" style={{
          fontSize: 26, fontWeight: 900, color: 'var(--brand-primary)',
          letterSpacing: -0.6, lineHeight: 1.1, marginTop: 2,
          textAlign: isRTL ? 'right' : 'left',
        }}>
          ₪{amount}{suffix}
        </div>

        {/* THE RANGE — context, not options */}
        <div style={{ fontSize: 12, color: 'var(--text-2)', fontWeight: 500, marginTop: 1 }}>
          {t('ps_range_label', 'טווח מחירים משוער')}:{' '}
          <span dir="ltr" style={{ fontWeight: 700, color: 'var(--text-1)' }}>{low}–{high} ₪{suffix}</span>
        </div>

        <div style={{ fontSize: 10.5, color: 'var(--text-2)', fontWeight: 400, marginTop: 1 }}>
          {t('ps_based_on_your_input', 'בהתבסס על פרטי המשימה שהזנת')}
        </div>

        {/* THE AFFORDANCE — a chevron before, a single tick after */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 4, marginTop: 5,
          fontSize: 11.5, fontWeight: 700,
          color: applied ? 'var(--color-success)' : 'var(--brand-primary)',
        }}>
          {applied
            ? <><Check size={13} /> {t('ps_price_updated', 'המחיר עודכן')}</>
            : <>{t('ps_tap_to_apply', 'לחץ לעדכון התקציב')} <Chevron size={13} /></>}
        </div>

        {/* ── THE ANALYSIS — always visible, inside the same box ───────────── */}
        {hasAnalysis && (
          <>
            {divider}
            <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text-3)', letterSpacing: 0.2 }}>
              {t('ps_analysis_title', 'ניתוח פרטי המשימה שלך')}
            </div>
            <AnalysisRow icon={<Search size={11} color="var(--brand-primary)" />} label={t('ps_identified')} value={result.identified} />
            <AnalysisRow icon={<Wrench size={11} color="var(--brand-primary)" />} label={t('ps_required')} value={result.requiredWork} />
            {hasMaterials && <AnalysisRow icon={<Package size={11} color="var(--brand-primary)" />} label={t('ps_materials')} value={materialsText} />}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 5 }}>
              <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-2)' }}>{t('ps_confidence')}:</span>
              <span style={{ fontSize: 9.5, fontWeight: 700, background: conf.bg, color: conf.color, borderRadius: 999, padding: '1px 7px' }}>
                {t(conf.key, conf.label)}
              </span>
            </div>
          </>
        )}

        {divider}

        {/* THE DISCLOSURE — always present, and readable (never the faintest ink) */}
        <div style={{ fontSize: 10.5, color: 'var(--text-2)', fontWeight: 500, lineHeight: 1.45 }}>
          {t('ps_estimate_only', 'זוהי הערכת מחיר בלבד, בהתאם לפרטים שהזנת. התקציב לבחירתך.')}
        </div>
      </button>
    </div>
  );
}