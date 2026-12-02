import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { setConsentBannerSuppressed } from '@/lib/consentBannerGate';
import { isPopupBlocked } from '@/lib/popupGate';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, ArrowLeft, X, Shield, UserCircle2, Plus, Coins, Send } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { getOnboardingTrack } from '@/lib/onboardingTrack';
import { hasPublishedTask } from '@/lib/firstTaskFlow';

/**
 * WelcomeTutorial — contextual spotlight tutorial.
 *
 * Instead of a slideshow, it detects which real UI elements are present on the screen
 * (verification banner, profile-completion banner, create-task FAB, credits pill, apply button),
 * builds a step list from what it finds, and guides the user by highlighting each real
 * element with a glowing golden border over a dimmed background — with a floating white
 * card pointing to it (matching the supplied design reference).
 *
 * Gated by localStorage 'joba_welcome_seen_<track>' — once per journey.
 */

// Remembered PER TRACK, so finishing the tour as a publisher does not silently
// skip it for the same person on the worker journey — and the other way round.
// Kept separate from the explainer-screen state (see lib/onboardingTrack).
const STORAGE_KEY = (track) => (track ? `joba_welcome_seen_${track}` : 'joba_welcome_seen');
const PAD = 10; // spotlight padding around the target element

// ── Step definitions ──────────────────────────────────────────────────────
// Each step targets a real DOM element by id and only runs if that element exists.
function buildSteps({ isAuthenticated, balance }) {
  // Show the EXACT number the header balance pill shows — the user's real
  // available ג'ובות. A settings estimate, or a sum of bonus transactions,
  // drifted away from that number: someone credited 5 + 25 was told "25".
  const jobasTitle = isAuthenticated
    ? `קיבלתם ${balance} ג'ובות במתנה!`
    : "קבלו ג'ובות במתנה בהרשמה!";

  return [
    {
      id: 'onboarding-verify-banner',
      tracks: ['publish', 'worker'],
      icon: Shield,
      badge: 'אימות',
      title: 'אמתו את הזהות שלכם',
      body: 'קבלו ווי ירוק של משתמש מאומת ובנו אמון מול משתמשים אחרים. הצוות של Joba24 מאמת פרטים תוך 6 שעות.',
    },
    {
      id: 'onboarding-profile-banner',
      tracks: ['worker'],
      icon: UserCircle2,
      badge: 'פרופיל',
      title: 'השלימו את הפרופיל',
      body: 'תחומי עיסוק וערים מועדפים — פרופיל מלא מגדיל את כמות המשימות הרלוונטיות שתקבלו.',
    },
    {
      id: 'onboarding-create-btn',
      tracks: ['publish'],
      icon: Plus,
      badge: 'פרסום',
      title: 'צריכים עזרה? פרסמו משימה',
      body: 'לחצו על +, הגדירו מה צריך לעשות ואנשים מתאימים באזור שלכם יוכלו להגיש בקשה.',
    },
    {
      id: 'onboarding-credits-pill',
      tracks: ['publish', 'worker'],
      icon: Coins,
      badge: "ג'ובות",
      title: jobasTitle,
      body: "הג'ובות משמשות להגשת בקשות למשימות. תוכלו לראות את היתרה שלכם כאן.",
    },
    {
      id: 'onboarding-apply-btn',
      tracks: ['worker'],
      icon: Send,
      badge: 'הגשה',
      title: 'מצאתם משימה שמתאימה לכם?',
      body: 'לחצו על "הגש מועמדות" ושלחו בקשה. לא נבחרתם? הג\'ובות יוחזרו אליכם.',
    },
  ];
}

function elementVisible(el) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  // element must be at least partially within the viewport
  return rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
}

function isOverlayOpen() {
  // Detect any portaled popup/sheet/modal sitting on top of the page (z-index ≥ 9999).
  // The tutorial must never render over a popup — it waits until the screen is clear.
  return Array.from(document.body.children).some(child => {
    const style = child.getAttribute('style') || '';
    if (/pointer-events:\s*none/.test(style)) return false;
    return /z-index:\s*9{4,}/.test(style);
  });
}

