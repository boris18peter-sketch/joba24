import { useState } from 'react';
import { Copy, Check, Megaphone, Briefcase } from 'lucide-react';

/**
 * CampaignLinks — the two entry links a campaign needs.
 *
 * The welcome screen asks the visitor which journey they are on. A campaign is
 * sent to ONE audience and already knows the answer, so the choice in front of
 * it is a step the link was meant to remove. Both links below therefore open the
 * first-run flow with the journey already decided, which is exactly what the
 * app's own `?track=` parameter does — the same parameter the publish panel
 * reads back as "מקור תנועה".
 *
 * They live in the dashboard because that is where a campaign is prepared: the
 * link and the report that measures it are one decision, and copying a URL from
 * a chat is how the wrong link ends up in an ad.
 */
const BASE = 'https://joba24.com/welcome';

function LinkRow({ icon, title, subtitle, url, copied, onCopy, tone }) {
  return (
    <div style={{
      border: '1px solid var(--border-1)', borderRadius: 14, padding: 12,
      background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{
          width: 30, height: 30, borderRadius: 10, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'var(--brand-primary-light)', color: tone || 'var(--brand-primary)',
        }}>
          {icon}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 900, color: 'var(--text-1)' }}>{title}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-3)', fontWeight: 600 }}>{subtitle}</div>
        </div>
      </div>

      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        background: 'var(--surface-3)', border: '1px solid var(--border-1)',
        borderRadius: 10, padding: '6px 10px',
      }}>
        <span dir="ltr" style={{
          flex: 1, minWidth: 0, fontSize: 11.5, fontWeight: 600, color: 'var(--text-2)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {url}
        </span>
        <button
          type="button"
          onClick={() => onCopy(url, title)}
          style={{
            display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0,
            background: 'none', border: 'none', cursor: 'pointer', padding: 0,
            fontSize: 11.5, fontWeight: 800, minHeight: 'unset', minWidth: 'unset',
            color: copied ? 'var(--color-success)' : 'var(--brand-primary)',
          }}
        >
          {copied ? <><Check size={13} /> הועתק</> : <><Copy size={13} /> העתק</>}
        </button>
      </div>
    </div>
  );
}

export default function CampaignLinks() {
  const [campaign, setCampaign] = useState('');
  const [copiedTitle, setCopiedTitle] = useState('');

  // A campaign name is the one thing that makes the report useful: without it
  // every paid click reads as the same anonymous source. It is appended as the
  // standard utm_campaign, which is the field the panel groups traffic by.
  const name = campaign.trim();
  const utm = name
    ? `&utm_source=facebook&utm_medium=paid&utm_campaign=${encodeURIComponent(name)}`
    : '';

  const publishUrl = `${BASE}?track=publish${utm}`;
  const workerUrl = `${BASE}?track=worker${utm}`;

  const copy = async (url, title) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedTitle(title);
      setTimeout(() => setCopiedTitle(''), 2000);
    } catch {
      setCopiedTitle('');
    }
  };

  return (
    <div style={{
      background: 'var(--surface-2)', border: '1px solid var(--border-1)',
      borderRadius: 16, padding: 14, display: 'flex', flexDirection: 'column', gap: 10,
    }}>
      <div>
        <div style={{ fontSize: 13.5, fontWeight: 900, color: 'var(--text-1)' }}>
          קישורי קמפיין ישירים לפלואו
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text-3)', fontWeight: 600, marginTop: 2, lineHeight: 1.5 }}>
          כל קישור פותח את תחילת הפלואו של אותו קהל, בלי מסך בחירת המסלול. שם קמפיין כאן מופיע אחר כך בטבלת מקורות התנועה.
        </div>
      </div>

      <input
        value={campaign}
        onChange={e => setCampaign(e.target.value)}
        placeholder="שם הקמפיין (אופציונלי) — למשל: facebook_dec_workers"
        style={{
          height: 36, borderRadius: 10, border: '1px solid var(--border-1)',
          background: 'var(--surface-3)', color: 'var(--text-1)',
          fontSize: 12.5, fontWeight: 600, padding: '0 10px', boxSizing: 'border-box', minHeight: 36,
        }}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 10 }}>
        <LinkRow
          icon={<Megaphone size={15} />}
          title="מפרסמים — פרסום משימה"
          subtitle="מסך הפתיחה של מי שצריך עזרה"
          url={publishUrl}
          copied={copiedTitle === 'מפרסמים — פרסום משימה'}
          onCopy={copy}
        />
        <LinkRow
          icon={<Briefcase size={15} />}
          title="עובדים — קבלת עבודות"
          subtitle="מסך הפתיחה של מי שמחפש עבודה"
          url={workerUrl}
          copied={copiedTitle === 'עובדים — קבלת עבודות'}
          onCopy={copy}
        />
      </div>
    </div>
  );
}