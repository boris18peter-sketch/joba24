import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * SliderBackButton — the way back, in one fixed place.
 *
 * It is a real button, the same size and the same slot on every step of the
 * form, so "go back one screen" never has to be looked for. Nothing it does can
 * lose an answer: every step reads and writes the form's own state, so stepping
 * back and forward again shows exactly what was typed.
 */
export function SliderBackButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="חזרה לשלב הקודם"
      style={{
        width: 52, height: 52, flexShrink: 0, cursor: 'pointer',
        borderRadius: 15,
        background: 'var(--surface-3)',
        border: '1px solid var(--border-1)',
        color: 'var(--text-2)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 0, WebkitTapHighlightColor: 'transparent',
      }}
    >
      <ChevronRight size={22} strokeWidth={2.4} />
    </button>
  );
}

/**
 * PublishWizardNav — the one action bar between steps.
 *
 * ONE primary button, full width, and the way back beside it. On the last step
 * this bar renders nothing: publishing is the only action that finishes the
 * form, and it lives in the form's own action bar, with the same back button
 * beside it — so the back control keeps its exact position and size right to the
 * end of the flow.
 *
 * When the step still needs something, the button stays disabled AND the bar
 * says what is missing — a greyed button with no reason is the fastest way to
 * make someone think the app is broken.
 */
export default function PublishWizardNav({ step, canNext, missing, isLast, onBack, onNext }) {
  if (isLast) return null;

  return (
    <div style={{
      flexShrink: 0,
      background: 'var(--pub-bg)',
      borderTop: '1px solid var(--pub-border)',
      padding: '10px 16px max(10px, env(safe-area-inset-bottom))',
    }}>
      {!canNext && missing && (
        <div style={{
          textAlign: 'center', fontSize: 12.5, fontWeight: 600,
          color: 'var(--text-3)', marginBottom: 8,
        }}>
          כדי להמשיך צריך: {missing}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {step > 0 && <SliderBackButton onClick={onBack} />}

        <button
          type="button"
          onClick={onNext}
          disabled={!canNext}
          style={{
            flex: 1, height: 52, borderRadius: 15, border: 'none',
            fontSize: 16, fontWeight: 800,
            cursor: canNext ? 'pointer' : 'not-allowed',
            // A disabled CTA keeps its place so the bar never jumps, but stops
            // looking like the thing to press.
            background: canNext
              ? 'linear-gradient(135deg, var(--brand-btn-primary-bg, var(--brand-primary)), var(--brand-btn-primary-bg, var(--brand-primary-dark)))'
              : 'var(--surface-3)',
            color: canNext ? 'var(--brand-btn-primary-text, #ffffff)' : 'var(--text-3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          {step === 0 ? 'בואו נתחיל' : 'לשלב הבא'} <ChevronLeft size={18} strokeWidth={2.6} />
        </button>
      </div>
    </div>
  );
}