export default function WelcomeTutorial() {
  const { user: me, isAuthenticated } = useAuth();
  const [visible, setVisible] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [steps, setSteps] = useState([]);
  const [rect, setRect] = useState(null);
  const [cardPlacement, setCardPlacement] = useState('center'); // 'above' | 'below' | 'center'
  const rafRef = useRef(null);

  // The user's real available balance — the very number the header shows.
  const balance = Number(me?.worker_credits) || 0;

  // The tutorial lives inside the keep-alive home tab, and its overlay is
  // portaled to <body>. Without this it stayed on screen — dimming and blocking
  // the whole app — after the user navigated away from the feed.
  const { pathname } = useLocation();

  // Hold the cookie notice back for as long as this is on screen. Both live in
  // the bottom band — this tutorial's tooltip is anchored to the publish button
  // in the bottom bar — so on screen together the notice sat across the tooltip
  // and its arrow. The notice returns as soon as the tutorial ends.
  useEffect(() => {
    setConsentBannerSuppressed(visible);
    return () => setConsentBannerSuppressed(false);
  }, [visible]);

  // Detect available steps once (after a short delay for layout to settle)
  useEffect(() => {
    // Only ever on the feed itself. The tutorial is rendered inside the
    // keep-alive home tab, and its overlay is portaled to <body> — so without
    // this guard it stayed on screen (and blocking taps) after the user
    // navigated away, which is how the publish button appeared dead.
    if (pathname !== '/') return;
    const track = getOnboardingTrack();
    // ── A CHOSEN JOURNEY GETS ITS OWN TOUR, NOT NONE ────────────────────────
    // A visitor who picked the worker or the publisher journey used to skip the
    // walkthrough entirely, on the theory that the explainer screens had covered
    // it. They had not: the explainer screens describe the app, while the tour is
    // the only thing that points at the real controls — the bonus in the credits
    // pill, the profile banner, the apply button. A worker who registered through
    // the journey therefore never saw any of it.
    //
    // The track now only SELECTS the steps (see `candidates` below), and the
    // "seen" flag stays per track, so finishing the worker tour does not silence
    // the publisher one.
    if (localStorage.getItem(STORAGE_KEY(track))) return;
    // ── SOMEONE WHO HAS ALREADY PUBLISHED DOES NOT NEED THE TOUR ────────────
    // The tour introduces the app: it points at the publish button, the bonus
    // pill and the profile banner. A member who has just published a task has
    // already used the one control it explains — and the tour was opening on top
    // of the confirmation for the task they had posted a moment earlier.
    // Publishing is exactly what sets this flag (see FirstTaskPublishedFlow), so
    // it is the reliable "has published" signal on the user record.
    // `hasPublishedTask()` is the LOCAL, immediate half of that signal: it is
    // written the moment a publish succeeds, so someone who came in from a
    // campaign link, signed in and posted a task never meets the tour on the
    // feed they land on — even though the user record the feed holds is still
    // the stale snapshot from before the publish.
    if (me?.first_task_intro_seen || hasPublishedTask()) {
      try { localStorage.setItem(STORAGE_KEY(track), '1'); } catch { /* private mode */ }
      return;
    }
    // Only the steps that belong to the track this person chose. With no track
    // saved the full list is kept, exactly as before.
    const candidates = buildSteps({ isAuthenticated, balance })
      .filter(s => !track || !s.tracks || s.tracks.includes(track));

    const startedAt = Date.now();
    // Generous on purpose. This timer is what keeps the tour waiting while a
    // popup covers the screen — and the first popup a new user meets IS the
    // signup gift, which they are meant to read. At 60s a slow reader outlived
    // the tour and it silently never appeared at all.
    const MAX_WAIT = 300000; // keep waiting while a popup/sheet covers the screen
    // Every retry goes through ONE tracked handle. The old code chained bare
    // setTimeouts and cleared only the first, so a re-run of this effect (which
    // happens as soon as the balance arrives) left the previous chain polling —
    // two loops racing to decide whether to open the same tour.
    let timer = null;
    const detect = () => {
      // Wait while any overlay (popup/sheet/modal) is open — the tutorial must
      // never appear over a popup. Re-check until the screen is clear, then start.
      if (Date.now() - startedAt > MAX_WAIT) return;
      // Re-checked on EVERY tick, not only at the start: this loop spends its
      // time waiting for the post-publish popup to close, and the publish that
      // happened just before it must not be followed by the tour.
      if (hasPublishedTask()) return;
      // The gate is the app's own "something else is on screen" signal (a
      // celebration, a bonus, the publish flow), which a plain overlay scan
      // cannot see — the tour used to start on top of those.
      if (isPopupBlocked() || isOverlayOpen()) { timer = setTimeout(detect, 350); return; }
      const found = candidates.filter(s => elementVisible(document.getElementById(s.id)));
      // ONE anchor is enough. Requiring two meant the tour silently never
      // appeared in exactly the case that matters most: a worker who had just
      // FINISHED their profile — so the profile banner was gone — landing on a
      // feed whose banner carousel was showing a single banner. The count never
      // reached the threshold, the loop ran out its 60s and gave up, and the
      // user got no tour at all. Pointing at the one thing that IS on screen is
      // the whole job; waiting for a second one was never the point.
      if (found.length > 0) {
        setSteps(found);
        setVisible(true);
        return;
      }
      timer = setTimeout(detect, 300);
    };
    timer = setTimeout(detect, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, balance, pathname, me?.first_task_intro_seen]);

  const currentStep = steps[stepIdx];

  // Measure the current target element + decide card placement
  const measure = useCallback(() => {
    if (!currentStep) return;
    const el = document.getElementById(currentStep.id);
    if (!el) return;
    // Scroll into view first (within scroll containers), then measure after a tick
    const r = el.getBoundingClientRect();
    if (!elementVisible(el)) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    const compute = () => {
      const rr = el.getBoundingClientRect();
      setRect({ left: rr.left, top: rr.top, right: rr.right, bottom: rr.bottom, width: rr.width, height: rr.height });
      // Decide placement: prefer above the target, else below, else center
      const spaceAbove = rr.top;
      const spaceBelow = window.innerHeight - rr.bottom;
      const cardEstimate = 210; // approx card height
      if (spaceAbove > cardEstimate + 24) setCardPlacement('above');
      else if (spaceBelow > cardEstimate + 24) setCardPlacement('below');
      else setCardPlacement('center');
    };
    compute();
    // Re-measure shortly after any smooth scroll settles
    rafRef.current = setTimeout(compute, 260);
  }, [currentStep]);

  useEffect(() => {
    if (!visible || !currentStep) return;
    measure();
    const onResize = () => measure();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
      if (rafRef.current) clearTimeout(rafRef.current);
    };
  }, [visible, currentStep, measure]);

  if (pathname !== '/' || !visible || !currentStep || !rect) return null;

  const Icon = currentStep.icon;
  const isLast = stepIdx === steps.length - 1;

  const finish = () => {
    setVisible(false);
    setTimeout(() => localStorage.setItem(STORAGE_KEY(getOnboardingTrack()), '1'), 250);
  };

  const next = () => {
    if (isLast) finish();
    else setStepIdx(stepIdx + 1);
  };
  const back = () => {
    if (stepIdx > 0) setStepIdx(stepIdx - 1);
  };

  // ── THE FRAME IS BUILT AROUND THE ELEMENT'S CENTRE, NEVER FROM ITS EDGES ──
  // Clamping the left edge first (as it used to) shifted the frame off the
  // element whenever that edge sat near the screen edge — the coins pill is
  // exactly there, so the highlighted box and the arrow were not centred on the
  // thing they pointed at. Growing the box symmetrically from the centre keeps
  // the padding equal on all four sides; only when the box would leave the
  // screen does it shrink, and it then shrinks equally on both sides.
  const centreX = rect.left + rect.width / 2;
  const centreY = rect.top + rect.height / 2;
  const halfW = Math.max(0, Math.min((rect.width + PAD * 2) / 2, centreX - 4, window.innerWidth - centreX - 4));
  const halfH = Math.max(0, Math.min((rect.height + PAD * 2) / 2, centreY - 4, window.innerHeight - centreY - 4));
  const spotLeft = centreX - halfW;
  const spotTop = centreY - halfH;
  const spotWidth = halfW * 2;
  const spotHeight = halfH * 2;

  // Card position
  const cardWidth = Math.min(340, window.innerWidth - 32);
  const cardLeft = Math.max(16, Math.min((window.innerWidth - cardWidth) / 2, window.innerWidth - cardWidth - 16));
  let cardStyle = {};
  if (cardPlacement === 'above') {
    const bottom = window.innerHeight - spotTop + 18;
    cardStyle = { left: cardLeft, bottom, width: cardWidth };
  } else if (cardPlacement === 'below') {
    cardStyle = { left: cardLeft, top: spotTop + spotHeight + 18, width: cardWidth };
  } else {
    cardStyle = { left: cardLeft, top: '50%', transform: 'translateY(-50%)', width: cardWidth };
  }

  // Arrow
  const arrowAtBottom = cardPlacement === 'above';
  const arrowAtTop = cardPlacement === 'below';
  // ── THE TIP POINTS AT THE ELEMENT, NOT AT A GUESS ────────────────────────
  // `left` places the arrow's LEFT EDGE while its tip sits in the middle of it,
  // so forgetting the half-width left every arrow a full 11px to the RIGHT of
  // the element it was pointing at — the offset visible under the coins pill.
  // The clamp keeps the arrow inside the card's rounded corners.
  const ARROW_W = 22;
  const arrowLeft = Math.max(
    18,
    Math.min(centreX - cardLeft - ARROW_W / 2, cardWidth - ARROW_W - 18),
  );

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 999999, pointerEvents: 'none' }} dir="rtl">
      {/* Dim layer with a hole (SVG mask) */}
      {/* Purely visual: the dim layer and the spotlight never take a tap, so the
          highlighted control — and the whole app — stays usable while the
          tutorial is up. A coach mark that swallows the very button it points at
          is a dead end, and that is exactly how "פרסום" appeared to do nothing. */}
      <svg width="100%" height="100%" style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}>
        <defs>
          <mask id="jt-mask">
            <rect width="100%" height="100%" fill="white" />
            <rect x={spotLeft} y={spotTop} width={spotWidth} height={spotHeight} rx="16" fill="black" />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(0,0,0,0.72)" mask="url(#jt-mask)" />
      </svg>

      {/* Spotlight border (animated) */}
      <motion.div
        initial={false}
        animate={{ left: spotLeft, top: spotTop, width: spotWidth, height: spotHeight }}
        transition={{ type: 'spring', damping: 26, stiffness: 260 }}
        style={{
          position: 'fixed',
          borderRadius: 16,
          border: '3px solid #ffc107',
          boxShadow: '0 0 18px 3px rgba(255,193,7,0.7), 0 0 0 1px rgba(255,255,255,0.25) inset',
          pointerEvents: 'none',
          zIndex: 2,
        }}
      >
        {/* Pulsing ring */}
        <div style={{ position: 'absolute', inset: -3, borderRadius: 16, border: '2px solid rgba(255,193,7,0.4)', animation: 'jtPulse 1.6s ease-in-out infinite' }} />
      </motion.div>

      {/* Floating card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentStep.id}
          initial={{ opacity: 0, y: arrowAtBottom ? 14 : arrowAtTop ? -14 : 0, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.26, ease: [0.32, 0.72, 0, 1] }}
          style={{
            position: 'fixed',
            ...cardStyle,
            background: 'var(--brand-modal-bg, #ffffff)',
            borderRadius: 18,
            boxShadow: '0 12px 40px rgba(0,0,0,0.28), 0 2px 8px rgba(0,0,0,0.12)',
            padding: 18,
            pointerEvents: 'auto',
            zIndex: 3,
            boxSizing: 'border-box',
          }}
        >
          {/* Arrow pointing to target */}
          {arrowAtBottom && (
            <div style={{ position: 'absolute', bottom: -10, left: arrowLeft, width: 0, height: 0, borderLeft: '11px solid transparent', borderRight: '11px solid transparent', borderTop: '12px solid #ff9800' }} />
          )}
          {arrowAtTop && (
            <div style={{ position: 'absolute', top: -10, left: arrowLeft, width: 0, height: 0, borderLeft: '11px solid transparent', borderRight: '11px solid transparent', borderBottom: '12px solid #ff9800' }} />
          )}

          {/* Header: badge (right) + icon box (left) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--brand-modal-cta-bg, var(--brand-primary))', letterSpacing: 0.3 }}>
              {currentStep.badge}
            </span>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: '#e8f0fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Sparkles size={20} color="var(--brand-modal-cta-bg, var(--brand-primary))" strokeWidth={1.9} />
            </div>
          </div>

          {/* Main heading */}
          <h2 style={{ fontSize: 19, fontWeight: 900, color: 'var(--brand-modal-title, #0f1e40)', margin: '0 0 8px', lineHeight: 1.3, letterSpacing: -0.3, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon size={18} color="var(--brand-modal-cta-bg, var(--brand-primary))" strokeWidth={2} />
            {currentStep.title}
          </h2>

          {/* Body */}
          <p style={{ fontSize: 14, color: '#475569', lineHeight: 1.6, margin: '0 0 16px' }}>
            {currentStep.body}
          </p>

          {/* Progress dots */}
          <div style={{ display: 'flex', gap: 5, marginBottom: 14 }}>
            {steps.map((_, i) => (
              <div key={i} style={{ width: i === stepIdx ? 22 : 6, height: 6, borderRadius: 99, background: i === stepIdx ? 'var(--brand-modal-cta-bg, var(--brand-primary))' : i < stepIdx ? 'rgba(26,111,212,0.4)' : '#e2e8f0', transition: 'all 0.3s' }} />
            ))}
          </div>

          {/* Footer: back (small, right) + next (primary) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {stepIdx > 0 ? (
              <button onClick={back} style={{ width: 48, height: 46, borderRadius: 13, flexShrink: 0, background: '#f1f5f9', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ArrowLeft size={18} color="#475569" style={{ transform: 'scaleX(-1)' }} />
              </button>
            ) : (
              <div style={{ width: 48, height: 46, flexShrink: 0 }} />
            )}
            <button onClick={next} style={{ flex: 1, height: 46, borderRadius: 13, border: 'none', background: 'var(--brand-modal-cta-bg, #1456a3)', color: 'var(--brand-modal-cta-text, white)', fontWeight: 900, fontSize: 15, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxShadow: '0 4px 16px rgba(20,86,163,0.35)' }}>
              {isLast ? 'סיום' : 'הבא'}
              <ArrowLeft size={18} color="white" />
            </button>
            <button onClick={finish} style={{ height: 46, padding: '0 16px', borderRadius: 13, flexShrink: 0, background: 'transparent', border: '1px solid #e2e8f0', color: '#64748b', fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
              <X size={14} color="#94a3b8" /> דלג
            </button>
          </div>
        </motion.div>
      </AnimatePresence>

      <style>{`
        @keyframes jtPulse {
          0%, 100% { opacity: 0.5; transform: scale(1); }
          50% { opacity: 0.15; transform: scale(1.04); }
        }
      `}</style>
    </div>,
    document.body
  );
}