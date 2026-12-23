import { useState } from 'react';
import { Star } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useJobaSettings } from '@/hooks/useJobaSettings';
import { useLanguage } from '@/lib/LanguageContext';
import { hasRatedApp, markAppRated, openStoreReview } from '@/lib/appRating';

/**
 * SupportRatingCard — the permanent way to rate the app.
 *
 * ── WHY IT LIVES IN THE SUPPORT CHAT ───────────────────────────────────────
 * The rating sheet only asks once, at the end of a successful task, and a "not
 * now" is respected until the app is next opened. Without somewhere permanent,
 * someone who dismissed it twice could never rate at all — and the store rating
 * is worth having from anyone who is happy, at any time.
 *
 * Support is where a satisfied user already is, so the offer sits at the top of
 * that screen: one line, one button, and it disappears the moment it is used.
 * It never appears again for someone who rated.
 */
export default function SupportRatingCard() {
  const { user } = useAuth();
  const { settings } = useJobaSettings();
  const { t, isRTL } = useLanguage();
  const [rated, setRated] = useState(() => hasRatedApp(user?.id));

  if (rated) return null;

  const rate = async () => {
    markAppRated(user?.id);
    setRated(true);
    await openStoreReview({
      appStoreUrl: settings?.app_store_url,
      playStoreUrl: settings?.google_play_url,
    });
  };

  return (
    <div
      dir={isRTL ? 'rtl' : 'ltr'}
      style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '10px 14px',
        background: 'var(--surface-2)',
        borderBottom: '1px solid var(--border-1)',
        flexShrink: 0,
      }}
    >
      <div style={{
        width: 34, height: 34, borderRadius: 10, flexShrink: 0,
        background: 'var(--brand-primary-light)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <Star size={17} color="var(--brand-primary)" fill="var(--brand-primary)" strokeWidth={1.6} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text-1)' }}>
          {t('rate_app_support_title', 'נהנים מ-Joba24?')}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text-2)', lineHeight: 1.4, marginTop: 1 }}>
          {t('rate_app_support_body', 'דירוג קצר בחנות עוזר לעוד אנשים למצוא עזרה.')}
        </div>
      </div>
      <button
        onClick={rate}
        style={{
          flexShrink: 0, height: 34, padding: '0 14px',
          borderRadius: 999, border: 'none', cursor: 'pointer',
          background: 'var(--brand-primary)', color: '#ffffff',
          fontSize: 13, fontWeight: 800, fontFamily: 'inherit',
        }}
      >
        {t('rate_app_support_cta', 'דרגו')}
      </button>
    </div>
  );
}