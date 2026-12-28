import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { calculateTrustScore, getTrustLevel, getCompletedCount, getTrustLevelLabel, hasIdentityVerification } from '@/lib/trustScore';
import { isUserVerified } from '@/lib/utils';
import { Star, X, Shield, Briefcase, TrendingUp } from 'lucide-react';
import VerifyModal from '@/components/VerifyModal';
import HomeCtaBanner from '@/components/HomeCtaBanner';
import { useLanguage } from '@/lib/LanguageContext';

// One clean metric row for the trust breakdown.
//
// Every row wears the SAME colour — the colour of the score itself. Each metric
// used to carry its own accent (green identity, amber rating, purple experience)
// on top of a separate green "completed" state, so one popup showed four
// unrelated colours and the eye had no way to tell which of them mattered. One
// colour for the whole breakdown is what makes it read as ONE score.
function MetricRow({ icon, label, points, max, color, status, done }) {
  const pct = Math.round((points / max) * 100);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '4px 0' }}>
      <div style={{
        width: 34, height: 34, borderRadius: 10,
        background: `${color}14`,
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}>
        {icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-1)' }}>{label}</span>
          <span style={{ fontSize: 12, fontWeight: 800, color }}>{points}/{max}{done ? ' ✓' : ''}</span>
        </div>
        <div style={{ height: 6, background: 'var(--surface-3)', borderRadius: 99, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 99, transition: 'width 0.5s ease' }} />
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 4, lineHeight: 1.4 }}>{status}</div>
      </div>
    </div>
  );
}

function NextStep({ user, completedCount, trustScore, onVerify, color }) {
  const { t } = useLanguage();
  const verified = isUserVerified(user);
  const tasksToMax = Math.max(0, 20 - completedCount);

  // ── THE UNVERIFIED STEP IS THE APP'S OWN BANNER ────────────────────────────
  // The same green-check banner the feed and the profile show: same mark, same
  // copy, same tap target. This sheet used to draw a look-alike card of its own,
  // so the badge promised here was not the badge the app actually shows.
  if (!verified) {
    return (
      <div style={{ marginTop: 14 }}>
        <HomeCtaBanner
          theme="green"
          iconType="verify"
          label={t('tc_verify_identity')}
          sublabel={t('tc_verify_desc')}
          onClick={onVerify}
        />
      </div>
    );
  }

  let step = null;
  if (tasksToMax > 0) {
    step = {
      icon: <Briefcase size={15} color="#059669" />,
      title: t('tc_do_more_tasks', { n: tasksToMax }),
      desc: t('tc_task_points'),
      color: '#059669',
    };
  } else {
    step = {
      icon: <TrendingUp size={15} color="#059669" />,
      title: t('tc_max_score'),
      desc: t('tc_keep_going'),
      color: '#059669',
    };
  }

  return (
    <div
      onClick={step.cta}
      style={{
        marginTop: 14,
        display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 14,
        background: step.color + '12', border: `1px solid ${step.color}30`,
        cursor: step.cta ? 'pointer' : 'default',
      }}
    >
      <div style={{ width: 30, height: 30, borderRadius: 9, background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {step.icon}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: step.color }}>{step.title}</div>
        <div style={{ fontSize: 11, color: 'var(--text-2)', marginTop: 1, lineHeight: 1.4 }}>{step.desc}</div>
      </div>
      {step.ctaLabel && (
        <span style={{ fontSize: 11, fontWeight: 800, color: step.color, background: 'white', padding: '4px 10px', borderRadius: 8, border: `1px solid ${step.color}30`, flexShrink: 0 }}>{step.ctaLabel}</span>
      )}
    </div>
  );
}

