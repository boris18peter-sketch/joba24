import { Inbox, UserCheck, MessageCircle } from 'lucide-react';

/**
 * PublishAfterPostList — the model, said once, on the last screen of the form.
 *
 * A publisher arriving from a campaign has never used Joba24. Up to this screen
 * they have answered questions; here they are about to commit, and the one thing
 * they still do not know is what happens next. Three short lines answer it:
 * candidates arrive, they choose one from the profiles, and the phone number
 * they just gave is how the two of them talk.
 *
 * ── IT IS NOT A CARD ────────────────────────────────────────────────────────
 * No frame, no fill, no tinted background — a heading and three rows with a
 * small brand-coloured icon each. The form is a column of plain fields, and a
 * boxed section here would read as an advertisement inside it. It sits in the
 * empty space under the field, compact enough that it adds no scrolling.
 *
 * Every line is a fact about the flow, not a promise: nothing here is repeated
 * on another screen, so the model is explained once and never nagged.
 */
const STEPS = [
  { Icon: Inbox, text: 'קבל מועמדויות מבעלי מקצוע מתאימים.' },
  { Icon: UserCheck, text: 'צפה בפרופילים ובחר את מי לאשר.' },
  { Icon: MessageCircle, text: 'צור קשר ישירות עם בעל המקצוע שבחרת.' },
];

export default function PublishAfterPostList() {
  return (
    <div style={{ marginTop: 20 }}>
      <div style={{
        fontSize: 14.5, fontWeight: 800, color: 'var(--text-1)',
        letterSpacing: -0.2, marginBottom: 10,
      }}>
        מה קורה אחרי הפרסום?
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        {STEPS.map(({ Icon, text }) => (
          <div key={text} style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
            <Icon
              size={16}
              strokeWidth={2.1}
              style={{ color: 'var(--brand-primary)', flexShrink: 0, marginTop: 2 }}
            />
            <span style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--text-2)' }}>
              {text}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}