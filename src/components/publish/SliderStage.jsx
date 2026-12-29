import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import PublishStepIntro from '@/components/publish/PublishStepIntro';

/**
 * SliderStage — one step of the form: its question, then the answer to it.
 *
 * ── THE SAME STARTING POINT ON EVERY SCREEN ─────────────────────────────────
 * The stage is TOP-ALIGNED and never centres itself vertically. Centring made
 * the headline sit at a different height on every step — high on a screen with
 * four answers, halfway down on a screen with one field — so moving through the
 * form felt like the page was shifting under the eye. The question now always
 * begins at exactly the same distance under the header, and the answers follow
 * it in a single column. Whatever height is left over stays at the bottom, above
 * the action bar, where it reads as breathing room rather than as a gap.
 *
 * ── ONE RHYTHM BETWEEN ELEMENTS ─────────────────────────────────────────────
 * 24px under the question, then 14px between the answers (see `.j-step-body`).
 * Every step is built from the same two numbers, which is what makes the screens
 * read as one system instead of five layouts.
 *
 * ── THE DIRECTION IS THE MESSAGE ────────────────────────────────────────────
 * Going forward, the next screen arrives from the side the reading direction
 * comes FROM; going back, from the other side. In RTL that means "forward" slides
 * in from the left and "back" from the right. Only the arriving step animates,
 * over 240ms, so the header and the footer never move and nothing below the
 * content ever changes height mid-transition.
 */
export default function SliderStage({
  step, isRTL, stepKey, fieldOn, hasCategory, hideHint = false, children,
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
      initial={reduceMotion ? false : { opacity: 0, x: (isRTL ? -1 : 1) * 28 * direction }}
      animate={{ opacity: 1, x: 0 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        // ── ONE READING COLUMN, WHATEVER THE SCREEN ─────────────────────────
        // On a phone this is the whole width. On a computer the same column is
        // centred and stops at a comfortable measure: a field, a chip row or a
        // category rail stretched across a desktop window is what made the form
        // read as small and far apart instead of as one screen.
        width: '100%',
        maxWidth: 720,
        margin: '0 auto',
        paddingTop: 8,
        paddingBottom: 28,
      }}
    >
      <PublishStepIntro stepKey={stepKey} fieldOn={fieldOn} hasCategory={hasCategory} hideHint={hideHint} />
      <div className="j-step-body" style={{ marginTop: 24 }}>
        {children}
      </div>
    </motion.div>
  );
}