function DetailsPopup({ user, reviews, tasks, trustScore, trustLevel, mainColor, onClose, isPublic }) {
  const { t, isRTL } = useLanguage();
  const [showVerify, setShowVerify] = useState(false);
  const completedCount = getCompletedCount(tasks, user);
  // The SAME fact the meter scores (see trustScore.js): the breakdown row must
  // never award 40 points the percentage above it did not count.
  const verified = hasIdentityVerification(user);

  // Prefer the denormalized rating, but fall back to the actual reviews so the
  // breakdown matches the meter even when the User fields are stale/wiped.
  let rating = user?.rating;
  if ((!rating || rating <= 0) && Array.isArray(reviews) && reviews.length > 0) {
    const valid = reviews.map(r => r.rating).filter(r => typeof r === 'number' && r > 0);
    if (valid.length) rating = valid.reduce((a, b) => a + b, 0) / valid.length;
  }
  rating = rating || 0;
  const ratingCount = user?.rating_count || (Array.isArray(reviews) ? reviews.length : 0);
  // Same rule as the score itself (see trustScore.js): a positive rating counts.
  const ratingPoints = rating > 0 ? Math.round((rating / 5) * 30) : 0;
  const taskPoints = Math.min(Math.round(completedCount * 1.5), 30);

  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(10,20,50,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', animation: 'tcFadeIn 0.18s ease' }}>
      <style>{`
        @keyframes tcSlideUp { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes tcFadeIn { from { opacity: 0; } to { opacity: 1; } }
      `}</style>
      <div
        dir={isRTL ? 'rtl' : 'ltr'}
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--surface-2)', borderRadius: '22px 22px 0 0',
          width: '100%', maxWidth: 480,
          padding: '20px 20px max(24px, env(safe-area-inset-bottom))',
          animation: 'tcSlideUp 0.22s cubic-bezier(0.34,1.4,0.64,1)',
          boxShadow: '0 -12px 40px rgba(0,0,0,0.18)',
          maxHeight: '90dvh', overflowY: 'auto',
        }}
      >
        {/* Drag handle */}
        <div style={{ width: 36, height: 4, background: 'var(--border-1)', borderRadius: 99, margin: '0 auto 18px' }} />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Shield size={17} color={mainColor} /> {t('tc_how_calculated')}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 2 }}>{t('tc_what_builds')}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {/* The percentage wears the same colour as every bar below it, so the
                popup has ONE accent rather than a score in one colour and its
                own breakdown in three others. */}
            <div style={{ fontSize: 24, fontWeight: 900, color: mainColor, lineHeight: 1 }}>{trustScore}%</div>
            <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: 10, background: 'var(--surface-3)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              <X size={14} color="var(--text-3)" />
            </button>
          </div>
        </div>

        {/* Score summary bar */}
        <div style={{ height: 12, background: 'var(--surface-3)', borderRadius: 99, overflow: 'hidden', marginBottom: 4 }}>
          <div style={{ height: '100%', width: `${trustScore}%`, background: mainColor, borderRadius: 99, transition: 'width 0.6s ease' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: mainColor }}>{getTrustLevelLabel(trustLevel, t)}</span>
          <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{t('tc_out_of_100')}</span>
        </div>

        {/* Breakdown */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 16, borderTop: '1px solid var(--border-1)' }}>
          <MetricRow
            icon={<Shield size={16} color={mainColor} />}
            label={t('tc_identity_verify')}
            points={verified ? 40 : 0}
            max={40}
            color={mainColor}
            done={verified}
            status={verified ? t('tc_identity_verified') : t('tc_identity_pending')}
          />
          <MetricRow
            icon={<Star size={16} color={mainColor} />}
            label={`${t('tc_rating_label')}${rating > 0 ? ` · ${rating.toFixed(1)}★` : ''}`}
            points={ratingPoints}
            max={30}
            color={mainColor}
            done={ratingPoints >= 30}
            status={ratingCount > 0 ? t('tc_rating_status', { n: ratingCount }) : t(isPublic ? 'tc_rating_empty_public' : 'tc_rating_empty')}
          />
          <MetricRow
            icon={<Briefcase size={16} color={mainColor} />}
            label={t('tc_exp_label', { n: completedCount })}
            points={taskPoints}
            max={30}
            color={mainColor}
            done={taskPoints >= 30}
            status={taskPoints >= 30 ? t('tc_exp_max') : t('tc_exp_progress')}
          />
        </div>

        {/* Single next step — hidden on public profiles (improvement guidance is private) */}
        {!isPublic && (
          <NextStep
            user={user}
            completedCount={completedCount}
            trustScore={trustScore}
            onVerify={() => setShowVerify(true)}
            color={mainColor}
          />
        )}

        {!isPublic && showVerify && (
          <VerifyModal onClose={() => { setShowVerify(false); onClose(); }} onSuccess={() => setShowVerify(false)} />
        )}
      </div>
    </div>,
    document.body
  );
}

