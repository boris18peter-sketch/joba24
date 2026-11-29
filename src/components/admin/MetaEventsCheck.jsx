import { useState } from 'react';
import { sendMetaTestEvent } from '@/lib/metaAppEvents';
import { Loader2, Send, CheckCircle2, AlertCircle, Smartphone, Info } from 'lucide-react';

/**
 * Admin — is the Meta App Events pipeline alive?
 *
 * The registration event can only be judged after the fact (it fires once per
 * new account), so there was no way to answer "does the app actually reach
 * Meta?" without waiting for a real signup. This sends a harmless CUSTOM event
 * from the device it is opened on: a custom event proves the SDK is installed,
 * initialised and talking to Meta, and it never pollutes the standard event the
 * campaign optimises on.
 *
 * In a browser it reports that there is nothing to send — app events only exist
 * inside the iOS/Android app.
 */
export default function MetaEventsCheck() {
  const [state, setState] = useState('idle'); // idle | sending | sent | failed | web
  const [platform, setPlatform] = useState('');

  const run = async () => {
    setState('sending');
    const res = await sendMetaTestEvent();
    setPlatform(res.platform);
    setState(res.sent ? 'sent' : res.platform === 'web' ? 'web' : 'failed');
  };

  return (
    <div
      dir="rtl"
      style={{
        marginTop: 16,
        background: 'var(--surface-2)',
        border: '1px solid var(--border-1)',
        borderRadius: 14,
        padding: '14px 16px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6 }}>
        <Smartphone size={15} color="var(--brand-primary)" />
        <span style={{ fontSize: 13, fontWeight: 900, color: 'var(--text-1)' }}>
          בדיקת חיבור אירועים למטא
        </span>
      </div>

      <div style={{ fontSize: 11.5, color: 'var(--text-2)', lineHeight: 1.6, marginBottom: 10 }}>
        שולח אירוע בדיקה מהמכשיר הזה. אם הוא מופיע ב-Events Manager (תחת האפליקציה) תוך כ-20 דקות,
        הצינור תקין והאירוע של ההרשמה יגיע גם הוא. יש לפתוח את הבדיקה מתוך האפליקציה בנייד —
        בדפדפן אין אירועי אפליקציה.
      </div>

      <button
        type="button"
        onClick={run}
        disabled={state === 'sending'}
        style={{
          height: 38,
          padding: '0 16px',
          borderRadius: 10,
          border: 'none',
          cursor: state === 'sending' ? 'wait' : 'pointer',
          background: 'var(--brand-primary)',
          color: '#ffffff',
          fontSize: 12.5,
          fontWeight: 800,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        {state === 'sending' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
        שלח אירוע בדיקה
      </button>

      {state === 'sent' && (
        <div style={{ ...result, background: 'var(--color-success-bg)', border: '1px solid var(--color-success-border)', color: 'var(--color-success)' }}>
          <CheckCircle2 size={14} />
          נשלח מהמכשיר ({platform}). חפשו <b>JobaTestEvent</b> ב-Events Manager.
        </div>
      )}

      {state === 'web' && (
        <div style={{ ...result, background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning-border)', color: 'var(--color-warning)' }}>
          <Info size={14} />
          אין מה לשלוח מהדפדפן — אירועי אפליקציה נשלחים רק מתוך האפליקציה.
        </div>
      )}

      {state === 'failed' && (
        <div style={{ ...result, background: 'var(--color-danger-bg)', border: '1px solid var(--color-danger-border)', color: 'var(--color-danger)' }}>
          <AlertCircle size={14} />
          השליחה נכשלה ({platform}) — ה-SDK של מטא לא זמין בגרסה הזו של האפליקציה.
        </div>
      )}
    </div>
  );
}

const result = {
  marginTop: 10,
  display: 'flex',
  alignItems: 'flex-start',
  gap: 7,
  padding: '9px 12px',
  borderRadius: 10,
  fontSize: 11.5,
  fontWeight: 700,
  lineHeight: 1.5,
};