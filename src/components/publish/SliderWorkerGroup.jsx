import { motion, useReducedMotion } from 'framer-motion';
import { useWorkerStats } from '@/hooks/useWorkerStats';

/**
 * SliderWorkerGroup — the real professionals who match this task, as a small
 * stack of faces with the number beside them.
 *
 * ── REAL PEOPLE, AND NOTHING CLAIMED BEYOND THAT ────────────────────────────
 * The faces and the number come from the SAME list (useWorkerStats), so the
 * count can never describe a different set of people than the photos do. The
 * wording is "מתאימים" — matching this task's service and city — never "זמינים
 * עכשיו": the pool does not prove that anyone is online at this second, and a
 * green dot claiming it would be a promise the app cannot keep. When nobody
 * matches, nothing is shown at all: "0 בעלי מקצוע" would be a reason to leave.
 *
 * ── IT SITS IN THE FOOTER, SO IT NEVER MOVES ────────────────────────────────
 * The band has a FIXED height whether or not there is anything in it, so the
 * action buttons under it keep the same position on every step — a row that
 * appeared and disappeared would push them up and down the whole way through
 * the form.
 *
 * It carries no surface of its own: no card, no border, no shadow. Just faces,
 * a number, and a fade when the data changes.
 */
export default function SliderWorkerGroup({ category, city }) {
  const { count, hasCity, workers } = useWorkerStats(category, city);
  const reduceMotion = useReducedMotion();

  // 3–5 real faces, as they come back: the stack is a glimpse of who is here,
  // never a list, and it is never padded with anyone who does not match.
  const faces = (workers || [])
    .map((w) => w.profile_photo)
    .filter(Boolean)
    .slice(0, 5);

  const show = !!category && count > 0;
  // Changes only when the people or the number actually change, so the fade is
  // an answer to new data and never a re-render.
  const signature = `${count}|${faces.join(',')}`;

  return (
    <div style={{ height: 40, marginTop: 12, marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {show && (
        <motion.div
          key={signature}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.25, ease: 'easeOut' }}
          style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, justifyContent: 'center' }}
        >
          {faces.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
              {faces.map((src, i) => (
                <img
                  key={`${src}-${i}`}
                  src={src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  style={{
                    width: 40, height: 40, borderRadius: '50%',
                    objectFit: 'cover', flexShrink: 0,
                    border: '2px solid var(--pub-bg)',
                    background: 'var(--surface-3)',
                    marginInlineStart: i === 0 ? 0 : -12,
                    zIndex: faces.length - i,
                  }}
                />
              ))}
            </div>
          )}
          {/* ── TWO LINES, NOT ONE TRUNCATED ONE ────────────────────────────
              The sentence now ends with "למשימה שלך", which is the whole point
              of it — and on a phone that made it longer than the row. Clipped
              with an ellipsis it would have lost exactly the words that make it
              personal, so it wraps instead: the band is sized for two lines and
              the buttons under it stay where they were. */}
          <span style={{
            fontSize: 14.5, fontWeight: 700, color: 'var(--text-2)',
            lineHeight: 1.25, minWidth: 0,
            whiteSpace: 'normal', textAlign: 'start',
          }}>
            {count} בעלי מקצוע מתאימים{hasCity ? ` ב${city}` : ''} למשימה שלך
          </span>
        </motion.div>
      )}
    </div>
  );
}