// Color that transitions red→orange→yellow→green based on progress 0-100
function getBarColor(w) {
  if (w < 25) return '#ef4444';
  if (w < 45) return '#f97316';
  if (w < 65) return '#eab308';
  if (w < 82) return '#84cc16';
  return '#16a34a';
}

/**
 * `interactive` — the card is normally a tap target that opens the full
 * breakdown. Set it to false to render it read-only, which is what a popup
 * that is already open needs: a nested popup would sit behind its own parent.
 */
export default function TrustCard({ user, reviews = [], tasks = [], isPublic = false, interactive = true }) {
  const { t, isRTL } = useLanguage();
  const [open, setOpen] = useState(false);
  const [displayWidth, setDisplayWidth] = useState(0);
  const animRef = useRef(null);

  const trustScore = calculateTrustScore(user, { tasks, reviews });
  const trustLevel = getTrustLevel(trustScore);

  useEffect(() => {
    if (!user || trustScore === 0) return;
    const target = trustScore;
    const startTime = performance.now();
    const animate = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / 1200, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayWidth(Math.round(eased * target));
      if (progress < 1) animRef.current = requestAnimationFrame(animate);
    };
    const t = setTimeout(() => { animRef.current = requestAnimationFrame(animate); }, 150);
    return () => { clearTimeout(t); if (animRef.current) cancelAnimationFrame(animRef.current); };
  }, [trustScore, user]);

  if (!user || trustScore === 0) return null;

  const barColor = getBarColor(displayWidth);

  return (
    <>
      <div
        dir={isRTL ? 'rtl' : 'ltr'}
        onClick={interactive ? () => setOpen(true) : undefined}
        style={{
          background: 'var(--surface-2)',
          border: '1px solid var(--border-1)',
          borderRadius: 14,
          padding: '12px 14px 10px',
          cursor: interactive ? 'pointer' : 'default', userSelect: 'none',
          boxShadow: 'var(--shadow-xs)',
          transition: 'box-shadow 0.15s, transform 0.1s',
        }}
        onMouseDown={interactive ? e => { e.currentTarget.style.transform = 'scale(0.99)'; } : undefined}
        onMouseUp={interactive ? e => { e.currentTarget.style.transform = 'scale(1)'; } : undefined}
        onMouseLeave={interactive ? e => { e.currentTarget.style.transform = 'scale(1)'; } : undefined}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div style={{ width: 32, height: 32, borderRadius: 10, background: `${barColor}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Shield size={17} color={barColor} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-3)', letterSpacing: 0.3 }}>{t('pr_reliability')}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, marginTop: 1 }}>
              <span style={{ fontSize: 21, fontWeight: 900, color: barColor, lineHeight: 1, letterSpacing: -0.5, transition: 'color 0.15s' }}>{displayWidth}%</span>
              <span style={{ fontSize: 11, fontWeight: 800, color: barColor, transition: 'color 0.15s' }}>{getTrustLevelLabel(trustLevel, t)}</span>
            </div>
          </div>
        </div>
        <div style={{ height: 6, background: 'var(--surface-3)', borderRadius: 99, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${displayWidth}%`, borderRadius: 99, background: barColor, transition: 'background-color 0.1s' }} />
        </div>
      </div>

      {interactive && open && (
        <DetailsPopup user={user} reviews={reviews} tasks={tasks} trustScore={trustScore} trustLevel={trustLevel} mainColor={barColor} onClose={() => setOpen(false)} isPublic={isPublic} />
      )}
    </>
  );
}