import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * SliderStage — the horizontal slide between two steps of the form.
 *
 * ── THE DIRECTION IS THE MESSAGE ────────────────────────────────────────────
 * Going forward, the next screen arrives from the side the reading direction
 * comes FROM; going back, from the other side. In RTL that means "forward" slides
 * in from the left and "back" from the right, which is what makes the movement
 * itself say "further along" or "back where I was" without a word.
 *
 * ── ONLY THE ARRIVING SCREEN MOVES ──────────────────────────────────────────
 * Animating both screens at once means two layers of content on screen for the
 * length of the transition, and in a form of different heights that is what
 * makes the page jump. The step that is leaving simply goes: the new question
 * fades and slides in over 220ms, and nothing below it ever changes height.
 *
 * The system's own "reduce motion" setting is honoured — the step still arrives,
 * it just arrives without the movement.
 */
export default function SliderStage({ step, isRTL, children }) {
  const reduceMotion = useReducedMotion();
  const prevStep = useRef(step);
  // Direction is read against the step the stage was last SHOWING. Computed
  // during render on purpose: the incoming screen needs it in its first frame.
  const direction = step >= prevStep.current ? 1 : -1;

  useEffect(() => { prevStep.current = step; }, [step]);

  return (
    <motion.div
      key={step}
      initial={reduceMotion ? false : { opacity: 0, x: (isRTL ? -1 : 1) * 24 * direction }}
      animate={{ opacity: 1, x: 0 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
    >
      {children}
    </motion.div>
  );
}