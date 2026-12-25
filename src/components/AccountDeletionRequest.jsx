import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/lib/AuthContext';
import { deleteMyAccount } from '@/lib/deleteAccount';
import { Trash2, AlertTriangle, Loader2, Shield } from 'lucide-react';
import LoginPromptModal from '@/components/LoginPromptModal';
import { useLanguage } from '@/lib/LanguageContext';
import { escapeHtml } from '@/lib/safeHtml';

export default function AccountDeletionRequest() {
  const { t, isRTL } = useLanguage();
  const { isAuthenticated, user, logout } = useAuth();
  const [showConfirm, setShowConfirm] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleDelete = async () => {
    setLoading(true);
    setError('');
    try {
      // Real deletion on the server. It throws if anything did not complete, so
      // the screen never tells someone their account is gone when it is not.
      await deleteMyAccount();
    } catch {
      setError(t('adr_delete_failed'));
      setLoading(false);
      return;
    }
    // The app's own logout, so the deleted account lands on the welcome screen
    // with a clean session rather than on the publish form.
    logout();
    setLoading(false);
  };

  return (
    <>
      {!isAuthenticated ? (
        <button
          onClick={() => setShowLogin(true)}
          style={{ width: '100%', height: 48, borderRadius: 12, background: 'linear-gradient(135deg,var(--brand-primary),#0a52b0)', color: 'white', fontWeight: 800, fontSize: 15, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <Shield size={16} /> {t('adr_login_to_delete')}
        </button>
      ) : (
        <button
          onClick={() => setShowConfirm(true)}
          style={{ width: '100%', height: 48, borderRadius: 12, background: 'white', color: '#dc2626', fontWeight: 800, fontSize: 15, border: '1.5px solid #fecaca', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <Trash2 size={16} /> {t('delete_account')}
        </button>
      )}

      {/* Login modal */}
      {showLogin && createPortal(
        <LoginPromptModal
          onLogin={() => { setShowLogin(false); window.location.reload(); }}
          onClose={() => setShowLogin(false)}
          type="login"
        />,
        document.body
      )}

      {/* Confirm modal */}
      {showConfirm && createPortal(
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setShowConfirm(false); }}
          style={{ position: 'fixed', inset: 0, zIndex: 999999, background: 'rgba(5,15,40,0.7)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
        >
          <div style={{ background: 'white', borderRadius: 22, width: '100%', maxWidth: 400, maxHeight: '85dvh', overflowY: 'auto' }} dir={isRTL ? 'rtl' : 'ltr'}>
            <div style={{ padding: '24px 20px 20px', textAlign: 'center' }}>
              <div style={{ width: 60, height: 60, borderRadius: '50%', background: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                <AlertTriangle size={30} color="#dc2626" />
              </div>
              <h3 style={{ fontSize: 17, fontWeight: 900, color: '#0f1e40', margin: '0 0 8px' }}>{t('delete_account')}</h3>
              <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.6, margin: '0 0 16px' }} dangerouslySetInnerHTML={{ __html: t('adr_warning_body', { email: escapeHtml(user?.email) }) }} />

              {/* What gets deleted */}
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, padding: '12px 14px', textAlign: 'right', marginBottom: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#059669', marginBottom: 6 }}>{t('adr_will_be_deleted')}</div>
                <div style={{ fontSize: 12, color: '#166534', lineHeight: 1.7 }}>
                  {t('adr_deleted_items')}
                </div>
              </div>

              {/* What gets retained */}
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: '12px 14px', textAlign: 'right', marginBottom: 20 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#d97706', marginBottom: 6 }}>{t('adr_will_be_retained')}</div>
                <div style={{ fontSize: 12, color: '#92400e', lineHeight: 1.7 }}>
                  {t('adr_retained_items')}
                </div>
              </div>

              {error && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: '10px 12px', marginBottom: 10, fontSize: 12, fontWeight: 700, color: '#b91c1c', lineHeight: 1.6, textAlign: 'right' }}>
                  {error}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setShowConfirm(false)}
                  disabled={loading}
                  style={{ flex: 1, height: 46, borderRadius: 12, background: '#f1f5f9', color: '#475569', fontWeight: 700, fontSize: 14, border: '1px solid #e2e8f0', cursor: 'pointer' }}
                >
                  {t('cancel_btn')}
                </button>
                <button
                  onClick={handleDelete}
                  disabled={loading}
                  style={{ flex: 1, height: 46, borderRadius: 12, background: 'linear-gradient(135deg,#dc2626,#991b1b)', color: 'white', fontWeight: 800, fontSize: 14, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                >
                  {loading ? <Loader2 size={16} className="animate-spin" /> : <><Trash2 size={15} /> {t('adr_delete_btn')}</>}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}