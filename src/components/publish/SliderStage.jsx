import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import PublishStepIntro from '@/components/publish/PublishStepIntro';
import SliderWorkerCount from '@/components/publish/SliderWorkerCount';

/**
 * SliderStage — one step of the form: its question, then the answer to it.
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
 * ── THE SCREEN FILLS ITSELF, WHATEVER IT HOLDS ──────────────────────────────
 * A fixed top-aligned column left a step with three short fields stacked against
 * the header and a third of the screen empty above the action bar. The step is
 * now a column that is at least as tall as the space it is given and centres its
 * content in it, biased slightly upward — so a short step sits in the upper
 * middle of the screen instead of hugging the header, and a tall one (a written
 * description, a price with a recommendation) simply grows and scrolls. Nothing
 * is ever padded out with filler: the proportions do the work.
 *
 * The system's own "reduce motion" setting is honoured — the step still arrives,
 * it just arrives without the movement.
 */
export default function SliderStage({
  step, isRTL, stepKey, fieldOn, hasCategory, category, city, children,
}) {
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
      style={{
        // At least the height of the scroller, and free to grow past it: a short
        // step is laid out in the space it has, a long one overflows and scrolls.
        minHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        // The bottom padding is the larger of the two, which is what places the
        // block in the upper middle rather than dead centre.
        paddingTop: 24,
        paddingBottom: 44,
      }}
    >
      <PublishStepIntro stepKey={stepKey} fieldOn={fieldOn} hasCategory={hasCategory} />
      <SliderWorkerCount category={category} city={city} />
      <div style={{ marginTop: 26 }}>{children}</div>
    </motion.div>
  );
}