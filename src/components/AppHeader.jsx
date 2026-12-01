import { Menu } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { pendingApplicationsQuery } from '@/lib/queries';
import CreditBalancePill from '@/components/CreditBalancePill';
import LockedCreditsPopup from '@/components/LockedCreditsPopup';
import { useState, useEffect, useRef } from 'react';
import BuyCreditsModal from '@/components/BuyCreditsModal';
import LoginPromptModal from '@/components/LoginPromptModal';
import { useLanguage } from '@/lib/LanguageContext';
import { computeLockedJobas } from '@/lib/jobaBalance';
import { peekBuyFlow, clearBuyFlow } from '@/lib/buyFlowState';
import { useBrand } from '@/lib/brand/BrandProvider';

export default function AppHeader({ onOpenMenu }) {
  const location = useLocation();
  const isHomePage = location.pathname === '/';
  const { isAuthenticated } = useAuth();
  const [showBuyCredits, setShowBuyCredits] = useState(false);
  const [showLocked, setShowLocked] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [restoreState, setRestoreState] = useState(null);
  const prevPath = useRef(location.pathname);
  const { t, isRTL } = useLanguage();
  // Brand identity — the resolved Brand's own logo/name when it has one.
  // The platform Brand (Joba24) keeps its existing header untouched.
  const { effective: brandTheme, isPlatformBrand } = useBrand();

  // Restore the buy-credits flow when returning from a legal page (Terms /
  // Privacy) opened from inside the purchase step — so "back" lands the user
  // back in the exact purchase step they were on.
  useEffect(() => {
    const LEGAL = ['/terms', '/privacy', '/faq'];
    const wasLegal = LEGAL.includes(prevPath.current);
    const isLegal = LEGAL.includes(location.pathname);
    if (wasLegal && !isLegal) {
      const saved = peekBuyFlow();
      if (saved) {
        setRestoreState(saved);
        setShowBuyCredits(true);
        clearBuyFlow();
      }
    }
    prevPath.current = location.pathname;
  }, [location.pathname]);

  // ── THE HEADER'S NUMBERS KEEP THEMSELVES TRUE ─────────────────────────────
  // This query is the ONE source for the balance pill, the profile and every
  // gate that asks "is this user verified". It was refetched only when something
  // else happened to invalidate it, so a realtime event that never arrived (a
  // backgrounded app, a dropped socket) left the bar showing yesterday's number
  // until a reload. A quiet refresh on an interval and on focus makes the bar
  // correct on its own, and it is the same shared cache every screen reads.
  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: () => base44.auth.me(),
    enabled: isAuthenticated,
    staleTime: 20000,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });

  // Pending applications → the locked (committed) jobas balance. Shared definition
  // (see @/lib/queries), so the header can never show a balance computed from a
  // differently-limited copy of this list.
  const { data: myApplications = [] } = useQuery(pendingApplicationsQuery(me?.id));

  const lockedJobas = computeLockedJobas(myApplications);

  return (
    <>
      <div
        dir={isRTL ? 'rtl' : 'ltr'}
        style={{
          position: 'sticky', top: 0, zIndex: 40,
          background: 'var(--header-bg)',
          borderBottom: '1px solid var(--border-1)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          height: 60,
          display: 'flex', alignItems: 'center',
          paddingRight: 14, paddingLeft: 14,
          justifyContent: 'space-between',
          flexShrink: 0,
          boxShadow: '0 1px 0 var(--border-1)',
        }}
      >
        {/* Right: Logo */}
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 9, flexShrink: 0, textDecoration: 'none' }}>
          <img
            src={!isPlatformBrand && brandTheme.logoUrl
              ? brandTheme.logoUrl
              : '/icons/icon-192.png'}
            alt={brandTheme.displayName || 'Joba24'}
            style={{
              width: 34, height: 34, borderRadius: 'var(--r-sm)',
              objectFit: !isPlatformBrand && brandTheme.logoUrl ? 'contain' : 'cover',
            }}
          />
          <span style={{ fontWeight: 900, fontSize: 18, color: 'var(--brand-header-text, var(--text-1))', letterSpacing: -0.6 }}>
            {!isPlatformBrand && brandTheme.displayName
              ? brandTheme.displayName
              : <>Joba<span style={{ color: 'var(--brand-accent)' }}>24</span></>}
          </span>
        </Link>

        {/* Left: Joba balance pill + Menu */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {isAuthenticated && (
            // A flex ITEM, not an inline box: an inline wrapper sits on the text
            // baseline, which pushed the pill a few pixels down inside the row and
            // made it look out of line with the button beside it.
            <span id="onboarding-credits-pill" style={{ display: 'flex', alignItems: 'center' }}>
              <CreditBalancePill
                credits={me?.worker_credits ?? 0}
                locked={lockedJobas}
                onClick={() => setShowBuyCredits(true)}
                onLockedClick={() => setShowLocked(true)}
              />
            </span>
          )}
          {!isAuthenticated && (
            <button
              onClick={() => setShowLogin(true)}
              style={{
                background: 'var(--brand-accent)', color: '#1a3a6b', border: 'none',
                height: 40, padding: '0 18px', borderRadius: 'var(--r-sm)',
                fontWeight: 800, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap',
                boxShadow: '0 2px 8px rgba(251,191,36,0.35)',
              }}
            >
              {t('login_now')}
            </button>
          )}
          {/* The work calendar moved into the side menu — it is a destination,
              not something needed on every screen, and the header is crowded. */}
          <button
            onClick={onOpenMenu}
            style={{
              // ── ONE HEIGHT FOR THE WHOLE ROW ────────────────────────────────
              // The balance pill is 42 tall. This button had no min sizes of its
              // own, so the global 44×44 tap-target rule stretched it to 44 — two
              // pixels taller than the pill next to it, centred on the same line,
              // which is exactly the asymmetry the header was showing. Declared
              // here, both controls are 42 and line up to the pixel.
              width: 42, height: 42, minWidth: 42, minHeight: 42,
              boxSizing: 'border-box',
              borderRadius: 'var(--r-sm)',
              background: 'var(--brand-header-active, var(--brand-primary))', border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0, boxShadow: 'var(--shadow-sm)',
            }}
          >
            <Menu size={18} color="white" strokeWidth={2.5} />
          </button>
        </div>
      </div>

      {showBuyCredits && (
        <BuyCreditsModal
          onClose={() => { setShowBuyCredits(false); setRestoreState(null); }}
          onSelect={() => setShowBuyCredits(false)}
          initialState={restoreState}
        />
      )}
      {showLocked && (
        <LockedCreditsPopup
          applications={myApplications}
          lockedTotal={lockedJobas}
          onClose={() => setShowLocked(false)}
        />
      )}
      {showLogin && (
        <LoginPromptModal onClose={() => setShowLogin(false)} />
      )}
    </>
  );
}