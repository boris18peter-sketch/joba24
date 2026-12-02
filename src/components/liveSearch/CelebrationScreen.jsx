import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check } from 'lucide-react';
import { BrandLogo } from '@/components/BrandIdentity';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * CelebrationScreen — the "your task is live" moment.
 *
 * It is the first half of ONE scene, not a screen of its own: the background,
 * the stars and the character belong to the shell above it, so the hand-over to
 * the radar cannot flash or reload anything.
 *
 * There is deliberately no button. The step advances on its own (see the shell)
 * — the publisher has already done their part, and being asked to confirm the
 * success of something that already succeeded was the friction this replaces.
 */
const STATUS_KEYS = [
  'lso_status_signaling',
  'lso_status_scanning',
  'lso_status_matching',
  'lso_status_boosting',
  'lso_status_spreading',
  'lso_status_expanding',
];

function RotatingStatusMsgs() {
  const { t } = useLanguage();
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setIdx((i) => (i + 1) % STATUS_KEYS.length), 2600);
    return () => clearInterval(iv);
  }, []);
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, height: 18 }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#4ade80', display: 'inline-block', animation: 'lsoBlink 1.2s .1s infinite', flexShrink: 0 }} />
      <AnimatePresence mode="wait">
        <motion.span
          key={idx}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.25 }}
          style={{ fontSize: 12.5, color: 'rgba(255,255,255,.6)', fontWeight: 600 }}
        >
          {t(STATUS_KEYS[idx])}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

const MAP_H = 112;

