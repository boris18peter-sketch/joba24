import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Star, X } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useJobaSettings } from '@/hooks/useJobaSettings';
import { useLanguage } from '@/lib/LanguageContext';
import { setPopupBlock, isPopupBlocked } from '@/lib/popupGate';
import {
  APP_RATING_EVENT, canAskForRating, markAppRated, markRatingAsked, openStoreReview,
} from '@/lib/appRating';

/**
 * AppRatingPrompt — the "rate us in the store" sheet.
 *
 * ── IT ASKS ONCE, AT A HAPPY MOMENT, AND ONLY IF IT HAS NOT BEEN ANSWERED ───
 * The ask is raised by a success flow (publish / apply / completed) through
 * `askForAppRating()`, never on launch. This component owns the rest of the
 * rules: nothing for someone who has already rated, nothing for a month after a
 * "not now", and nothing while another sheet (the worker rating, a celebration)
 * is on screen — it waits for the gate instead of stacking on top.
 *
 * ── FOUR OR FIVE STARS GO TO THE STORE ─────────────────────────────────────
 * Only a happy answer is sent to the store, which is how the leading apps do it
 * and what keeps a bad moment out of the public listing. A lower answer is met
 * with a route to support instead, so the complaint has somewhere to go.
 */
const STARS = [1, 2, 3, 4, 5];

export default function AppRatingPrompt() {
  const { user } = useAuth();
  const { settings } = useJobaSettings();
  const { t, isRTL } = useLanguage();
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(0);
  const openRef = useRef(false);

  useEffect(() => { openRef.current = open; }, [open]);

  useEffect(() => {
    const timers = [];
    const onAsk = () => {
      if (openRef.current) return;
      if (!canAskForRating(user?.id)) return;
      // Give whatever just happened (a celebration, the worker rating) time to
      // finish, and never land on top of another sheet.
      const attempt = (triesLeft) => {
        timers.push(setTimeout(() => {
          if (isPopupBlocked('app-rating')) {
            if (triesLeft > 0) attempt(triesLeft - 1);
            return;
          }
          setPopupBlock('app-rating', true);
          setStars(0);
          setOpen(true);
        }, 1600));
      };
      attempt(2);
    };
    window.addEventListener(APP_RATING_EVENT, onAsk);
    return () => {
      window.removeEventListener(APP_RATING_EVENT, onAsk);
      timers.forEach(clearTimeout);
    };
  }, [user?.id]);

  const close = () => {
    setPopupBlock('app-rating', false);
    markRatingAsked();
    setOpen(false);
    setStars(0);
  };

  const rate = async () => {
    // Marked BEFORE the store opens: the promise has been kept even if the
    // store does not come up, and the ask must never repeat for this person.
    markAppRated(user?.id);
    close();
    await openStoreReview({
      appStoreUrl: settings?.app_store_url,
      playStoreUrl: settings?.google_play_url,
    });
  };

  if (!open) return null;

  const happy = stars >= 4;

  return createPortal(
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 2000000,
        background: 'var(--overlay-bg)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      <div
        dir={isRTL ? 'rtl' : 'ltr'}
        className="j-modal-surface"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 480,
          background: 'var(--sheet-bg)',
          borderRadius: 'var(--brand-modal-radius, 28px) var(--brand-modal-radius, 28px) 0 0',
          border: '1px solid var(--brand-modal-border, var(--border-1))',
          boxShadow: '0 -16px 60px rgba(0,0,0,0.25)',
          padding: '10px 22px max(24px, env(safe-area-inset-bottom))',
          animation: 'sheetSlideUp 0.3s cubic-bezier(0.32,1.2,0.64,1) both',
          textAlign: 'center',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            onClick={close}
            aria-label={t('close', 'סגירה')}
            style={{
              background: 'var(--surface-3)', border: 'none', borderRadius: 999,
              width: 32, height: 32, minHeight: 'unset', minWidth: 'unset',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} color="var(--text-2)" />
          </button>
        </div>

        <div style={{ fontSize: 21, fontWeight: 900, color: 'var(--text-1)', letterSpacing: -0.4, marginTop: 2 }}>
          {t('rate_app_title', 'נהנים מ-Joba24?')}
        </div>
        <div style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.5, marginTop: 6 }}>
          {t('rate_app_sub', 'דירוג קצר עוזר לעוד אנשים למצוא עזרה בקלות. זה לוקח שנייה.')}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, margin: '16px 0 6px' }} dir="ltr">
          {STARS.map((n) => (
            <button
              key={n}
              onClick={() => setStars(n)}
              aria-label={`${n}`}
              style={{
                background: 'none', border: 'none', padding: 2, cursor: 'pointer',
                minHeight: 'unset', minWidth: 'unset', lineHeight: 0,
              }}
            >
              <Star
                size={34}
                strokeWidth={1.6}
                fill={n <= stars ? 'var(--brand-accent)' : 'transparent'}
                color={n <= stars ? 'var(--brand-accent)' : 'var(--border-2)'}
              />
            </button>
          ))}
        </div>

        {stars > 0 && !happy && (
          <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5, marginBottom: 10 }}>
            {t('rate_app_thanks', 'תודה על הכנות.')}{' '}
            <Link to="/support" onClick={close} style={{ color: 'var(--brand-primary)', fontWeight: 800 }}>
              {t('rate_app_feedback', 'ספרו לנו מה לשפר')}
            </Link>
          </div>
        )}

        {happy ? (
          <button
            onClick={rate}
            style={{
              width: '100%', height: 50, marginTop: 8,
              borderRadius: 15, border: 'none', cursor: 'pointer',
              background: 'linear-gradient(135deg, var(--brand-primary), var(--brand-primary-dark))',
              color: '#ffffff', fontSize: 16.5, fontWeight: 900,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              boxShadow: '0 8px 24px rgba(26,111,212,0.28)',
            }}
          >
            {t('rate_app_cta', 'דרגו אותנו בחנות')}
          </button>
        ) : (
          <button
            onClick={close}
            style={{
              width: '100%', height: 50, marginTop: 8,
              borderRadius: 15, border: '1.5px solid var(--border-1)', cursor: 'pointer',
              background: 'var(--surface-2)', color: 'var(--text-1)',
              fontSize: 16, fontWeight: 800,
            }}
          >
            {t('rate_app_later', 'לא עכשיו')}
          </button>
        )}

        {happy && (
          <button
            onClick={close}
            style={{
              width: '100%', marginTop: 8, padding: '10px 0',
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--text-3)', fontSize: 14, fontWeight: 700,
            }}
          >
            {t('rate_app_later', 'לא עכשיו')}
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}