import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  Loader2, X, ShieldCheck, Link2, Unlink, AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import GoldBadge from '@/components/GoldBadge';
import HomeCtaBanner from '@/components/HomeCtaBanner';
import SocialConnectSheet, { PLATFORMS } from '@/components/SocialConnectSheet';
import { isUserVerified } from '@/lib/utils';
import { displaySocialHandle, hasProfileAddress } from '@/lib/socialProfileUrl';
import { useAuth } from '@/lib/AuthContext';
import { useLanguage } from '@/lib/LanguageContext';

function platformLabel(key) {
  const p = PLATFORMS.find(p => p.key === key);
  return p ? p.label : key;
}

export default function SocialLinksSection({ user }) {
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const { t, isRTL } = useLanguage();
  const [showConnect, setShowConnect] = useState(false);
  const [showManage, setShowManage] = useState(false);
  // Which network the member is repairing (a connection whose stored value is
  // a name, not a profile link). Opens the connect sheet straight on it.
  const [fixPlatform, setFixPlatform] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(null);

  const refresh = async () => {
    await refreshUser();
    queryClient.invalidateQueries({ queryKey: ['me'] });
  };

  // ── EVERY CONNECTED NETWORK, NOT ONLY THE VERIFIED ONE ────────────────────
  // This list used to hold verified platforms only, so a member who connected
  // three networks saw exactly one of them on their own profile: the other two
  // were connected, stored, and simply not rendered. The profile shows what is
  // connected; the badge says which of them has been verified.
  const connectedPlatforms = PLATFORMS.filter(p => user?.[`${p.key}_username`]);
  const isConnected = connectedPlatforms.length > 0;
  const isKycVerified = isUserVerified(user);

  // ── NOT CONNECTED: THE BANNER IS THE WHOLE BLOCK ──────────────────────────
  // The call to action used to sit inside this section's own card, under its
  // "רשתות חברתיות" header — a banner wrapped in a second banner. The CTA is
  // already a complete card, so when there is nothing connected it stands on
  // its own, with no container and no header repeating what it says.
  if (!isConnected) {
    return (
      <>
        <HomeCtaBanner
          theme="gold"
          iconType="social"
          label={t('cta_social')}
          sublabel={!isKycVerified ? t('sl_gold_after_verify') : undefined}
          onClick={() => setShowConnect(true)}
        />
        {showConnect && createPortal(
          <SocialConnectSheet user={user} onClose={() => setShowConnect(false)} />,
          document.body
        )}
      </>
    );
  }

  const handleDisconnect = async (platform) => {
    setLoading(true);
    try {
      await base44.functions.invoke('verifyInstagram', { action: 'disconnect', platform });
      await refresh();
      toast.success(t('sl_disconnected', { platform: platformLabel(platform) }));
      setConfirmDisconnect(null);
      setShowManage(false);
    } catch (e) {
      toast.error(t('sl_error_disconnect'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div style={{
        background: 'var(--surface-2)', borderRadius: 16,
        border: '1px solid var(--border-1)', overflow: 'hidden',
      }}>
        <div style={{ padding: '12px 16px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-3)', letterSpacing: 0.4, textTransform: 'uppercase' }}>
            {t('sl_social_networks')}
          </div>
          {isConnected && isKycVerified && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <GoldBadge size="sm" />
              <span style={{ fontSize: 10, fontWeight: 700, color: '#d97706' }}>{t('sl_verified_gold')}</span>
            </span>
          )}
          {isConnected && !isKycVerified && (
            <span style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8' }}>{t('sl_connected_no_gold')}</span>
          )}
        </div>

        {isConnected && (
          <div style={{ padding: '4px 12px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {connectedPlatforms.map(p => {
              const username = user[`${p.key}_username`];
              const isVerified = !!user[`${p.key}_verified`];
              const isConfirming = confirmDisconnect === p.key;
              if (isConfirming) {
                return (
                  <div key={p.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, background: '#fef2f2', borderRadius: 12, padding: '6px 8px 6px 12px', border: '1px solid #fecaca' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#dc2626' }}>{t('sl_disconnect_q')}</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button onClick={() => handleDisconnect(p.key)} disabled={loading}
                        style={{ height: 28, padding: '0 12px', borderRadius: 8, background: '#dc2626', border: 'none', color: 'white', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                        {loading ? <Loader2 size={11} className="animate-spin" /> : t('sl_yes')}
                      </button>
                      <button onClick={() => setConfirmDisconnect(null)} style={{ height: 28, width: 28, borderRadius: 8, background: 'var(--surface-2)', border: '1px solid var(--border-1)', color: 'var(--text-2)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>×</button>
                    </div>
                  </div>
                );
              }
              return (
                <div key={p.key} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surface-4)', borderRadius: 12, padding: '8px 10px', border: '1px solid var(--border-1)' }}>
                  <span style={{ width: 36, height: 36, borderRadius: 10, background: p.brandColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: 'var(--shadow-xs)' }}>
                    <p.icon size={17} color="white" />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {displaySocialHandle(username) && (
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {displaySocialHandle(username)}
                      </div>
                    )}
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-3)', marginTop: 1 }}>{p.label}</div>
                  </div>
                  {/* ── A CONNECTION WITH NO PROFILE ADDRESS ─────────────────
                      A stored display name or email cannot become a profile
                      link, so this connection never opened the person. The
                      member is the only one who can supply the link, and this
                      is the one place they will look: one tap opens the sheet
                      on this very network. Nothing is asked of anyone whose
                      connection already resolves. */}
                  {!hasProfileAddress(p.key, username) ? (
                    <button onClick={() => setFixPlatform(p.key)}
                      style={{ display: 'flex', alignItems: 'center', gap: 3, background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning-border)', color: '#92400e', fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 99, flexShrink: 0, cursor: 'pointer' }}>
                      <AlertCircle size={11} color="#d97706" /> השלם קישור
                    </button>
                  ) : isVerified ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 3, background: '#fffbeb', border: '1px solid #fde68a', color: '#d97706', fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 99, flexShrink: 0 }}>
                      <ShieldCheck size={11} color="#d97706" /> {t('pp_verified')}
                    </span>
                  ) : (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 3, background: 'var(--surface-3)', border: '1px solid var(--border-1)', color: 'var(--text-3)', fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 99, flexShrink: 0 }}>
                      {t('sl_pending_verify')}
                    </span>
                  )}
                  <button onClick={() => setConfirmDisconnect(p.key)} disabled={loading}
                    style={{ width: 26, height: 26, borderRadius: 8, background: 'transparent', border: '1px solid var(--border-1)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                    <X size={12} color="var(--text-3)" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div style={{ padding: '0 16px 14px' }}>
          <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setShowConnect(true)} disabled={loading}
                style={{ flex: 1, height: 46, borderRadius: 12, cursor: loading ? 'wait' : 'pointer', background: 'var(--surface-3)', color: 'var(--text-1)', border: '1px solid var(--border-1)', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />}
                {loading ? t('sl_waiting') : t('sl_connect_more')}
              </button>
              <button onClick={() => setShowManage(true)} style={{ height: 46, width: 46, borderRadius: 12, cursor: 'pointer', background: 'var(--surface-3)', border: '1px solid var(--border-1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-2)' }}>
                <Unlink size={16} />
              </button>
          </div>
        </div>
      </div>

      {(showConnect || fixPlatform) && createPortal(
        <SocialConnectSheet
          user={user}
          initialPlatform={fixPlatform || undefined}
          onClose={() => { setShowConnect(false); setFixPlatform(null); }}
        />,
        document.body
      )}

      {showManage && createPortal(
        <ManageSheet user={user} onClose={() => setShowManage(false)} onDisconnect={handleDisconnect} loading={loading} isKycVerified={isKycVerified} t={t} isRTL={isRTL} />,
        document.body
      )}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════
// ManageSheet — disconnect / reconnect
// ═══════════════════════════════════════════════════════════════════
function ManageSheet({ user, onClose, onDisconnect, loading, isKycVerified, t, isRTL }) {
  const connectedPlatforms = PLATFORMS.filter(p => user?.[`${p.key}_username`]);
  const [confirmDisconnect, setConfirmDisconnect] = useState(null);

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 999999, background: 'rgba(5,15,40,0.72)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', backdropFilter: 'blur(8px)' }}>
      <div dir={isRTL ? 'rtl' : 'ltr'} style={{
        background: 'var(--sheet-bg)', borderRadius: '24px 24px 0 0',
        width: '100%', maxWidth: 480, boxShadow: '0 -16px 60px rgba(0,0,0,0.25)',
        paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
        maxHeight: '90dvh', overflowY: 'auto',
      }}>
        <div style={{ width: 40, height: 4, borderRadius: 99, background: 'var(--border-1)', margin: '14px auto 0' }} />
        <div style={{ display: 'flex', justifyContent: 'flex-start', padding: '12px 16px 0' }}>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--surface-3)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <X size={16} color="var(--text-3)" />
          </button>
        </div>
        <div style={{ padding: '8px 20px 20px' }}>
          <div style={{ textAlign: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 17, fontWeight: 900, color: 'var(--text-1)', margin: 0 }}>{t('sl_manage_title')}</h3>
            <p style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 4 }}>{t('sl_networks_connected', { n: connectedPlatforms.length })}</p>
          </div>

          {connectedPlatforms.map(p => {
            const u = user[`${p.key}_username`];
            const v = user[`${p.key}_verified`];
            return (
              <div key={p.key} style={{ background: v && isKycVerified ? '#fffbeb' : 'var(--surface-3)', borderRadius: 12, border: `1px solid ${v && isKycVerified ? '#fde68a' : 'var(--border-1)'}`, padding: '10px 12px', marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 30, height: 30, borderRadius: 8, background: p.brandColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <p.icon size={16} color="white" />
                  </span>
                  <div style={{ flex: 1 }}>
                    {displaySocialHandle(u) && (
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-1)' }}>{displaySocialHandle(u)}</div>
                    )}
                    <div style={{ fontSize: 11, color: v && isKycVerified ? '#d97706' : 'var(--text-3)' }}>{p.label} {v ? t('sl_verified_check') : t('sl_pending_verify')}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                  {confirmDisconnect === p.key ? (
                    <>
                      <button onClick={() => { onDisconnect(p.key); setConfirmDisconnect(null); }} disabled={loading}
                        style={{ flex: 1, height: 34, borderRadius: 9, cursor: loading ? 'wait' : 'pointer', background: '#dc2626', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: 'white' }}>
                        {loading ? <Loader2 size={12} className="animate-spin" /> : t('sl_confirm_disconnect')}
                      </button>
                      <button onClick={() => setConfirmDisconnect(null)} style={{ height: 34, width: 60, borderRadius: 9, cursor: 'pointer', background: 'var(--surface-2)', border: '1px solid var(--border-1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: 'var(--text-2)' }}>
                        {t('sl_cancel')}
                      </button>
                    </>
                  ) : (
                    <button onClick={() => setConfirmDisconnect(p.key)} disabled={loading}
                      style={{ width: '100%', height: 34, borderRadius: 9, cursor: loading ? 'wait' : 'pointer', background: '#fef2f2', border: '1px solid #fecaca', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: '#dc2626' }}>
                      <Unlink size={12} /> {t('sl_disconnect_this')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {connectedPlatforms.length === 0 && (
            <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-3)', fontSize: 13 }}>{t('sl_no_networks')}</div>
          )}
        </div>
      </div>
    </div>
  );
}