export default function CelebrationScreen({ taskTitle, taskPrice, taskLocation }) {
  const { t } = useLanguage();
  const [phase, setPhase] = useState('idle');
  // idle → enter → descend → land → slam → reveal
  const [showMap, setShowMap] = useState(false);
  const [showFlag, setShowFlag] = useState(false);
  const [shakeActive, setShakeActive] = useState(false);
  const [showParticles, setShowParticles] = useState(false);
  const [showShockwave, setShowShockwave] = useState(false);
  const [waveKey, setWaveKey] = useState(0);

  // The landing is compressed so the success state is on screen within ~1.6s
  // and then gets its full ~2s of quiet before the scene moves on. Every step
  // is a timer on the presentation only — the task was published before this
  // component ever mounted.
  useEffect(() => {
    try { navigator.vibrate?.(30); } catch (_) {}

    const T = [];
    const s = (fn, ms) => { const id = setTimeout(fn, ms); T.push(id); };

    setPhase('enter');
    s(() => setPhase('descend'), 380);
    s(() => setShowMap(true), 720);
    s(() => setPhase('land'), 1040);
    s(() => {
      setPhase('slam');
      setShowFlag(true);
      setShakeActive(true);
      setShowShockwave(true);
      setWaveKey((k) => k + 1);
      try { navigator.vibrate?.([160, 20, 80, 15, 50]); } catch (_) {}
    }, 1280);
    s(() => setShowParticles(true), 1360);
    s(() => setShakeActive(false), 1620);
    s(() => setShowParticles(false), 2700);
    s(() => setPhase('reveal'), 1650);

    return () => T.forEach(clearTimeout);
  }, []);

  const landed = phase === 'land' || phase === 'slam' || phase === 'reveal';

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', overflowY: 'auto', overscrollBehavior: 'contain' }}>
      <div style={{
        margin: 'auto', width: '100%', maxWidth: 420,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18,
        padding: '10px 22px 14px',
      }}>

        {/* ── Scene: the character and the map, one composite ── */}
        <div style={{
          position: 'relative',
          animation: shakeActive ? 'lsoShake 0.38s ease' : 'none',
          display: 'flex', flexDirection: 'column', alignItems: 'center',
        }}>
          {/* Character */}
          <motion.div
            animate={{ y: landed ? 44 : 0 }}
            transition={
              phase === 'descend' ? { type: 'spring', damping: 6.5, stiffness: 70 }
                : landed ? { type: 'spring', damping: 7, stiffness: 280 }
                : { duration: 0 }
            }
            style={{ position: 'relative', zIndex: 15, display: 'flex', justifyContent: 'center' }}
          >
            {/* Descent trail */}
            {phase === 'descend' && (
              <motion.div
                initial={{ scaleY: 0.1, opacity: 0.9 }}
                animate={{ scaleY: [0.3, 1, 0], opacity: [0.8, 0.5, 0] }}
                transition={{ duration: 0.55, repeat: 1 }}
                style={{
                  position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)',
                  width: 5, height: 46, originY: 0,
                  background: 'linear-gradient(to bottom, rgba(251,191,36,.8), transparent)',
                  borderRadius: 3, pointerEvents: 'none',
                }}
              />
            )}

            {/* The two rings that will grow into the radar */}
            {phase !== 'descend' && (
              <div style={{
                position: 'absolute', inset: -17, borderRadius: '50%',
                border: '1.5px dashed rgba(251,191,36,.45)',
                animation: 'lsoOrbit1 3s linear infinite', pointerEvents: 'none',
              }}>
                <div style={{ position: 'absolute', top: -5, left: '50%', transform: 'translateX(-50%)', width: 9, height: 9, borderRadius: '50%', background: '#fbbf24', boxShadow: '0 0 8px #fbbf24' }} />
              </div>
            )}
            {phase !== 'descend' && (
              <div style={{
                position: 'absolute', inset: -27, borderRadius: '50%',
                border: '1px solid rgba(96,165,250,.28)',
                animation: 'lsoOrbit2 2s linear infinite', pointerEvents: 'none',
              }}>
                <div style={{ position: 'absolute', bottom: -4, left: '50%', transform: 'translateX(-50%)', width: 6, height: 6, borderRadius: '50%', background: 'var(--brand-primary, #60a5fa)', boxShadow: '0 0 7px var(--brand-primary, #60a5fa)' }} />
              </div>
            )}

            {/* Glow */}
            <motion.div
              animate={{ scale: [1, 1.28, 1], opacity: [0.32, 0.55, 0.32] }}
              transition={{ duration: 1.6, repeat: Infinity }}
              style={{
                position: 'absolute', width: 98, height: 98, borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(251,191,36,.3) 0%, transparent 70%)',
                top: '50%', left: '50%', transform: 'translate(-50%,-50%)', pointerEvents: 'none',
              }}
            />

            {/* The Joba24 character */}
            <motion.div
              initial={{ scale: 0, rotate: -18 }}
              animate={
                phase === 'enter' ? { scale: [0, 1.3, 1], rotate: [-18, 5, 0] }
                  : (phase === 'land' || phase === 'slam') ? { scale: [1, 1.25, 0.9, 1.04, 1] }
                  : { scale: 1 }
              }
              transition={{ type: 'spring', damping: 7, stiffness: 140 }}
              style={{
                width: 88, height: 88, borderRadius: '50%', overflow: 'hidden',
                border: '2.5px solid #fbbf24',
                boxShadow: '0 0 0 4px rgba(251,191,36,.22), 0 0 28px rgba(251,191,36,.5)',
                animation: phase === 'reveal' ? 'lsoLogoFloat 2.2s ease-in-out infinite' : 'none',
                position: 'relative',
              }}
            >
              <BrandLogo size={88} radius={44} />
            </motion.div>

            {/* Success check — the quiet "done" on top of the celebration */}
            <AnimatePresence>
              {phase === 'reveal' && (
                <motion.div
                  key="check"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', damping: 9, stiffness: 300 }}
                  style={{
                    position: 'absolute', bottom: 2, insetInlineEnd: -4,
                    width: 30, height: 30, borderRadius: '50%',
                    background: 'linear-gradient(135deg,#34d399,#059669)',
                    border: '2.5px solid #061634',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    zIndex: 25, boxShadow: '0 4px 14px rgba(5,150,105,.45)',
                  }}
                >
                  <Check size={16} color="#ffffff" strokeWidth={3.5} />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Flag */}
            <AnimatePresence>
              {showFlag && (
                <motion.div
                  key="flag"
                  initial={{ scale: 0, y: 18, rotate: -50, opacity: 0 }}
                  animate={{ scale: [0, 1.4, 1], y: [18, -10, 0], rotate: [-50, 7, 0], opacity: 1 }}
                  transition={{ type: 'spring', damping: 6, stiffness: 260 }}
                  style={{ position: 'absolute', top: -12, insetInlineStart: -10, fontSize: 28, filter: 'drop-shadow(0 0 10px rgba(251,191,36,.7))', zIndex: 20 }}
                >
                  🚩
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Map */}
          <AnimatePresence>
            {showMap && (
              <motion.div
                key="map"
                initial={{ scale: 0.5, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                transition={{ type: 'spring', damping: 14, stiffness: 150 }}
                style={{
                  width: 216, height: MAP_H, borderRadius: 18,
                  background: 'linear-gradient(145deg, #071a42, #0d2860)',
                  border: '2px solid #fbbf24',
                  boxShadow: '0 0 0 3px rgba(251,191,36,.15), 0 12px 36px rgba(0,0,0,.55)',
                  overflow: 'hidden', position: 'relative', zIndex: 10, marginTop: -8,
                }}
              >
                <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.12 }}>
                  {[22, 44, 66, 88].map((y) => <line key={y} x1="0" y1={y} x2="216" y2={y} stroke="var(--brand-primary, #60a5fa)" strokeWidth="1" />)}
                  {[25, 50, 75, 100, 125, 150, 175, 200].map((x) => <line key={x} x1={x} y1="0" x2={x} y2={MAP_H} stroke="var(--brand-primary, #60a5fa)" strokeWidth="1" />)}
                </svg>
                <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.42 }}>
                  <path d="M0 56 Q54 44 108 56 Q162 68 216 56" stroke="#4ade80" strokeWidth="7" fill="none" strokeLinecap="round" />
                  <path d="M108 0 Q104 28 108 56 Q112 84 108 112" stroke="#4ade80" strokeWidth="5" fill="none" strokeLinecap="round" />
                  <path d="M0 83 Q64 74 136 83 Q178 89 216 81" stroke="#34d399" strokeWidth="3" fill="none" strokeLinecap="round" />
                </svg>
                <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.2 }}>
                  <rect x="14" y="8" width="46" height="26" rx="4" fill="#4ade80" />
                  <rect x="80" y="12" width="34" height="22" rx="4" fill="#34d399" />
                  <rect x="138" y="6" width="56" height="32" rx="4" fill="#4ade80" />
                  <rect x="12" y="66" width="60" height="28" rx="4" fill="#34d399" />
                  <rect x="138" y="68" width="60" height="26" rx="4" fill="#4ade80" />
                </svg>

                <motion.div
                  animate={{ scale: [1, 1.8, 1], opacity: [0.5, 0.1, 0.5] }}
                  transition={{ duration: 1.4, repeat: Infinity }}
                  style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 30, height: 30, borderRadius: '50%', background: 'rgba(251,191,36,.28)', border: '1.5px solid rgba(251,191,36,.5)' }}
                />
                <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 10, height: 10, borderRadius: '50%', background: '#fbbf24', boxShadow: '0 0 12px #fbbf24' }} />

                {taskLocation && (
                  <div style={{
                    position: 'absolute', bottom: 0, left: 0, right: 0, textAlign: 'center',
                    fontSize: 10, fontWeight: 800, color: '#fbbf24',
                    background: 'rgba(5,17,46,.72)', padding: '3px 8px',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    📍 {taskLocation}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Shockwave on the slam */}
          <AnimatePresence>
            {showShockwave && (
              <motion.div
                key={waveKey}
                initial={{ scale: 0.15, opacity: 1 }}
                animate={{ scale: 5.2, opacity: 0 }}
                transition={{ duration: 0.7, ease: 'easeOut' }}
                style={{
                  position: 'absolute', top: 88, left: '50%', transform: 'translateX(-50%)',
                  width: 90, height: 90, borderRadius: '50%',
                  border: '2.5px solid rgba(251,191,36,.85)', pointerEvents: 'none', zIndex: 8,
                }}
              />
            )}
          </AnimatePresence>

          {/* Particles */}
          {showParticles && (
            <div style={{ position: 'absolute', top: 88, left: '50%', transform: 'translateX(-50%)', zIndex: 30 }}>
              {Array.from({ length: 26 }).map((_, i) => {
                const angle = (i / 26) * 360;
                const dist = 40 + Math.random() * 74;
                const tx = Math.cos((angle * Math.PI) / 180) * dist;
                const ty = Math.sin((angle * Math.PI) / 180) * dist * 0.7 - 20;
                const colors = ['#fbbf24', '#f59e0b', 'var(--brand-primary, #60a5fa)', '#4ade80', '#a855f7', '#fde68a'];
                const color = colors[i % colors.length];
                const isCoin = i < 12;
                const size = isCoin ? 13 + Math.random() * 5 : 5 + Math.random() * 5;
                return (
                  <motion.div
                    key={i}
                    initial={{ x: 0, y: 0, scale: 0.2, opacity: 1 }}
                    animate={{ x: tx, y: [ty * 0.3, ty + dist], scale: [1.2, 0.4], opacity: [1, 1, 0], rotate: Math.random() * 720 }}
                    transition={{ duration: 1 + Math.random() * 0.45, delay: Math.random() * 0.1 }}
                    style={{
                      position: 'absolute', width: size, height: size,
                      borderRadius: isCoin ? '50%' : 2,
                      background: isCoin ? `radial-gradient(circle at 35% 35%, #fde68a, ${color})` : color,
                      top: 0, left: 0,
                    }}
                  />
                );
              })}
            </div>
          )}

          {/* Dust puff */}
          <AnimatePresence>
            {(phase === 'land' || phase === 'slam') && (
              <motion.div
                key="dust"
                initial={{ scaleX: 0.1, opacity: 0.85 }}
                animate={{ scaleX: [0.1, 3.2, 4], opacity: [0.85, 0.45, 0] }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                style={{
                  position: 'absolute', top: 84, left: '50%', transform: 'translateX(-50%)',
                  width: 140, height: 16, borderRadius: '50%',
                  background: 'radial-gradient(ellipse, rgba(251,191,36,.4) 0%, transparent 70%)',
                  pointerEvents: 'none',
                }}
              />
            )}
          </AnimatePresence>
        </div>

        {/* ── The message ── */}
        <AnimatePresence>
          {phase === 'reveal' && (
            <motion.div
              key="text"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', damping: 15, stiffness: 170 }}
              style={{ textAlign: 'center', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 9 }}
            >
              <div style={{
                fontSize: 26, fontWeight: 900, color: 'var(--brand-hero-text, #ffffff)',
                letterSpacing: -0.5, lineHeight: 1.2,
                textShadow: '0 0 24px rgba(251,191,36,.5)',
              }}>
                {t('lso_task_airborne')}
              </div>

              {(taskTitle || taskPrice) && (
                <div style={{
                  background: 'rgba(96,165,250,.1)', border: '1px solid rgba(96,165,250,.25)',
                  borderRadius: 12, padding: '7px 16px',
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  fontSize: 14, color: 'rgba(255,255,255,.88)', fontWeight: 700,
                  maxWidth: 300,
                }}>
                  {taskTitle && (
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>
                      "{taskTitle}"
                    </span>
                  )}
                  {taskPrice ? (
                    <span style={{ color: '#4ade80', fontWeight: 900, flexShrink: 0 }}>₪{taskPrice}</span>
                  ) : null}
                </div>
              )}

              <div style={{ fontSize: 14, color: 'rgba(255,255,255,.72)', fontWeight: 600, lineHeight: 1.5, maxWidth: 300 }}>
                {t('lso_success_subtitle')}
              </div>

              <RotatingStatusMsgs />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}