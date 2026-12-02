import { Fragment, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { BrandLogo } from '@/components/BrandIdentity';

/**
 * RadarField — the radar, with the real professionals on it.
 *
 * ── WHY FACES ───────────────────────────────────────────────────────────────
 * A radar of anonymous dots answers "is something happening". The publisher's
 * real question is "are there PEOPLE who will answer this", and a photo answers
 * it in a way no counter can. Every face here is a registered professional whose
 * own profile lists this trade, read from the same public pool the publish form
 * uses — nothing invented, and fewer faces (never placeholders) when fewer
 * people have uploaded one.
 *
 * ── WHY IT STAYS CHEAP ──────────────────────────────────────────────────────
 * The sweep is one rotating conic gradient (transform only), the faces fade in
 * once with a transform pop, and the connection lines are static SVG that fades
 * in with its face. Nothing loops except the sweep and the two breathing rings,
 * so the scene holds its frame rate on a weak Android device.
 */
const SLOTS = [
  { a: 202, r: 41 }, { a: 338, r: 40 }, { a: 148, r: 40 }, { a: 24, r: 41 },
  { a: 100, r: 32 }, { a: 252, r: 32 }, { a: 294, r: 33 }, { a: 62, r: 33 },
];

const AVATAR = 34;

export default function RadarField({ workers = [] }) {
  const [failed, setFailed] = useState({});
  const [pulses, setPulses] = useState([]);

  // The anonymous "a signal was picked up" dots that keep the field alive
  // between the faces. Bounded to the last few so nothing accumulates.
  useEffect(() => {
    const iv = setInterval(() => {
      setPulses((prev) => [...prev.slice(-4), {
        id: Date.now(),
        angle: Math.random() * 360,
        dist: 30 + Math.random() * 54,
      }]);
    }, 2300);
    return () => clearInterval(iv);
  }, []);

  const faces = workers.filter((w) => w.profile_photo && !failed[w.id]).slice(0, SLOTS.length);

  const point = (slot) => ({
    x: 50 + slot.r * Math.cos((slot.a * Math.PI) / 180),
    y: 50 + slot.r * Math.sin((slot.a * Math.PI) / 180),
  });

  return (
    <div style={{
      position: 'relative',
      width: 'min(268px, 64vw)',
      aspectRatio: '1 / 1',
      margin: '0 auto',
      flexShrink: 0,
    }}>
      {/* The rings that arrive from the celebration screen: they start at the
          character's own size and open out into the radar. */}
      {[0, 1].map((i) => (
        <motion.div
          key={`open-${i}`}
          initial={{ scale: 0.42, opacity: 0.55 }}
          animate={{ scale: 1.22, opacity: 0 }}
          transition={{ duration: 0.95, delay: i * 0.13, ease: 'easeOut' }}
          style={{
            position: 'absolute', inset: 0, borderRadius: '50%',
            border: `1.5px solid ${i === 0 ? 'rgba(251,191,36,.55)' : 'rgba(96,165,250,.45)'}`,
            pointerEvents: 'none',
          }}
        />
      ))}

      {/* The radar's own rings */}
      {[100, 77, 55, 34].map((size, i) => (
        <div key={size} style={{
          position: 'absolute', inset: `${(100 - size) / 2}%`, borderRadius: '50%',
          border: `1px solid rgba(99,179,237,${0.09 + i * 0.045})`,
          animation: `lsoRadarBreathe ${2.6 + i * 0.4}s ease-in-out infinite`,
          animationDelay: `${i * 0.3}s`,
          pointerEvents: 'none',
        }} />
      ))}

      {/* Sweep */}
      <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', overflow: 'hidden', pointerEvents: 'none' }}>
        <div style={{
          position: 'absolute', inset: 0, borderRadius: '50%',
          background: 'conic-gradient(from 0deg, transparent 72%, rgba(99,179,237,.10) 86%, rgba(99,179,237,.34) 100%)',
          animation: 'lsoRadarSpin 3.4s linear infinite',
          willChange: 'transform',
        }} />
      </div>

      {/* Crosshair */}
      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.07, pointerEvents: 'none' }}>
        <line x1="50%" y1="0" x2="50%" y2="100%" stroke="#63b3ed" strokeWidth="1" />
        <line x1="0" y1="50%" x2="100%" y2="50%" stroke="#63b3ed" strokeWidth="1" />
      </svg>

      {/* Connection lines, then the faces they lead to */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      >
        {faces.map((w, i) => {
          const { x, y } = point(SLOTS[i]);
          return (
            <motion.line
              key={`line-${w.id}`}
              x1="50" y1="50" x2={x} y2={y}
              stroke="rgba(96,165,250,.34)"
              strokeWidth="0.35"
              strokeLinecap="round"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.45, delay: 0.75 + i * 0.34 }}
            />
          );
        })}
      </svg>

      {faces.map((w, i) => {
        const { x, y } = point(SLOTS[i]);
        const delay = 0.8 + i * 0.34;
        return (
          <Fragment key={w.id}>
            {/* The ping that announces the face */}
            <div style={{
              position: 'absolute', left: `${x}%`, top: `${y}%`,
              width: AVATAR, height: AVATAR, marginLeft: -AVATAR / 2, marginTop: -AVATAR / 2,
              borderRadius: '50%', border: '1.5px solid rgba(74,222,128,.8)',
              opacity: 0, pointerEvents: 'none',
              animation: `lsoAvatarPing 1.5s ${delay}s ease-out 1 forwards`,
            }} />

            {/* The face itself. The wrapper carries the centring transform so the
                motion element can own its own scale without fighting it. */}
            <div style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, transform: 'translate(-50%,-50%)' }}>
              <motion.div
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay, type: 'spring', damping: 12, stiffness: 210 }}
                style={{
                  width: AVATAR, height: AVATAR, borderRadius: '50%',
                  overflow: 'hidden',
                  background: 'rgba(15,32,66,.9)',
                  border: '2px solid rgba(251,191,36,.85)',
                  boxShadow: '0 3px 12px rgba(0,0,0,.45), 0 0 12px rgba(251,191,36,.18)',
                }}
              >
                <img
                  src={w.profile_photo}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onError={() => setFailed((prev) => ({ ...prev, [w.id]: true }))}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </motion.div>
            </div>
          </Fragment>
        );
      })}

      {/* Signals picked up between the faces */}
      {pulses.map((p) => {
        const x = 50 + p.dist * Math.cos((p.angle * Math.PI) / 180);
        const y = 50 + p.dist * Math.sin((p.angle * Math.PI) / 180);
        return (
          <div key={p.id} style={{
            position: 'absolute', left: `${x}%`, top: `${y}%`, transform: 'translate(-50%,-50%)',
            width: 7, height: 7, borderRadius: '50%', background: '#4ade80',
            boxShadow: '0 0 8px #4ade80',
            animation: 'lsoWorkerPing 1.5s ease-out forwards',
            pointerEvents: 'none',
          }} />
        );
      })}

      {/* The centre: the same character the celebration ended on, so the rings
          read as coming from it rather than from an empty middle. */}
      <div style={{
        position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)',
        width: 44, height: 44, borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{
          position: 'absolute', inset: -6, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(251,191,36,.35) 0%, transparent 70%)',
          animation: 'lsoRadarBreathe 2.4s ease-in-out infinite',
        }} />
        <div style={{
          width: 34, height: 34, borderRadius: '50%', overflow: 'hidden',
          border: '2px solid rgba(251,191,36,.9)',
          boxShadow: '0 0 16px rgba(251,191,36,.45)',
          position: 'relative',
        }}>
          <BrandLogo size={34} radius={17} />
        </div>
      </div>
    </div>
  );
}