import { wizardCopy } from '@/lib/publishWizardCopy';

/**
 * PublishStepIntro — the question the current step asks.
 *
 * It used to open every screen with an icon tile, a headline and a paragraph of
 * explanation. The paragraph was read once; after that it stood between the
 * question and the thing to press, on every single step. What is left is the one
 * line that matters, at heading weight, so the eye lands on the question first
 * and never has to read past anything to find it.
 *
 * The icon is gone for the same reason: a step is identified by its question,
 * and a second mark competing with it only split the attention.
 */
export default function PublishStepIntro({ stepKey, fieldOn, hasCategory }) {
  const { title } = wizardCopy(stepKey, fieldOn, hasCategory);
  if (!title) return null;

  return (
    <h2 style={{
      margin: 0,
      fontSize: 22,
      fontWeight: 800,
      lineHeight: 1.28,
      letterSpacing: -0.5,
      color: 'var(--text-1)',
    }}>
      {title}
    </h2>
  );
}