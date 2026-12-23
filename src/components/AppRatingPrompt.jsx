import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Star, X } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useJobaSettings } from '@/hooks/useJobaSettings';
import { useLanguage } from '@/lib/LanguageContext';
import { setPopupBlock, isPopupBlocked } from '@/lib/popupGate';
import {
  APP_RATING_EVENT, canAskForRating, confirmAppRated, markRatingAsked, openStoreReview,
} from '@/lib/appRating';

/**
 * AppRatingPrompt — the "rate us in the store" sheet.
 *
 * ── IT WAITS FOR THE SCREEN TO BE EMPTY ────────────────────────────────────
 * The ask follows a completed task, and completion is a SEQUENCE: the card
 * turns ✓, the worker-rating sheet opens, the thank-you note follows, and a
 * loyalty bonus can still arrive seconds later. Opening on top of any of them
 * was the reported problem — the sheet appeared over a celebration, dimmed it
 * and cut its animation short.
 *
 * So this component never opens on the event itself. It polls until the screen
 * is genuinely free: nothing holding the popup gate, no other sheet or dialog
 * in the DOM, the app in the foreground, and at least a few seconds gone by so
 * the animations have landed. If the screen stays busy it keeps waiting, and
 * gives up quietly rather than interrupting — the ask returns on the next
 * successful task.
 *
 * ── A "NOT NOW" IS NOT A "NEVER" ───────────────────────────────────────────
 * Dismissing it only stops the ask for the flow it appeared in: the next
 * successful task asks again (see appRating.js). Anyone who rated is never
 * asked again, and the permanent entry in the support chat is the way back for
 * someone who dismissed it.
 *
 * ── TAPPING "RATE" IS NOT A RATING ─────────────────────────────────────────
 * The stores never report whether a rating was actually left, so the sheet asks
 * on the way back ("did you rate?") and only a "yes" marks the account as
 * rated. Someone who opened the store and changed their mind keeps seeing the
 * offer — here and in the support chat — instead of being written off as rated.
 */
const STARS = [1, 2, 3, 4, 5];

// Long enough for the thank-you note and its exit animation to finish.
const MIN_DELAY_MS = 4000;
const POLL_MS = 900;
const MAX_WAIT_MS = 90000;

/** Anything full-screen still on the page? */
const OVERLAY_SELECTOR =
  '.mobile-sheet-overlay, .mobile-modal-center, [role="dialog"], [data-popup-overlay]';

function screenIsBusy() {
  if (isPopupBlocked('app-rating')) return true;
  if (typeof document === 'undefined') return false;
  if (document.visibilityState === 'hidden') return true;
  return !!document.querySelector(OVERLAY_SELECTOR);
}

export default function AppRatingPrompt() {
  const { user } = useAuth();
  const { settings } = useJobaSettings();
  const { t, isRTL } = useLanguage();
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(0);
  // 'ask' → the stars. 'confirm' → "did you rate?", after the store was opened.
  const [step, setStep] = useState('ask');
  const openRef = useRef(false);
  const userRef = useRef(user);

  useEffect(() => { openRef.current = open; }, [open]);
  useEffect(() => { userRef.current = user; }, [user]);

  useEffect(() => {
    const timers = [];

    const show = () => {
      if (openRef.current) return;
      if (!canAskForRating(userRef.current?.id)) return;
      setPopupBlock('app-rating', true);
      setStars(0);
      setStep('ask');
      setOpen(true);
    };

    const onAsk = () => {
      if (openRef.current) return;
      if (!canAskForRating(userRef.current?.id)) return;
      const started = Date.now();
      // Wait for the sequence, then keep checking until the screen is clear.
      const tick = () => {
        if (openRef.current) return;
        if (!canAskForRating(userRef.current?.id)) return;
        if (!screenIsBusy()) {
          show();
          return;
        }
        if (Date.now() - started < MAX_WAIT_MS) timers.push(setTimeout(tick, POLL_MS));
      };
      timers.push(setTimeout(tick, MIN_DELAY_MS));
    };

    window.addEventListener(APP_RATING_EVENT, onAsk);
    return () => {
      window.removeEventListener(APP_RATING_EVENT, onAsk);
      timers.forEach(clearTimeout);
    };
  }, []);

  const close = () => {
    setPopupBlock('app-rating', false);
    // This session only: the next successful task may ask again.
    markRatingAsked();
    setOpen(false);
    setStars(0);
    setStep('ask');
  };

  // Opening the store never marks the account as rated — the confirm step does.
  const openStore = async () => {
    setStep('confirm');
    await openStoreReview({
      appStoreUrl: settings?.app_store_url,
      playStoreUrl: settings?.google_play_url,
    });
  };

  const confirmed = () => {
    confirmAppRated(user?.id);
    close();
  };

  if (!open) return null;

  const happy = stars >= 4;
  const asking = step === 'ask';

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
          {asking
            ? t('rate_app_title', 'נהנים מ-Joba24?')
            : t('rate_app_confirm_title', 'דירגת אותנו?')}
        </div>
        <div style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.5, marginTop: 6 }}>
          {asking
            ? t('rate_app_sub', 'דירוג קצר עוזר לעוד אנשים למצוא עזרה בקלות. זה לוקח שנייה.')
            : t('rate_app_confirm_sub', 'אם דירגת — תודה, זה עוזר לנו מאוד. אם עוד לא, אפשר לחזור לחנות בכל רגע.')}
        </div>

        {asking ? (
          <>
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
                onClick={openStore}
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
          </>
        ) : (
          <>
            <button
              onClick={confirmed}
              style={{
                width: '100%', height: 50, marginTop: 16,
                borderRadius: 15, border: 'none', cursor: 'pointer',
                background: 'linear-gradient(135deg, var(--brand-primary), var(--brand-primary-dark))',
                color: '#ffffff', fontSize: 16.5, fontWeight: 900,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                boxShadow: '0 8px 24px rgba(26,111,212,0.28)',
              }}
            >
              {t('rate_app_confirm_yes', 'כן, דירגתי')}
            </button>
            <button
              onClick={close}
              style={{
                width: '100%', marginTop: 8, padding: '10px 0',
                background: 'none', border: 'none', cursor: 'pointer',
                color: 'var(--text-3)', fontSize: 14, fontWeight: 700,
              }}
            >
              {t('rate_app_confirm_no', 'עוד לא')}
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}