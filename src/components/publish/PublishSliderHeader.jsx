import { X } from 'lucide-react';
import PublishStepIntro from '@/components/publish/PublishStepIntro';
import SliderWorkerCount from '@/components/publish/SliderWorkerCount';

/**
 * PublishSliderHeader — the whole top of the step-by-step form: the question
 * being asked, the way out, how many professionals can answer it, and how far
 * along this publisher is.
 *
 * ── ONE QUIET SURFACE ───────────────────────────────────────────────────────
 * This was a brand-coloured band carrying a form title, a subtitle, a worker
 * pill and a progress row — four competing things above a screen that is meant
 * to hold ONE question. It is now the page's own surface with a hairline under
 * it: the question in ink, the count as one muted line, and a thin bar that
 * moves as the form advances. Nothing on it is coloured except the progress, so
 * the only thing the eye is drawn to is the question.
 */
export default function PublishSliderHeader({
  stepKey, fieldOn, hasCategory, step, total, onClose, category, city,
}) {
  const pct = total > 0 ? Math.round(((step + 1) / total) * 100) : 100;

  return (
    <div style={{
      flexShrink: 0,
      background: 'var(--pub-bg)',
      borderBottom: '1px solid var(--pub-border)',
      padding: '10px 16px 10px',
      position: 'relative',
      zIndex: 5,
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <button
          type="button"
          onClick={onClose}
          aria-label="סגירה"
          style={{
            width: 32, height: 32, minHeight: 32, minWidth: 32, flexShrink: 0,
            borderRadius: 10, background: 'transparent', border: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', marginTop: 2, padding: 0,
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <X size={19} color="var(--text-2)" strokeWidth={2.4} />
        </button>

        <div style={{ flex: 1, minWidth: 0 }}>
          <PublishStepIntro stepKey={stepKey} fieldOn={fieldOn} hasCategory={hasCategory} />
          <SliderWorkerCount category={category} city={city} />
        </div>
      </div>

      {/* The progress is a line, not a row of pips: a row told the publisher how
          MANY screens were left and made a short form feel long. The width
          animates, so a step forward is felt rather than announced. */}
      <div style={{
        height: 3, marginTop: 10, borderRadius: 99,
        background: 'var(--surface-3)', overflow: 'hidden',
      }}>
        <div style={{
          height: '100%', width: `${pct}%`, borderRadius: 99,
          background: 'var(--brand-primary)',
          transition: 'width 240ms cubic-bezier(0.32, 0.72, 0, 1)',
        }} />
      </div>
    </div>
  );
}