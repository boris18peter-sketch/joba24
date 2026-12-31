import { Megaphone, Clock3, UserCheck, ShieldCheck } from 'lucide-react';

/**
 * PublishAfterPostList — the model, said once, on the last screen of the form.
 *
 * A publisher arriving from a campaign has never used Joba24. Up to this screen
 * they have answered questions; here they are about to commit, and the one thing
 * they still do not know is what happens next. Four short lines answer it, in
 * the order it happens: the task is distributed, answers arrive, they choose —
 * and it costs nothing to try.
 *
 * ── IT IS NOT A CARD ────────────────────────────────────────────────────────
 * No frame, no fill, no tinted background — a heading and four rows, each with
 * one brand-coloured icon. The form is a column of plain fields, and a boxed
 * section here would read as an advertisement inside it.
 *
 * ── SIZE ───────────────────────────────────────────────────────────────────
 * This is the last thing read before pressing publish, so it is set larger than
 * the helper text around it: a heading that can be found at a glance, and lines
 * at body size with room between them, so four sentences read as four steps
 * rather than a paragraph.
 *
 * Each icon is the meaning of its own line — a megaphone for distributing the
 * task, a clock for "within minutes", a check for approving, a shield for the
 * promise that nothing is paid up front. Nothing here is repeated on another
 * screen, so the model is explained once and never nagged.
 */
const STEPS = [
  { Icon: Megaphone, text: 'נפיץ את המשימה לבעלי מקצוע מתאימים.' },
  { Icon: Clock3, text: 'תוך דקות תקבל מועמדויות במחיר ובתנאים שקבעת.' },
  { Icon: UserCheck, text: 'כל מה שנשאר לך הוא לבחור את מי לאשר.' },
  { Icon: ShieldCheck, text: 'ללא תשלום מראש וללא התחייבות!' },
];

export default function PublishAfterPostList() {
  return (
    <div style={{ marginTop: 24 }}>
      <div style={{
        fontSize: 17, fontWeight: 800, color: 'var(--text-1)',
        letterSpacing: -0.3, marginBottom: 14,
      }}>
        מכאן אנחנו דואגים לשאר!
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        {STEPS.map(({ Icon, text }) => (
          <div key={text} style={{ display: 'flex', alignItems: 'flex-start', gap: 11 }}>
            <Icon
              size={20}
              strokeWidth={2.1}
              style={{ color: 'var(--brand-primary)', flexShrink: 0, marginTop: 1 }}
            />
            <span style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--text-2)' }}>
              {text}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}