/**
 * LiveSearchOverlay — the post-publish experience, as ONE continuous scene.
 *
 * ── WHAT CHANGED, AND WHAT DELIBERATELY DID NOT ────────────────────────────
 * This used to be two screens that the publisher had to join by pressing a
 * button. It is now one scene: the background, the stars and the character are
 * owned here and never unmount, so the hand-over from "your task is live" to
 * the radar has nothing to reload, nothing to flash and no white frame. The
 * character's rings open out and become the radar, and the confirmation gives
 * way on its own after ~2 seconds.
 *
 * The button it replaced did exactly ONE thing — move to the next step. Nothing
 * else in the publish flow was attached to it: the task is created before this
 * overlay is ever mounted, and the notifications, exposure and matching are all
 * server-side. So the automatic advance fires the same single state change, once
 * (guarded by a ref), and no event can be doubled.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useLanguage } from '@/lib/LanguageContext';
import CelebrationScreen from '@/components/liveSearch/CelebrationScreen';
import RadarScreen from '@/components/liveSearch/RadarScreen';
import { injectLiveSearchCSS } from '@/components/liveSearch/styles';

// The success message lands at ~1.65s and is then held for ~2s.
const CELEBRATION_HOLD_MS = 3600;

const STAR_COUNT = 26;

export default function LiveSearchOverlay({
  taskId, taskTitle, taskPrice, taskCategory, taskLocation, onDismiss,
}) {
  const [step, setStep] = useState('celebration');
  const { isRTL } = useLanguage();
  const advancedRef = useRef(false);

  // Generated once: the star field used to be re-randomised on every render,
  // which made the background twitch and cost work for no visual gain.
  const stars = useMemo(
    () => Array.from({ length: STAR_COUNT }).map(() => ({
      left: `${Math.random() * 100}%`,
      top: `${Math.random() * 100}%`,
      size: 1.5 + Math.random() * 2,
      duration: 1.5 + Math.random() * 3,
      delay: Math.random() * 3,
    })),
    [],
  );

  useEffect(() => {
    injectLiveSearchCSS();

    // ONE trigger, fired once. This is the same transition the removed button
    // performed — no other action was ever bound to it.
    const id = setTimeout(() => {
      if (advancedRef.current) return;
      advancedRef.current = true;
      setStep('scanner');
    }, CELEBRATION_HOLD_MS);

    return () => clearTimeout(id);
  }, []);

  return createPortal(
    <div
      dir={isRTL ? 'rtl' : 'ltr'}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999998,
        background: 'linear-gradient(160deg, var(--brand-hero-bg, #05112e) 0%, var(--brand-hero-bg, #0a1f4e) 58%, var(--brand-hero-bg, #0d2a60) 100%)',
        overflow: 'hidden',
        paddingTop: 'max(18px, env(safe-area-inset-top))',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {/* The background both screens stand on. It belongs to this layer, so it
          is never part of a transition and can never blink. */}
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
        {stars.map((s, i) => (
          <div key={i} style={{
            position: 'absolute', left: s.left, top: s.top,
            width: s.size, height: s.size, borderRadius: '50%',
            background: 'var(--brand-primary, #60a5fa)',
            animation: `lsoStarTwinkle ${s.duration}s ease-in-out infinite`,
            animationDelay: `${s.delay}s`,
          }} />
        ))}
        {/* The wide rings behind the whole scene — they read on both screens,
            which is what makes the two feel like one place. */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {[1, 0.72, 0.48].map((r, i) => (
            <div key={i} style={{
              position: 'absolute',
              width: `${r * 330}px`, height: `${r * 330}px`,
              borderRadius: '50%',
              border: `1px solid rgba(96,165,250,${0.06 + i * 0.035})`,
              animation: `lsoPulse ${2.6 + i * 0.5}s ease-in-out infinite`,
              animationDelay: `${i * 0.3}s`,
            }} />
          ))}
        </div>
      </div>

      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <AnimatePresence initial={false}>
          {step === 'celebration' ? (
            <motion.div
              key="celebration"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 0.985 }}
              transition={{ duration: 0.3, ease: 'easeInOut' }}
              style={{ position: 'absolute', inset: 0, display: 'flex' }}
            >
              <CelebrationScreen
                taskTitle={taskTitle}
                taskPrice={taskPrice}
                taskLocation={taskLocation}
              />
            </motion.div>
          ) : (
            <motion.div
              key="scanner"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.42, ease: 'easeOut' }}
              style={{ position: 'absolute', inset: 0, display: 'flex' }}
            >
              <RadarScreen
                taskId={taskId}
                taskTitle={taskTitle}
                taskPrice={taskPrice}
                taskCategory={taskCategory}
                onNavigate={onDismiss}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>,
    document.body,
  );
}