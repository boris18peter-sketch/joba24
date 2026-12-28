import { wizardCopy } from '@/lib/publishWizardCopy';

/**
 * PublishStepIntro — the question of the step, at the size of a question.
 *
 * ── IT IS THE SCREEN'S HEADLINE, NOT A HEADER LABEL ─────────────────────────
 * This used to be a 19px line inside the form's header, squeezed beside a close
 * button and a worker count, so the one sentence the whole screen exists to ask
 * was the same size as the chrome around it. It is now the largest thing on the
 * screen and sits in the content area, under a header that carries nothing but
 * the way out and the progress — which is what gives the flow a hierarchy: the
 * question leads, the field under it answers, the action closes the screen.
 *
 * The hint is written only where the question genuinely cannot stand alone (the
 * price, where "you set the number" is the whole point of the screen).
 */
export default function PublishStepIntro({ stepKey, fieldOn, hasCategory, hideHint = false }) {
  const { title, hint } = wizardCopy(stepKey, fieldOn, hasCategory);
  if (!title) return null;

  return (
    <div>
      <h2 className="j-step-title">{title}</h2>
      {/* The opening screen shows its categories immediately under the question,
          so a line of explanation between the two would sit in the way of the
          first thing there is to press. */}
      {!hideHint && hint && <p className="j-step-hint">{hint}</p>}
    </div>
  );
}