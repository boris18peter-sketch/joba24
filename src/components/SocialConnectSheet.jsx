import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import {
  Loader2, X, ArrowRight, Edit3, Copy, Check, CheckCircle, ExternalLink,
  Instagram, Facebook, Music2, AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { isUserVerified, copyToClipboard } from '@/lib/utils';
import { hasProfileAddress } from '@/lib/socialProfileUrl';
import GoldCheckBadge from '@/components/GoldCheckBadge';
import { useAuth } from '@/lib/AuthContext';
import { useLanguage } from '@/lib/LanguageContext';

export const PLATFORMS = [
  {
    key: 'instagram', label: 'Instagram', icon: Instagram,
    brandColor: 'linear-gradient(135deg, #f09433, #e6683c, #dc2743, #cc2366, #bc1888)',
    brandSolid: '#dc2743',
    url: (u) => `https://instagram.com/${u}`,
    editBioUrl: 'https://www.instagram.com/accounts/edit/',
    bioHintKey: 'sl_bio_hint_ig',
  },
  {
    key: 'facebook', label: 'Facebook', icon: Facebook,
    brandColor: '#1877F2',
    brandSolid: '#1877F2',
    url: (u) => `https://facebook.com/${u}`,
    editBioUrl: 'https://www.facebook.com/profile/',
    // Where the member can reach their OWN profile to copy its link. Facebook
    // is the one network with no username most people know: a profile link is
    // the only address it has, so this is the page the "paste your link" hint
    // sends them to.
    ownProfileUrl: 'https://www.facebook.com/me',
    bioHintKey: 'sl_bio_hint_fb',
  },
  {
    key: 'tiktok', label: 'TikTok', icon: Music2,
    brandColor: 'linear-gradient(135deg, #25F4EE, #000000, #FE2C55)',
    brandSolid: '#000000',
    url: (u) => `https://tiktok.com/@${u}`,
    editBioUrl: 'https://www.tiktok.com/profile/edit',
    bioHintKey: 'sl_bio_hint_tt',
  },
];

function platformLabel(key) {
  const p = PLATFORMS.find(p => p.key === key);
  return p ? p.label : key;
}

// Instagram uses OAuth (via workspace connector) instead of bio-code scraping,
// because Instagram blocks all server-side profile scraping.
const INSTAGRAM_CONNECTOR_ID = '6a461cba44174744ca6f4c1c';

/**
 * SocialConnectSheet — self-contained social bio-code connect/verify flow.
 * Used by both the Profile (SocialLinksSection) and the Home feed banner,
 * so the user can start connecting from anywhere without navigating.
 */
export default function SocialConnectSheet({ user, onClose, initialPlatform = null }) {
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const { t, isRTL } = useLanguage();

  // Opening the sheet FOR a specific network skips the picker: that is how a
  // member repairs a connection whose link could not be resolved, without being
  // asked to choose the network they just tapped.
  // Opening FOR a network skips the picker. Facebook opens on the authorization
  // step, because authorizing is now the whole flow — the name field is only the
  // manual fallback.
  const [step, setStep] = useState(initialPlatform ? 'username' : 'choose');
  const [selected, setSelected] = useState(initialPlatform || null);
  const [usernameInput, setUsernameInput] = useState('');
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verifyAttempt, setVerifyAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  // Facebook answers every automatic read with a sign-in wall, so a failed scan
  // there is final rather than "try again". These track that state and the
  // manual review that replaces it.
  const [failedOnce, setFailedOnce] = useState(false);
  const [reviewSent, setReviewSent] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [oauthError, setOauthError] = useState('');
  const popupRef = useRef(null);
  // The close-poll for the OAuth popup. Held in a ref so the sheet's own close
  // can stop it — see handleOAuth.
  const pollRef = useRef(null);

  const p = PLATFORMS.find(pl => pl.key === selected);
  // A name or an email is not an address on any of these networks, so it can
  // never become a profile link. Said on the spot, while the field is being
  // filled, instead of after a scan that was always going to fail.
  const inputUnresolvable = !!selected && !!usernameInput.trim() && !hasProfileAddress(selected, usernameInput);
  const existingUsername = selected ? user?.[`${selected}_username`] : null;
  const existingCode = selected ? user?.[`${selected}_verify_code`] : null;

  const refresh = async () => {
    await refreshUser();
    queryClient.invalidateQueries({ queryKey: ['me'] });
  };

  const handleConnect = async (platform, username) => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke('verifyInstagram', {
        action: 'connect_code', platform, username,
      });
      if (res.data?.error) { toast.error(res.data.error); return null; }
      await refresh();
      return res.data;
    } catch (e) {
      toast.error(t('sl_error_connect'));
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (platform) => {
    setLoading(true);
    let success = false;

    const attempt = async (attemptNum) => {
      setVerifyAttempt(attemptNum);
      try {
        // 20s — above the server's own 14s scan ceiling, so the answer is
        // always the server's verdict rather than a client timeout racing it.
        const res = await Promise.race([
          base44.functions.invoke('verifyInstagram', { action: 'verify_code', platform }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 20000)),
        ]);
        if (res.data?.error) {
          toast.error(res.data.error);
          return false;
        } else if (res.data?.verified) {
          toast.success(t('sl_verified_success', { platform: platformLabel(platform) }));
          await refresh();
          return true;
        }
        return false; // not found — will retry
      } catch (e) {
        if (e?.message === 'timeout') {
          return false; // timeout — will retry
        }
        toast.error(t('sl_error_verify'));
        return false;
      }
    };

    // Attempt 1
    success = await attempt(1);

    // Auto-retry once if not found — after a short pause, because the bio needs
    // a moment to propagate and a second identical request a millisecond later
    // would only ask the same stale page again.
    if (!success) {
      await new Promise((r) => setTimeout(r, 2500));
      success = await attempt(2);
    }

    if (!success) {
      toast.error(t('sl_code_not_found'), { duration: 6000 });
    }

    setVerifyAttempt(0);
    setLoading(false);
    return success;
  };

  const handleSelectPlatform = (key) => {
    setSelected(key);
    setOauthError('');
    setFailedOnce(false);
    setReviewSent(false);
    const u = user?.[`${key}_username`];
    const c = user?.[`${key}_verify_code`];
    const isVerified = user?.[`${key}_verified`];

    // ── FACEBOOK: ONE PATH, THE SAME FOR EVERYONE ────────────────────────────
    // Pasting the profile address IS the connection. No OAuth round trip, no
    // code in a bio, no scan that can fail and no approval in between: the
    // member copies the link from their own profile and confirms it here.
    if (key === 'facebook') {
      setUsernameInput(u || '');
      setVerified(Boolean(isVerified && u));
      setStep(isVerified && u ? 'code' : 'username');
      return;
    }

    // Instagram connects by AUTHORIZING: the network itself returns the real
    // profile, so there is no name to guess and nothing for an admin to approve.
    if (key === 'instagram') {
      if (isVerified && u) {
        setUsernameInput(u);
        setVerified(true);
        setStep('code');
      } else if (isVerified) {
        setVerified(true);
        setStep('code');
      } else {
        setStep('oauth');
        completeOAuth({ silent: true });
      }
      return;
    }

    if (u && c && !isVerified) {
      setUsernameInput(u);
      setCode(c);
      setStep('code');
    } else if (u && isVerified) {
      setUsernameInput(u);
      setVerified(true);
      setStep('code');
    } else {
      setStep('username');
    }
  };

  // ── Finish (or quietly look for) an OAuth connection ──────────────────────
  // One call, two uses: `silent` is the probe that runs when the visitor lands
  // back in the sheet — a connection made in another tab, or in the system
  // browser, is picked up here instead of being asked for again.
  const completeOAuth = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    // Declared OUTSIDE the try: the catch below needs it to say which network
    // failed, and a const inside the try is not in scope there.
    const isFacebook = selected === 'facebook';
    try {
      const res = isFacebook
        ? await base44.functions.invoke('facebookLogin', { action: 'probe' })
        : await base44.functions.invoke('verifyInstagram', { action: 'oauth_verify', platform: 'instagram' });
      if (res.data?.verified) {
        toast.success(t('sl_verified_success', { platform: isFacebook ? 'Facebook' : 'Instagram' }));
        await refresh();
        setUsernameInput(res.data.username || '');
        setVerified(true);
        // The badge is earned by the authorization itself, so this ends HERE.
        // The profile address is optional and lives behind one small action on
        // the success screen — never a mandatory field in the middle of the flow.
        setStep('code');
        return true;
      }
      if (!silent) {
        setOauthError(
          res.data?.error
          || (isFacebook ? 'החיבור עם Facebook לא הושלם. נסה שוב.' : 'החיבור עם Instagram לא הושלם. נסה שוב.'),
        );
      }
    } catch (e) {
      if (!silent) {
        setOauthError(isFacebook
          ? 'החיבור עם Facebook נכשל. נסה שוב.'
          : 'החיבור עם Instagram נכשל. ודא שיש לך חשבון עסקי או יוצר (Creator) ב-Instagram.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
    return false;
  };

  // ── Instagram OAuth — ONE flow, the mechanism each surface really has ──────
  // This used to be window.open() + a popup.closed poll only. That works on a
  // desktop browser and nowhere else: inside the native app there is no popup to
  // close, so the poll never fired and the sheet waited for ever with no error —
  // which is what "connecting a social network just doesn't work" looked like for
  // the majority of our users, who are on a phone. Now:
  //   • native → the system browser, and its own finish event;
  //   • web    → the popup, which is still the nicest path when it is allowed;
  //   • blocked popup → a plain redirect, picked up by the probe on return.
  const handleOAuth = async () => {
    setOauthError('');
    setLoading(true);
    try {
      // `mode` tells the server which surface the browser came from: the in-app
      // browser needs a page that waits to be closed, a web popup can close
      // itself. Without it the confirmation page would load the whole app inside
      // the native browser overlay.
      const url = selected === 'facebook'
        ? (await base44.functions.invoke('facebookLogin', {
            action: 'start',
            mode: Capacitor.isNativePlatform() ? 'app' : 'popup',
          })).data?.url
        : await base44.connectors.connectAppUser(INSTAGRAM_CONNECTOR_ID);
      if (!url) {
        setOauthError('לא הצלחנו לפתוח את החיבור. נסה שוב.');
        setLoading(false);
        return;
      }

      if (Capacitor.isNativePlatform()) {
        const handle = await Browser.addListener('browserFinished', async () => {
          handle.remove();
          await completeOAuth();
        });
        await Browser.open({ url });
        return;
      }

      const popup = window.open(url, '_blank', 'width=500,height=700');

      // A blocked popup is normal on mobile browsers. Leaving the page is what
      // every other OAuth flow does, and the probe finishes it on the way back.
      if (!popup) {
        window.location.href = url;
        return;
      }
      popupRef.current = popup;

      const pollClose = setInterval(async () => {
        if (popup.closed) {
          clearInterval(pollClose);
          pollRef.current = null;
          popupRef.current = null;
          await completeOAuth();
        }
      }, 600);
      pollRef.current = pollClose;
    } catch (e) {
      setOauthError('שגיאה בפתיחת החיבור. נסה שוב.');
      setLoading(false);
    }
  };

  // Never leave the close-poll running: it outlives the sheet otherwise, and
  // would verify against a popup the visitor has already walked away from.
  useEffect(() => () => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }, []);

  // ── Save the profile link on an account that is ALREADY verified ──────────
  // Facebook Login proves the member owns a Facebook account but never returns
  // the profile address (the id it returns is app-scoped and opens nothing), so
  // the link is the one thing only the member can supply. No second code round:
  // the badge is already theirs.
  const handleSaveLink = async () => {
    if (!usernameInput.trim() || inputUnresolvable) return;
    setLoading(true);
    try {
      const res = await base44.functions.invoke('verifyInstagram', {
        action: 'save_link', platform: selected, username: usernameInput,
      });
      if (res.data?.error) { toast.error(res.data.error); return; }
      await refresh();
      // Facebook has no separate step: a confirmed link IS the connection, so
      // the badge is granted right here.
      setVerified(true);
      setStep('code');
      toast.success(selected === 'facebook' ? 'הפרופיל אומת' : 'הקישור נשמר');
    } catch (e) {
      toast.error('שמירת הקישור נכשלה. נסה שוב.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateCode = async () => {
    if (!usernameInput.trim() || inputUnresolvable) return;
    const res = await handleConnect(selected, usernameInput);
    if (res?.code) {
      setCode(res.code);
      setVerified(false);
      setStep('code');
    }
  };

  const handleVerifyClick = async () => {
    const ok = await handleVerify(selected);
    if (ok) setVerified(true);
    else setFailedOnce(true);
  };

  // ── Manual review — the way out of an unreadable Facebook profile ─────────
  // The request lands in the support inbox with the profile link and the code,
  // and the badge is granted from the dashboard. The user is told plainly that
  // it awaits approval, instead of being asked to retry a scan that cannot work.
  const handleRequestReview = async () => {
    setReviewLoading(true);
    try {
      const res = await base44.functions.invoke('verifyInstagram', { action: 'request_review', platform: selected });
      if (res.data?.error) { toast.error(res.data.error); return; }
      setReviewSent(true);
    } catch (e) {
      toast.error('שליחת הבקשה נכשלה. נסה שוב.');
    } finally {
      setReviewLoading(false);
    }
  };

  const handleClose = () => {
    // Stop watching BEFORE closing the popup, so the poll cannot fire a
    // verification for a connection the visitor just cancelled.
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    if (popupRef.current && !popupRef.current.closed) {
      popupRef.current.close();
    }
    setStep('choose');
    setSelected(null);
    setUsernameInput('');
    setCode('');
    setVerified(false);
    setOauthError('');
    onClose();
  };

  const backIconStyle = isRTL ? { transform: 'scaleX(-1)' } : {};

  return createPortal(
    <div onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 999999, background: 'rgba(5,15,40,0.72)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', backdropFilter: 'blur(8px)' }}>
      <div dir={isRTL ? 'rtl' : 'ltr'} style={{
        background: 'var(--sheet-bg)', borderRadius: '24px 24px 0 0',
        width: '100%', maxWidth: 480, boxShadow: '0 -16px 60px rgba(0,0,0,0.25)',
        paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
        maxHeight: '90dvh', overflowY: 'auto',
      }}>
        <div style={{ width: 40, height: 4, borderRadius: 99, background: 'var(--border-1)', margin: '14px auto 0' }} />
        {/* ── ONE SYMMETRIC TOP EDGE ─────────────────────────────────────────
            Back used to live INSIDE each step, as a text button under the header
            card, while close sat alone in the corner: two different controls, in
            two different places, at two different sizes. They now share one row
            — same 32px square, same inset, opposite corners.

            The word "חזרה" is gone on purpose: next to a 32px square it added
            width the row could not spare, and the arrow alone is the control
            every phone user already knows. The label survives as the button's
            accessible name, so a screen reader still says it. */}
        <div dir="ltr" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px 0' }}>
          {step !== 'choose' ? (
            <button
              onClick={() => { setStep('choose'); setOauthError(''); }}
              aria-label={t('sl_back')}
              style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--surface-3)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
            >
              <ArrowRight size={16} color="var(--text-2)" style={backIconStyle} />
            </button>
          ) : <span style={{ width: 32, height: 32 }} />}
          <button onClick={handleClose} style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--surface-3)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
            <X size={16} color="var(--text-3)" />
          </button>
        </div>

        <div style={{ padding: '8px 20px 20px' }}>
          {/* Header */}
          <div style={{
            position: 'relative', overflow: 'hidden',
            margin: '0 0 18px', padding: '20px 16px 18px', borderRadius: 20,
            background: 'linear-gradient(165deg, rgba(251,191,36,0.20) 0%, rgba(251,191,36,0.06) 55%, transparent 100%)',
            border: '1px solid var(--color-warning-border)',
            textAlign: 'center',
          }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 11 }}>
              <GoldCheckBadge size={62} />
            </div>
            <h3 style={{
              fontSize: 19, fontWeight: 900, color: 'var(--text-1)',
              margin: 0, lineHeight: 1.25, letterSpacing: -0.3,
            }}>
              {t('sl_connect_title')}
            </h3>
            <p style={{
              fontSize: 13, color: 'var(--text-2)', margin: '7px auto 0',
              lineHeight: 1.55, fontWeight: 600, maxWidth: 300,
            }}>
              {t('sl_connect_subtitle')}
            </p>
            {/* The networks themselves — the only decoration on the header, and
                it answers "which ones?" before the button does. */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 14 }}>
              {PLATFORMS.map(pl => (
                <span key={pl.key} style={{
                  width: 26, height: 26, borderRadius: 8, background: pl.brandColor,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 2px 6px rgba(15,40,107,0.16)',
                }}>
                  <pl.icon size={14} color="white" />
                </span>
              ))}
            </div>
          </div>

          {/* ── Step 1: Choose platform ── */}
          {step === 'choose' && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', marginBottom: 8 }}>{t('sl_choose_network')}</div>
              {PLATFORMS.map(pl => {
                const isConnected = user?.[`${pl.key}_username`];
                return (
                  <button key={pl.key} onClick={() => handleSelectPlatform(pl.key)}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px', background: 'var(--surface-3)', borderRadius: 12, border: '1px solid var(--border-1)', cursor: 'pointer', marginBottom: 6 }}>
                    <span style={{ width: 34, height: 34, borderRadius: 9, background: pl.brandColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <pl.icon size={18} color="white" />
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>{pl.label}</span>
                    {isConnected ? (
                      <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 600, color: '#d97706' }}>
                        {user?.[`${pl.key}_verified`] ? t('sl_verified_check') : t('sl_pending_verify')}
                      </span>
                    ) : (
                      <ArrowRight size={16} color="var(--text-3)" style={{ marginLeft: 'auto', ...backIconStyle }} />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* ── Step 2: Enter username ── */}
          {step === 'username' && p && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <span style={{ width: 40, height: 40, borderRadius: 10, background: p.brandColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <p.icon size={20} color="white" />
                </span>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-1)' }}>{p.label}</div>
                </div>
              </div>

              <div style={{ marginBottom: 8 }}>
                {verified && (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, background: 'var(--color-success-bg)', border: '1px solid var(--color-success-border)', borderRadius: 10, padding: '10px 12px', marginBottom: 12 }}>
                    <CheckCircle size={15} color="var(--color-success)" style={{ flexShrink: 0, marginTop: 1 }} />
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-success)', lineHeight: 1.5 }}>
                      החשבון אומת. נותר להוסיף את הקישור לפרופיל שלך.
                    </span>
                  </div>
                )}
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>
                  {p.key === 'facebook' ? 'הקישור לפרופיל שלך ב-Facebook' : t('sl_your_username', { platform: p.label })}
                </div>
                <input
                  type="text"
                  value={usernameInput}
                  onChange={e => setUsernameInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') (p.key === 'facebook' || verified ? handleSaveLink() : handleGenerateCode()); }}
                  placeholder={p.key === 'facebook' ? 'https://www.facebook.com/...' : t('sl_username_placeholder')}
                  dir="ltr"
                  autoFocus
                  style={{ width: '100%', height: 48, borderRadius: 12, border: '1.5px solid var(--border-1)', background: 'var(--surface-2)', color: 'var(--text-1)', padding: '0 14px', fontSize: 15, outline: 'none', boxSizing: 'border-box' }}
                />
                {p.key === 'facebook' ? (
                  <div style={{ marginTop: 10, background: 'var(--surface-3)', border: '1px solid var(--border-1)', borderRadius: 12, padding: '12px 14px' }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-1)', marginBottom: 8 }}>
                      איך מעתיקים את הקישור
                    </div>
                    {[
                      'פתח את הפרופיל שלך בפייסבוק',
                      'לחץ על ⋯ (או "עוד") ובחר "העתק קישור לפרופיל"',
                      'חזור לכאן, הדבק את הקישור ולחץ "אשר קישור"',
                    ].map((line, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: i < 2 ? 6 : 0 }}>
                        <span style={{ width: 18, height: 18, borderRadius: '50%', background: 'var(--brand-primary)', color: 'white', fontSize: 10.5, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>{i + 1}</span>
                        <span style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.5 }}>{line}</span>
                      </div>
                    ))}
                    <a href={p.ownProfileUrl} target="_blank" rel="noreferrer"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 10, fontSize: 12, fontWeight: 800, color: 'var(--brand-primary)', textDecoration: 'none' }}>
                      פתח את הפרופיל שלי <ExternalLink size={12} />
                    </a>
                  </div>
                ) : (
                  <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 4 }}>
                    {t('sl_username_hint')}
                  </div>
                )}

                {/* ── A NAME CANNOT BECOME A LINK ──────────────────────────
                    Said HERE, the moment the value cannot be a profile
                    address, and not after the scan that would always fail.
                    This is the whole fix for "I connected Facebook but the
                    link opens nothing": the field used to accept a display
                    name silently, store it, and every later tap went to
                    Facebook's search for that name instead of the person. */}
                {inputUnresolvable && (
                  <div style={{ marginTop: 8, padding: '10px 12px', background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning-border)', borderRadius: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#92400e', lineHeight: 1.5 }}>
                      זה נראה כמו שם ולא כמו קישור לפרופיל. {p.label} לא מאפשרת כתובת פרופיל לפי שם — בלי הקישור אי אפשר לפתוח את הפרופיל שלך.
                    </div>
                    <div style={{ fontSize: 11.5, color: '#b45309', marginTop: 4, lineHeight: 1.5 }}>
                      פתח את הפרופיל שלך, לחץ על ⋯ ← "העתק קישור", והדבק אותו כאן.
                    </div>
                    <a href={p.ownProfileUrl || p.editBioUrl} target="_blank" rel="noreferrer"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 8, fontSize: 12, fontWeight: 800, color: 'var(--brand-primary)', textDecoration: 'none' }}>
                      פתח את הפרופיל שלי <ExternalLink size={12} />
                    </a>
                  </div>
                )}
              </div>

              <button onClick={p.key === 'facebook' || verified ? handleSaveLink : handleGenerateCode} disabled={!usernameInput.trim() || inputUnresolvable || loading}
                style={{ width: '100%', height: 48, borderRadius: 12, background: (usernameInput.trim() && !inputUnresolvable) ? p.brandSolid : 'var(--surface-3)', color: 'white', border: 'none', fontWeight: 700, fontSize: 14, cursor: (usernameInput.trim() && !inputUnresolvable) ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                {loading ? <Loader2 size={18} className="animate-spin" /> : <ArrowRight size={18} style={backIconStyle} />}
                {p.key === 'facebook' ? 'אשר קישור' : verified ? 'שמור קישור' : t('sl_continue')}
              </button>
            </div>
          )}

          {/* ── Step 2b: OAuth (Instagram / Facebook) ── */}
          {step === 'oauth' && p && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <span style={{ width: 40, height: 40, borderRadius: 10, background: p.brandColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <p.icon size={20} color="white" />
                </span>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-1)' }}>{p.label}</div>
                </div>
              </div>

              <div style={{ background: 'var(--surface-3)', borderRadius: 14, padding: '16px', marginBottom: 16, textAlign: 'center' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)', marginBottom: 6 }}>
                  התחבר עם {p.label}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5 }}>
                  לחץ על הכפתור ואשר את החיבור עם {p.label}.
                  האימות מיידי — אין צורך בהעתקת קוד לביו.
                </div>
                {selected === 'instagram' ? (
                  <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 8, lineHeight: 1.4 }}>
                    נדרש חשבון עסקי או יוצר (Creator) ב-Instagram.
                  </div>
                ) : (
                  // Facebook has no username field, so the manual path stays
                  // available for anyone who would rather paste a link than
                  // authorize — the code in the bio and the link both still work.
                  <button
                    onClick={() => { setStep('username'); setOauthError(''); }}
                    style={{ marginTop: 10, background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: 'var(--brand-primary)', minHeight: 'unset' }}
                  >
                    או חבר ידנית עם קישור וקוד
                  </button>
                )}
              </div>

              {oauthError && (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '12px 14px', background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.2)', borderRadius: 12, marginBottom: 14 }}>
                  <AlertCircle size={16} color="#dc2626" style={{ flexShrink: 0, marginTop: 1 }} />
                  <span style={{ fontSize: 13, color: '#dc2626', lineHeight: 1.5, fontWeight: 600 }}>{oauthError}</span>
                </div>
              )}

              <button
                onClick={handleOAuth}
                disabled={loading}
                style={{
                  width: '100%', height: 50, borderRadius: 12,
                  background: loading ? '#93c5fd' : p.brandSolid,
                  color: 'white', border: 'none', fontWeight: 800, fontSize: 15,
                  cursor: loading ? 'wait' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  boxShadow: `0 3px 12px ${p.brandSolid}40`,
                }}
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <p.icon size={18} />}
                {loading ? 'מתחבר...' : `התחבר עם ${p.label}`}
              </button>

              {!loading && !oauthError && (
                <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-3)', textAlign: 'center', lineHeight: 1.5 }}>
                  חלון חיבור ייפתח. אשר את ההרשאות והאימות יושלם אוטומטית.
                </div>
              )}
            </div>
          )}

          {/* ── Step 3: Code instructions ── */}
          {step === 'code' && p && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <span style={{ width: 40, height: 40, borderRadius: 10, background: p.brandColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <p.icon size={20} color="white" />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-1)' }}>{p.label}</div>
                  {(existingUsername || usernameInput) && (
                    <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
                      {/^https?:\/\//i.test(existingUsername || usernameInput) ? 'מחובר' : `@${existingUsername || usernameInput}`}
                    </div>
                  )}
                </div>
                <button onClick={() => { setStep(verified ? 'username' : (selected === 'instagram' ? 'oauth' : 'username')); setVerified(false); setOauthError(''); }}
                  style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4, background: 'var(--surface-3)', border: '1px solid var(--border-1)', borderRadius: 10, padding: '7px 12px', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', cursor: 'pointer' }}>
                  <Edit3 size={13} /> {t('sl_edit')}
                </button>
              </div>

              {/* Verified state */}
              {verified ? (
                <div style={{ textAlign: 'center', padding: '32px 16px' }}>
                  <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'linear-gradient(135deg, #fbbf24, #d97706)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', boxShadow: '0 8px 24px rgba(217,119,6,0.35)' }}>
                    <CheckCircle size={36} color="white" />
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--text-1)', marginBottom: 6 }}>{t('sl_verified_title')}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6 }}>
                    {t('sl_verified_body')}{!isUserVerified(user) ? t('sl_verified_after_kyc') : ''}.
                  </div>
                  {/* ── THE LINK IS OPTIONAL, AND IT SAYS SO ──────────────────
                      The badge was earned the moment they authorized. Asking
                      for an address inside the flow turned one click into two
                      steps; it now lives here, offered once, skippable. */}
                  {!existingUsername && (
                    <button onClick={() => setStep('username')}
                      style={{ marginTop: 16, width: '100%', height: 44, borderRadius: 12, background: 'transparent', border: '1px solid var(--border-1)', color: 'var(--text-2)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                      הוספת קישור לפרופיל (לא חובה)
                    </button>
                  )}
                  <button onClick={handleClose} style={{ marginTop: existingUsername ? 20 : 8, width: '100%', height: 48, borderRadius: 12, background: 'linear-gradient(135deg, #fbbf24, #d97706)', color: 'white', border: 'none', fontWeight: 700, fontSize: 14, cursor: 'pointer', boxShadow: '0 4px 16px rgba(217,119,6,0.3)' }}>
                    {t('sl_done')}
                  </button>
                </div>
              ) : (
                <>
                  {/* The code — big and copyable */}
                  <div style={{ background: 'linear-gradient(135deg, #eff6ff, #dbeafe)', borderRadius: 14, border: '1.5px solid #bfdbfe', padding: '16px', textAlign: 'center', marginBottom: 16 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#1e40af', marginBottom: 6 }}>{t('sl_your_code')}</div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                      <code style={{ fontSize: 28, fontWeight: 900, color: 'var(--brand-primary)', letterSpacing: 4 }}>{code || existingCode}</code>
                      <button onClick={async (e) => { e.stopPropagation(); const ok = await copyToClipboard(code || existingCode); if (ok) { setCopied(true); setTimeout(() => setCopied(false), 2000); } }}
                        style={{ width: 40, height: 40, borderRadius: 10, background: 'white', border: `1.5px solid ${copied ? '#16a34a' : '#bfdbfe'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'border-color 0.15s' }}>
                        {copied ? <Check size={16} color="#16a34a" /> : <Copy size={16} color="var(--brand-primary)" />}
                      </button>
                    </div>
                    {copied && (
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#16a34a', marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                        <Check size={14} /> קוד הועתק!
                      </div>
                    )}
                  </div>

                  {/* Step-by-step instructions */}
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 8 }}>{t('sl_what_to_do')}</div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--surface-3)', borderRadius: 10, padding: '10px 12px' }}>
                      <span style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--brand-primary)', color: 'white', fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>1</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{t('sl_copy_code')}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--surface-3)', borderRadius: 10, padding: '10px 12px' }}>
                      <span style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--brand-primary)', color: 'white', fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>2</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{t('sl_open_platform', { platform: p.label })}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>{t(p.bioHintKey)}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--surface-3)', borderRadius: 10, padding: '10px 12px' }}>
                      <span style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--brand-primary)', color: 'white', fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>3</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{t('sl_paste_bio')}</div>
                        <a href={p.editBioUrl} target="_blank" rel="noreferrer"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 6, fontSize: 12, fontWeight: 700, color: 'var(--brand-primary)', textDecoration: 'none' }}>
                          {t('sl_edit_profile')} <ExternalLink size={12} />
                        </a>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--surface-3)', borderRadius: 10, padding: '10px 12px' }}>
                      <span style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--brand-primary)', color: 'white', fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>4</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{t('sl_back_and_verify')}</div>
                      </div>
                    </div>
                  </div>

                  {/* Verify button */}
                  <button onClick={handleVerifyClick} disabled={loading}
                    style={{ marginTop: 16, width: '100%', height: 50, borderRadius: 12, background: loading ? '#93c5fd' : 'linear-gradient(135deg, #16a34a, #059669)', color: 'white', border: 'none', fontWeight: 800, fontSize: 15, cursor: loading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxShadow: '0 3px 12px rgba(16,185,129,0.3)' }}>
                    {loading ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle size={18} />}
                    {loading ? (verifyAttempt > 1 ? t('sl_retrying', { n: verifyAttempt }) : t('sl_scanning')) : t('sl_i_verified')}
                  </button>

                  {loading && (
                    <div style={{ marginTop: 10, padding: '10px 14px', background: '#eff6ff', borderRadius: 10, border: '1px solid #bfdbfe', textAlign: 'center' }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#1e40af' }}>{t('sl_scanning_profile')}</div>
                      <div style={{ fontSize: 11, color: '#3b82f6', marginTop: 2 }}>{verifyAttempt > 1 ? t('sl_attempt_n', { n: verifyAttempt }) : t('sl_takes_seconds')}</div>
                    </div>
                  )}

                  {!loading && (
                    <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-3)', textAlign: 'center', lineHeight: 1.5 }}>
                      {t('sl_ensure_public')}
                    </div>
                  )}

                  {/* Facebook cannot be read by any server, so a failed scan is
                      replaced by a request the team can actually act on. */}
                  {selected === 'facebook' && !loading && failedOnce && (
                    reviewSent ? (
                      <div style={{ marginTop: 12, display: 'flex', alignItems: 'flex-start', gap: 8, padding: '12px 14px', background: 'var(--color-success-bg)', border: '1px solid var(--color-success-border)', borderRadius: 12 }}>
                        <CheckCircle size={16} color="var(--color-success)" style={{ flexShrink: 0, marginTop: 1 }} />
                        <span style={{ fontSize: 12.5, color: 'var(--color-success)', lineHeight: 1.5, fontWeight: 700 }}>
                          הבקשה נשלחה לבדיקה. הווי הזהוב יופיע לאחר אישור הצוות.
                        </span>
                      </div>
                    ) : (
                      <div style={{ marginTop: 12, padding: '12px 14px', background: 'var(--surface-3)', border: '1px solid var(--border-1)', borderRadius: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                          <AlertCircle size={15} color="var(--text-2)" style={{ flexShrink: 0, marginTop: 1 }} />
                          <span style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.5 }}>
                            פייסבוק חוסמת קריאה אוטומטית של פרופילים. אפשר לשלוח את הבקשה לבדיקה ידנית של הצוות.
                          </span>
                        </div>
                        <button
                          onClick={handleRequestReview}
                          disabled={reviewLoading}
                          style={{ marginTop: 10, width: '100%', height: 42, borderRadius: 11, background: 'var(--surface-2)', border: '1px solid var(--border-2)', color: 'var(--text-1)', fontSize: 13, fontWeight: 800, cursor: reviewLoading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}
                        >
                          {reviewLoading ? <Loader2 size={15} className="animate-spin" /> : <AlertCircle size={15} />}
                          שליחת בקשה לבדיקה ידנית
                        </button>
                      </div>
                    )
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}