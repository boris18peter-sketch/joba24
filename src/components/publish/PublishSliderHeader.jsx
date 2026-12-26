import { X } from 'lucide-react';

/**
 * PublishSliderHeader — the form's chrome, and nothing else.
 *
 * ── IT CARRIES NO QUESTION ──────────────────────────────────────────────────
 * This used to hold the step's question, the worker count and the progress in
 * one band, so the sentence the screen exists to ask was shoulder to shoulder
 * with a close button. The question now lives in the content area as the
 * screen's headline (see PublishStepIntro), and this band keeps only what is
 * true of every step: the way out, and how far along the publisher is.
 *
 * That is what separates the header from the question: the header is a thin
 * strip of chrome with no line under it, and the question begins well below it,
 * at a size nothing on the strip can compete with.
 *
 * The progress is a line, not a row of pips: a row told the publisher how MANY
 * screens were left and made a short form feel long. The width animates, so a
 * step forward is felt rather than announced.
 */
export default function PublishSliderHeader({ step, total, onClose }) {
  const pct = total > 0 ? Math.round(((step + 1) / total) * 100) : 100;

  return (
    <div style={{
      flexShrink: 0,
      background: 'var(--pub-bg)',
      padding: '8px 16px 2px',
      position: 'relative',
      zIndex: 5,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button
          type="button"
          onClick={onClose}
          aria-label="סגירה"
          style={{
            width: 32, height: 32, minHeight: 32, minWidth: 32, flexShrink: 0,
            borderRadius: 10, background: 'transparent', border: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', padding: 0,
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <X size={19} color="var(--text-2)" strokeWidth={2.4} />
        </button>

        <div style={{
          flex: 1, height: 3, borderRadius: 99,
          background: 'var(--surface-3)', overflow: 'hidden',
        }}>
          <div style={{
            height: '100%', width: `${pct}%`, borderRadius: 99,
            background: 'var(--brand-primary)',
            transition: 'width 240ms cubic-bezier(0.32, 0.72, 0, 1)',
          }} />
        </div>
      </div>
    </div>
  );
}