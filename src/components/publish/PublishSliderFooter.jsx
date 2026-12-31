import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import SliderWorkerGroup from '@/components/publish/SliderWorkerGroup';

const H = 56;

/**
 * PublishSliderFooter — the one action bar, on every step of the form.
 *
 * ── THE SAME BAR FROM THE FIRST SCREEN TO THE LAST ─────────────────────────
 * This used to be two different bars: a nav bar between steps, and a separate
 * publish bar that replaced it on the final one. The buttons therefore changed
 * height, changed padding and had to be looked for again on the last screen —
 * the one moment they matter most. It is now ONE bar with ONE geometry: a 56px
 * primary action and a 56×56 back button, in the same place on all of them. The
 * primary action only changes what it DOES — next, or publish.
 *
 * ── THE FIRST SCREEN HAS NOTHING BESIDE ITS ACTION ─────────────────────────
 * It used to hold an empty slot where the back button would later sit, so the
 * primary button started narrow and pushed to one side — visibly off-centre on
 * the one screen everybody sees first. On the first step the action now fills
 * the row and is centred; from the second step the back button joins it and the
 * action takes the width that is left. Both rows are symmetrical: one button
 * across the row, or a button and its square, with the same 12px between them.
 *
 * ── THE FACES SIT ABOVE THE BUTTONS, ALWAYS ────────────────────────────────
 * The stack of matching professionals has a fixed band at the top of the footer,
 * so it is in the same place on every step and its arrival never nudges the
 * actions below it.
 *
 * The bar keeps the iPhone home-indicator inset, so nothing is ever under it.
 */
export default function PublishSliderFooter({
  step, isLast, canNext, missing,
  onBack, onNext, onMissing,
  onPublish, publishing, publishingLabel, publishLabel, publishIcon, highlight,
  isEditMode, onPreview, previewLabel,
  category, city,
}) {
  const primaryEnabled = isLast ? !publishing : !!canNext;

  // One label for every forward move: the first screen is already the first step
  // of the form, so "בואו נתחיל" was a second introduction where the publisher
  // expected the way on.
  const label = isLast
    ? (publishing ? (publishingLabel || 'מפרסם…') : publishLabel)
    : 'לשלב הבא';

  return (
    <div style={{
      flexShrink: 0,
      background: 'var(--pub-bg)',
      borderTop: '1px solid var(--pub-border)',
      // The home-indicator inset, unless the keyboard is up — then the bar sits
      // directly on the keyboard and the inset would leave a gap above it.
      // The consent notice is pinned to the bottom of the viewport, so its real
      // height is reserved here while it is on screen: the publish button is
      // the one control that must never end up underneath it.
      padding: '0 24px calc(max(10px, var(--j-kb-safe, env(safe-area-inset-bottom))) + var(--consent-banner-h, 0px))',
    }}>
      <SliderWorkerGroup category={category} city={city} />

      {isLast ? (
        // Two quiet things beside the action, and neither takes height from it:
        // the reassurance that publishing costs nothing today, and the way to
        // look the task over first.
        // ── THE REASSURANCE LIVES IN THE LIST, NOT HERE ─────────────────────
        // "ללא תשלום מראש וללא התחייבות" used to sit in this bar, beside the
        // action, where it was read as small print. It is now the fourth line of
        // the "מכאן אנחנו דואגים לשאר!" list on this very screen, where it is
        // read as a promise rather than a footnote. It is deliberately not in
        // both places: the same sentence twice on one screen stops being read at
        // all. `noPayLabel` is kept as a prop so the caller is unchanged.
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, minHeight: 34 }}>
          {!isEditMode && onPreview && (
            <button
              type="button"
              onClick={onPreview}
              style={{
                background: 'none', border: 'none', padding: '0 4px', minHeight: 34,
                cursor: 'pointer', color: 'var(--brand-primary)',
                fontSize: 13, fontWeight: 700, flexShrink: 0,
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              {previewLabel}
            </button>
          )}
        </div>
      ) : (!canNext && missing ? (
        // A greyed button with no reason is the fastest way to make someone
        // think the app is broken.
        <div style={{
          textAlign: 'center', fontSize: 12.5, fontWeight: 600,
          color: 'var(--text-3)', marginBottom: 6, lineHeight: 1.35,
        }}>
          כדי להמשיך צריך: {missing}
        </div>
      ) : null)}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {step > 0 && (
          <button
            type="button"
            onClick={onBack}
            aria-label="חזרה לשלב הקודם"
            style={{
              width: H, height: H, flexShrink: 0, cursor: 'pointer',
              borderRadius: 14,
              background: 'var(--surface-2)',
              border: '1px solid var(--border-1)',
              color: 'var(--text-2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: 0, WebkitTapHighlightColor: 'transparent',
            }}
          >
            <ChevronRight size={24} strokeWidth={2.4} />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            // ── A GREY BUTTON THAT DOES NOTHING TEACHES NOTHING ───────────────
            // The action stays disabled until the step is answered, but pressing
            // it anyway is the moment the publisher is asking "what is missing?"
            // So the press is caught and the missing field is opened and focused
            // for them, instead of being swallowed. Publishing is never routed
            // this way: a second press while publishing stays impossible.
            if (isLast) { if (!publishing) onPublish?.(); return; }
            if (!primaryEnabled) { onMissing?.(); return; }
            onNext?.();
          }}
          disabled={isLast ? !!publishing : false}
          aria-disabled={!primaryEnabled}
          style={{
            flex: 1, height: H, borderRadius: 14, border: 'none',
            fontSize: 16.5, fontWeight: 800,
            cursor: primaryEnabled ? 'pointer' : 'not-allowed',
            // A disabled action keeps its place so the bar never jumps, but
            // stops looking like the thing to press.
            background: primaryEnabled
              ? 'linear-gradient(135deg, var(--brand-btn-primary-bg, var(--brand-primary)), var(--brand-btn-primary-bg, var(--brand-primary-dark)))'
              : 'var(--surface-3)',
            color: primaryEnabled ? 'var(--brand-btn-primary-text, #ffffff)' : 'var(--text-3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            WebkitTapHighlightColor: 'transparent',
            // The nudge after a sign-in belongs to the button that finishes the
            // task, never to the one that merely moves to the next step.
            ...(highlight && isLast ? { animation: 'newTaskGlow 1.4s ease-in-out 4' } : {}),
          }}
        >
          {publishing && isLast ? (
            <><Loader2 size={19} className="animate-spin" /> {label}</>
          ) : isLast ? (
            <>{publishIcon}{label}</>
          ) : (
            <>{label} <ChevronLeft size={19} strokeWidth={2.6} /></>
          )}
        </button>
      </div>
    </div>
  );
}