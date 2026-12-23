import { Link, useLocation } from 'react-router-dom';
import { X, Home, Map, Plus, User, Users, Trophy, Target, MessageCircle, Bell, ShieldCheck, TrendingUp, CalendarDays, Activity, FlaskConical } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useState } from 'react';
import LoginPromptModal from '@/components/LoginPromptModal';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import StoreDownloadButtons from '@/components/StoreDownloadButtons';
import NewUserSimulator from '@/components/NewUserSimulator';
import { isStandaloneApp } from '@/lib/utils';
import { useLanguage } from '@/lib/LanguageContext';
import { BrandLogo, BrandName } from '@/components/BrandIdentity';
import { useBrandAccess } from '@/hooks/useBrandAccess';


// navItems built inside component using t()


export default function SideMenu({ open, onClose }) {
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const [showLogin, setShowLogin] = useState(false);
  const { t } = useLanguage();
  // Brands whose dashboard this user was explicitly granted. Empty for almost
  // everyone — the link simply does not exist until an admin grants access.
  const { brands: brandAccess } = useBrandAccess();

  const navItems = [
    { to: '/', icon: Home, label: t('nav_feed') },
    { to: '/map', icon: Map, label: t('nav_map') },
    { to: '/chats', icon: MessageCircle, label: t('nav_chats') },
    { to: '/notifications', icon: Bell, label: t('nav_notifications') },
    { to: '/schedule', icon: CalendarDays, label: t('sched_title') },
    { to: '/daily-goal', icon: Target, label: t('nav_daily_goal') },
    { to: '/leaderboard', icon: Trophy, label: t('nav_leaderboard') },
    // No first-run link here on purpose. The onboarding screens belong to a
    // visitor with no account, so for a signed-in user this entry would only
    // bounce straight back to the feed and look like a dead button.
  ];

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: () => base44.auth.me(),
    enabled: isAuthenticated
  });

  return (
    <>
      {open &&
      <div onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 10001, backdropFilter: 'blur(2px)' }} />

      }

      <div
        style={{
          position: 'fixed', top: 0, left: 0, bottom: 0, width: 272,
          background: 'var(--brand-menu-bg, linear-gradient(165deg, #091b3e 0%, #0e2660 45%, #183673 100%))',
          zIndex: 10002,
          transform: open ? 'translateX(0)' : 'translateX(-100%)',
          transition: 'transform 0.26s cubic-bezier(0.32,0,0.2,1)',
          boxShadow: '8px 0 40px rgba(0,0,0,0.3)',
          display: 'flex', flexDirection: 'column'
        }}>
        
        {/* Header */}
        <div style={{
          padding: '52px 20px 16px',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 10,
              background: 'rgba(255,255,255,0.12)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              overflow: 'hidden'
            }}>
              <BrandLogo size={36} radius={8} style={{ objectFit: 'cover' }} />
            </div>
            <div>
              <div style={{ fontWeight: 900, fontSize: 18, color: 'white', letterSpacing: -0.5 }}><BrandName accentStyle={{ color: 'var(--brand-accent)' }} /></div>
              <div style={{ fontSize: 11, color: '#93c5fd', fontWeight: 500, marginTop: 1 }}>{t('nav_subtitle')}</div>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', cursor: 'pointer', borderRadius: 8, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={18} color="#93c5fd" />
          </button>
        </div>

        <nav style={{ flex: 1, padding: '8px 0', overflowY: 'auto' }}>
          {/* Profile / Login at top */}
          {isAuthenticated ?
          <Link to="/profile" onClick={onClose}
          style={{
            display: 'flex', alignItems: 'center', gap: 14, padding: '13px 20px',
            background: location.pathname === '/profile' ? 'rgba(96,165,250,0.15)' : 'transparent',
            color: location.pathname === '/profile' ? '#60a5fa' : '#bfdbfe',
            fontWeight: location.pathname === '/profile' ? 700 : 500, fontSize: 15,
            textDecoration: 'none',
            borderLeft: location.pathname === '/profile' ? '3px solid #60a5fa' : '3px solid transparent',
            transition: 'all 0.15s'
          }}>
            
              <User size={18} style={{ opacity: location.pathname === '/profile' ? 1 : 0.7 }} />
              {t('nav_profile')}
            </Link> :

          <button
            onClick={() => {setShowLogin(true);onClose();}}
            style={{
              width: 'calc(100% - 24px)',
              margin: '8px 12px',
              padding: '13px 16px',
              background: 'var(--brand-menu-btn-bg, #fbbf24)',
              color: 'var(--brand-menu-btn-text, #0a1f5c)',
              border: 'none',
              borderRadius: 14,
              fontWeight: 800,
              fontSize: 14,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8
            }}>
            
              <User size={16} />
              {t('login_now')}
            </button>
          }

          {navItems.map(({ to, icon: Icon, label }) => {
            const active = location.pathname === to;
            return (
              <Link key={to} to={to} onClick={onClose}
              style={{
                display: 'flex', alignItems: 'center', gap: 14, padding: '13px 20px',
                background: active ? 'var(--brand-menu-active-bg, rgba(96,165,250,0.15))' : 'transparent',
                color: active ? 'var(--brand-menu-active-text, #60a5fa)' : 'var(--brand-menu-text, #bfdbfe)',
                fontWeight: active ? 700 : 500, fontSize: 15,
                textDecoration: 'none',
                borderLeft: active ? '3px solid var(--brand-menu-active-text, #60a5fa)' : '3px solid transparent',
                transition: 'all 0.15s'
              }}>
                
                <Icon size={18} style={{ opacity: active ? 1 : 0.7 }} />
                {label}
              </Link>);

          })}
          {/* Admin link — shown only to admins */}
          {isAuthenticated && me?.role === 'admin' &&
          <>
          <Link to="/admin" onClick={onClose}
          style={{
            display: 'flex', alignItems: 'center', gap: 14, padding: '13px 20px',
            background: location.pathname === '/admin' ? 'rgba(251,191,36,0.15)' : 'transparent',
            color: '#fbbf24',
            fontWeight: 700, fontSize: 15, textDecoration: 'none',
            borderLeft: location.pathname === '/admin' ? '3px solid #fbbf24' : '3px solid transparent',
            opacity: 0.85
          }}>
              <ShieldCheck size={18} />
              {t('nav_admin')}
            </Link>
            {/* On-device check for the Live Activity widget. Admin-only and
                local: it starts an activity from a fixed example snapshot, so
                the widget can be seen before the bridge is wired to a screen. */}
            <Link to="/live-activity-test" onClick={onClose}
            style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '13px 20px',
              background: location.pathname === '/live-activity-test' ? 'rgba(251,191,36,0.15)' : 'transparent',
              color: '#fbbf24',
              fontWeight: 700, fontSize: 15, textDecoration: 'none',
              borderLeft: location.pathname === '/live-activity-test' ? '3px solid #fbbf24' : '3px solid transparent',
              opacity: 0.85
            }}>
              <Activity size={18} />
              Live Activity test
            </Link>
            {/* The QA simulator — admin only, exactly like /admin above: the
                route is wrapped in AdminRoute, so this entry can never be a way
                in for anyone else. */}
            <Link to="/simulator" onClick={onClose}
            style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '13px 20px',
              background: location.pathname === '/simulator' ? 'rgba(251,191,36,0.15)' : 'transparent',
              color: '#fbbf24',
              fontWeight: 700, fontSize: 15, textDecoration: 'none',
              borderLeft: location.pathname === '/simulator' ? '3px solid #fbbf24' : '3px solid transparent',
              opacity: 0.85
            }}>
              <FlaskConical size={18} />
              {t('nav_simulator', 'סימולטור')}
            </Link>
            <div onClick={onClose}>
              <NewUserSimulator />
            </div>
          </>
          }
          {/* Agent link — shown only to agents */}
          {isAuthenticated && me?.role === 'agent' &&
          <Link to="/agent-dashboard" onClick={onClose}
          style={{
            display: 'flex', alignItems: 'center', gap: 14, padding: '13px 20px',
            background: location.pathname === '/agent-dashboard' ? 'rgba(168,85,247,0.15)' : 'transparent',
            color: '#a855f7',
            fontWeight: 700, fontSize: 15, textDecoration: 'none',
            borderLeft: location.pathname === '/agent-dashboard' ? '3px solid #a855f7' : '3px solid transparent',
          }}>
              <TrendingUp size={18} />
              {t('nav_agent')}
            </Link>
          }
          {/* Brand dashboards — one entry per Brand this user was granted */}
          {isAuthenticated && brandAccess.map(b => {
            const to = `/brand/${b.brand_id}`;
            const active = location.pathname === to;
            return (
              <Link key={b.brand_id} to={to} onClick={onClose}
                style={{
                  display: 'flex', alignItems: 'center', gap: 14, padding: '13px 20px',
                  background: active ? 'rgba(5,150,105,0.15)' : 'transparent',
                  color: '#059669',
                  fontWeight: 700, fontSize: 15, textDecoration: 'none',
                  borderLeft: active ? '3px solid #059669' : '3px solid transparent',
                }}>
                <TrendingUp size={18} />
                {`דשבורד ${b.name}`}
              </Link>
            );
          })}
        </nav>
        
        <div style={{ padding: '16px 20px 28px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          {/* Joba24 yellow CTA button — same as AppHeader */}
          <Link
            to="/create-task"
            onClick={() => { onClose(); }}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              width: '100%', padding: '13px 16px', borderRadius: 'var(--r-md)',
              background: 'var(--brand-menu-btn-bg, var(--brand-accent))', color: 'var(--brand-menu-btn-text, #0a1f5c)',
              border: 'none', fontWeight: 900, fontSize: 15,
              textDecoration: 'none', marginBottom: 14,
              boxShadow: '0 4px 16px rgba(251,191,36,0.4)'
            }}>
            
            
            {t('nav_create_task')}
          </Link>
          <div style={{ marginBottom: 14 }}>
            <LanguageSwitcher onClose={onClose} />
          </div>
          {!isStandaloneApp && (
            <div style={{ marginBottom: 14 }}>
              <StoreDownloadButtons size="sm" />
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, paddingTop: 2, flexWrap: 'nowrap' }}>
            {(() => {
              const FOOTER_FALLBACK_EN = { nav_faq: 'FAQ', nav_terms: 'Terms', nav_privacy: 'Privacy' };
              const MAX_LEN = 12;
              const fl = (key) => { const l = t(key); return l && l.length > MAX_LEN ? (FOOTER_FALLBACK_EN[key] || l) : l; };
              return (
                <>
                  <Link to="/faq" onClick={onClose} style={{ fontSize: 10, color: '#93c5fd', textDecoration: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}>{fl('nav_faq')}</Link>
                  <span style={{ color: 'rgba(147,197,253,0.3)', fontSize: 10 }}>|</span>
                  <Link to="/terms" onClick={onClose} style={{ fontSize: 10, color: '#93c5fd', textDecoration: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}>{fl('nav_terms')}</Link>
                  <span style={{ color: 'rgba(147,197,253,0.3)', fontSize: 10 }}>|</span>
                  <Link to="/privacy" onClick={onClose} style={{ fontSize: 10, color: '#93c5fd', textDecoration: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}>{fl('nav_privacy')}</Link>
                </>
              );
            })()}
          </div>
        </div>
      </div>
      {showLogin && <LoginPromptModal onClose={() => setShowLogin(false)} />}
    </>);

}