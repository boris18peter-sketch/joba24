import { X } from 'lucide-react';

/**
 * PublishSliderHeader — the form's chrome, and nothing else.
 *
 * ── THREE THINGS, ALWAYS IN THE SAME PLACE ──────────────────────────────────
 * The way out, a 4px progress line, and which step this is out of how many. It
 * is the same height and the same layout on every screen, and it never moves
 * while a step changes, because the step itself is animated BELOW it — the
 * header is outside that animation entirely.
 *
 * ── IT CARRIES NO QUESTION ──────────────────────────────────────────────────
 * The question is the screen's headline and lives in the content area (see
 * PublishStepIntro), so the one sentence the screen exists to ask is never
 * shoulder to shoulder with a close button. That separation is what gives the
 * flow a hierarchy: chrome, then question, then field, then action.
 */
export default function PublishSliderHeader({ step, total, onClose }) {
  const pct = total > 0 ? Math.round(((step + 1) / total) * 100) : 100;

  return (
    <div style={{
      flexShrink: 0,
      background: 'var(--pub-bg)',
      // The same 24px gutter as the content, so the close button, the counter
      // and every headline share one left/right edge.
      padding: '8px 24px 10px',
      position: 'relative',
      zIndex: 5,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: 34 }}>
        <button
          type="button"
          onClick={onClose}
          aria-label="סגירה"
          style={{
            width: 34, height: 34, minHeight: 34, minWidth: 34, flexShrink: 0,
            borderRadius: 10, background: 'transparent', border: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', padding: 0, marginInlineStart: -5,
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <X size={20} color="var(--text-2)" strokeWidth={2.4} />
        </button>

        <span
          dir="ltr"
          style={{
            fontSize: 12.5, fontWeight: 800, color: 'var(--text-3)',
            letterSpacing: 0.4, flexShrink: 0,
          }}
        >
          {step + 1}/{total}
        </span>
      </div>

      {/* The progress is a line, not a row of pips: a row told the publisher how
          MANY screens were left and made a short form feel long. The width
          animates, so a step forward is felt rather than announced. */}
      <div style={{
        height: 4, borderRadius: 99, marginTop: 6,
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