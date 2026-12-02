import { Fragment, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { BrandLogo } from '@/components/BrandIdentity';

/**
 * RadarField — the radar, with the real professionals on it.
 *
 * ── EVERY MATCHING PROFESSIONAL, NOT A SAMPLE ───────────────────────────────
 * The number under the radar counts every professional the existing matching
 * returns; the faces used to stop at eight, which made a community of fifty look
 * like a handful. Now the field fills every slot the geometry allows, across as
 * many rings as it takes, and rotates the rest through those slots — so the
 * whole pool is represented and the radar stays alive instead of going static.
 *
 * Nothing here changes who matches: the pool and the category comparison are the
 * existing ones (see useWorkerFaces). This only decides WHERE each face sits and
 * WHEN it appears.
 *
 * ── WHY IT STAYS CHEAP ──────────────────────────────────────────────────────
 * At most MAX_VISIBLE faces are on screen at once, images are lazy and decoded
 * off the main thread, and every animation is a transform or an opacity. The
 * rotation swaps one third of the slots at a time, so no frame ever rebuilds the
 * whole field.
 */
const AVATAR = 40;        // ~20% larger than the previous 34px
const MAX_VISIBLE = 24;   // what fits without crowding, on any ring count

function ringOf(n, r) {
  return Array.from({ length: n }, (_, i) => ({ a: -90 + (360 / n) * i, r }));
}

/**
 * Spread however many faces there are so a small pool never clusters on one
 * side and a full one never overlaps. Rings are filled from the inside out, and
 * each ring divides its own circumference evenly.
 */
function layout(count) {
  if (count <= 0) return [];
  if (count <= 12) return ringOf(count, 40);
  if (count <= 20) {
    const outer = Math.ceil(count / 2);
    return [...ringOf(count - outer, 29), ...ringOf(outer, 42)];
  }
  const inner = Math.max(5, Math.round(count * 0.2));
  const mid = Math.round(count * 0.33);
  const outer = count - inner - mid;
  return [...ringOf(inner, 23), ...ringOf(mid, 33), ...ringOf(outer, 43)];
}

export default function RadarField({ workers = [] }) {
  const [failed, setFailed] = useState({});
  const [pulses, setPulses] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [intro, setIntro] = useState(true);

  const pool = useMemo(
    () => workers.filter((w) => w.profile_photo && !failed[w.id]),
    [workers, failed],
  );

  const visible = Math.min(pool.length, MAX_VISIBLE);
  const slots = useMemo(() => layout(visible), [visible]);

  // One shift counter per slot: the rotation advances them a wave at a time.
  useEffect(() => { setShifts(new Array(slots.length).fill(0)); }, [slots.length]);

  // The reveal gets its own window; the rotation waits for it to finish so a
  // face is never swapped out before it has even appeared.
  useEffect(() => {
    const id = setTimeout(() => setIntro(false), 4200);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (pool.length <= slots.length) return;
    let iv;
    const start = setTimeout(() => {
      let wave = 0;
      iv = setInterval(() => {
        const phase = wave % 3;
        setShifts((prev) => prev.map((s, i) => (i % 3 === phase ? s + 1 : s)));
        wave += 1;
      }, 2300);
    }, 4200);
    return () => { clearTimeout(start); clearInterval(iv); };
  }, [pool.length, slots.length]);

  // Anonymous signals picked up between the faces — bounded, one-shot pings.
  useEffect(() => {
    const iv = setInterval(() => {
      setPulses((prev) => [...prev.slice(-2), {
        id: Date.now(),
        angle: Math.random() * 360,
        dist: 26 + Math.random() * 58,
      }]);
    }, 2400);
    return () => clearInterval(iv);
  }, []);

  const point = (slot) => ({
    x: 50 + slot.r * Math.cos((slot.a * Math.PI) / 180),
    y: 50 + slot.r * Math.sin((slot.a * Math.PI) / 180),
  });

  const faces = slots
    .map((slot, i) => (pool.length ? { slot, i, worker: pool[(i + (shifts[i] || 0)) % pool.length] } : null))
    .filter(Boolean);

  return (
    <div style={{
      position: 'relative',
      width: 'min(310px, 78vw)',
      aspectRatio: '1 / 1',
      margin: '0 auto',
      flexShrink: 0,
    }}>
      {/* The rings that arrive from the celebration screen: they start at the
          character's own size and open out into the radar. */}
      {[0, 1].map((i) => (
        <motion.div
          key={`open-${i}`}
          initial={{ scale: 0.34, opacity: 0.5 }}
          animate={{ scale: 1.18, opacity: 0 }}
          transition={{ duration: 1, delay: i * 0.13, ease: 'easeOut' }}
          style={{
            position: 'absolute', inset: 0, borderRadius: '50%',
            border: `1.5px solid ${i === 0 ? 'rgba(251,191,36,.5)' : 'rgba(96,165,250,.4)'}`,
            pointerEvents: 'none',
          }}
        />
      ))}

      {/* The radar's own rings */}
      {[100, 84, 68, 52, 36].map((size, i) => (
        <div key={size} style={{
          position: 'absolute', inset: `${(100 - size) / 2}%`, borderRadius: '50%',
          border: `1px solid rgba(99,179,237,${0.07 + i * 0.035})`,
          animation: `lsoRadarBreathe ${2.6 + i * 0.35}s ease-in-out infinite`,
          animationDelay: `${i * 0.26}s`,
          pointerEvents: 'none',
        }} />
      ))}

      {/* Sweep */}
      <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', overflow: 'hidden', pointerEvents: 'none' }}>
        <div style={{
          position: 'absolute', inset: 0, borderRadius: '50%',
          background: 'conic-gradient(from 0deg, transparent 72%, rgba(99,179,237,.09) 86%, rgba(99,179,237,.3) 100%)',
          animation: 'lsoRadarSpin 3.6s linear infinite',
          willChange: 'transform',
        }} />
      </div>

      {/* Crosshair */}
      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.06, pointerEvents: 'none' }}>
        <line x1="50%" y1="0" x2="50%" y2="100%" stroke="#63b3ed" strokeWidth="1" />
        <line x1="0" y1="50%" x2="100%" y2="50%" stroke="#63b3ed" strokeWidth="1" />
      </svg>

      {/* Connection lines — only from the outermost ring, so the field reads as
          a network rather than a spider web. */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      >
        {faces.filter(({ slot }) => slot.r >= 40).map(({ slot, i, worker }) => {
          const { x, y } = point(slot);
          return (
            <motion.line
              key={`line-${i}-${worker.id}`}
              x1="50" y1="50" x2={x} y2={y}
              stroke="rgba(96,165,250,.3)"
              strokeWidth="0.3"
              strokeLinecap="round"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: intro ? 0.5 + i * 0.1 : 0 }}
            />
          );
        })}
      </svg>

      {faces.map(({ slot, i, worker }) => {
        const { x, y } = point(slot);
        const delay = intro ? 0.5 + i * 0.1 : 0;
        return (
          <Fragment key={`${i}-${worker.id}`}>
            {/* The ping that announces the face */}
            <div style={{
              position: 'absolute', left: `${x}%`, top: `${y}%`,
              width: AVATAR, height: AVATAR, marginLeft: -AVATAR / 2, marginTop: -AVATAR / 2,
              borderRadius: '50%', border: '1.5px solid rgba(74,222,128,.7)',
              opacity: 0, pointerEvents: 'none',
              animation: `lsoAvatarPing 1.4s ${delay}s ease-out 1 forwards`,
            }} />

            {/* The face. The wrapper owns the centring transform so the motion
                element can animate its own scale without fighting it. */}
            <div style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, transform: 'translate(-50%,-50%)' }}>
              <motion.div
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay, type: 'spring', damping: 13, stiffness: 230 }}
                style={{
                  width: AVATAR, height: AVATAR, borderRadius: '50%',
                  overflow: 'hidden',
                  background: 'rgba(15,32,66,.9)',
                  border: '2px solid rgba(251,191,36,.8)',
                  boxShadow: '0 3px 12px rgba(0,0,0,.45), 0 0 10px rgba(251,191,36,.16)',
                }}
              >
                <img
                  src={worker.profile_photo}
                  alt=""
                  width={AVATAR}
                  height={AVATAR}
                  loading="lazy"
                  decoding="async"
                  onError={() => setFailed((prev) => ({ ...prev, [worker.id]: true }))}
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
        width: 46, height: 46, borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{
          position: 'absolute', inset: -7, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(251,191,36,.32) 0%, transparent 70%)',
          animation: 'lsoRadarBreathe 2.4s ease-in-out infinite',
        }} />
        <div style={{
          width: 38, height: 38, borderRadius: '50%', overflow: 'hidden',
          border: '2px solid rgba(251,191,36,.9)',
          boxShadow: '0 0 16px rgba(251,191,36,.45)',
          position: 'relative',
        }}>
          <BrandLogo size={38} radius={19} />
        </div>
      </div>
    </div>
  );
}