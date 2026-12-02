import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { fetchApplicantStats } from '@/lib/publicTasks';
import { autoDetectCategory } from '@/lib/taskFlowConfig';
import { getCategoryLabel, getCategoryPluralLabel } from '@/lib/categories';
import { actionableCategoryKey, globalCategoryFor } from '@/lib/brand/categoryRegistry';
import { useLanguage } from '@/lib/LanguageContext';
import { useWorkerStats } from '@/hooks/useWorkerStats';
import { consumeAppOffer, raiseAppOffer } from '@/lib/appOffer';
import { requestFirstTaskFlow } from '@/lib/firstTaskFlow';
import { useAuth } from '@/lib/AuthContext';
import RadarField from '@/components/liveSearch/RadarField';
import { useWorkerFaces } from '@/components/liveSearch/useWorkerFaces';

/**
 * RadarScreen — the second half of the same scene: the task is out, and the
 * system is connecting it to the professionals who do this work.
 *
 * ── WHAT MOVED AND WHAT DID NOT ─────────────────────────────────────────────
 * Only the presentation changed. `goToTask` is byte-for-byte the same action
 * the old button fired (the first-task intro / app offer, then the feed with
 * the new task highlighted), the first-application realtime subscription is the
 * same, and the existing 8-second auto-advance is untouched. Nothing here sends
 * a notification, starts a search or changes matching: the task was already
 * published, and the server-side exposure runs whether this screen is open or
 * not.
 */

// Counts up to the real number the system returned. Purely presentational, and
// it lands exactly on that number — it never invents one.
function useCountUp(target, { duration = 900, delay = 520 } = {}) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!target) { setValue(0); return; }

    // Reduced motion: the number is information, so it is shown immediately
    // rather than being counted to.
    if (typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      setValue(target);
      return;
    }

    let raf;
    let startedAt;
    const begin = setTimeout(() => {
      const tick = (ts) => {
        if (!startedAt) startedAt = ts;
        const p = Math.min(1, (ts - startedAt) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        setValue(Math.round(target * eased));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, delay);

    return () => { clearTimeout(begin); cancelAnimationFrame(raf); };
  }, [target, duration, delay]);

  return value;
}

export default function RadarScreen({ taskId, taskTitle, taskPrice, taskCategory, onNavigate }) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { user } = useAuth();
  const [workerCount, setWorkerCount] = useState(0);
  const [firstAppReceived, setFirstAppReceived] = useState(false);

  // The matching copy follows the task's ACTIONABLE category (e.g. DJs) — the
  // title-based guess is a last resort for genuinely uncategorised tasks only.
  const effectiveCategory = actionableCategoryKey(taskCategory)
    || (taskCategory === 'other' ? (autoDetectCategory(taskTitle || '') || 'other') : taskCategory);

  const translatedCategory = String(getCategoryLabel(effectiveCategory, t) || '').replace(/^[^\p{L}\p{N}]+/u, '').trim()
    || globalCategoryFor(effectiveCategory)?.label || getCategoryPluralLabel(effectiveCategory, t);

  const workerLabel = t('lso_workers_of', { category: translatedCategory });

  const goToTask = () => {
    // Unchanged: the publisher's FIRST task gets the connected intro flow, and
    // the publish offer is consumed either way so the standalone download popup
    // can never arrive on its own right after it.
    if (!user?.first_task_intro_seen) {
      consumeAppOffer('publish');
      requestFirstTaskFlow();
    } else {
      raiseAppOffer('publish');
    }
    onNavigate?.();
    navigate(`/?newTaskId=${taskId}`);
  };

  const { count: categoryWorkerCount } = useWorkerStats(effectiveCategory, null);
  const faces = useWorkerFaces(effectiveCategory, 8);
  const shownCount = useCountUp(categoryWorkerCount);

  const [statusMsg, setStatusMsg] = useState(() => t('lso_exposure_live'));

  useEffect(() => {
    if (!taskId) return;
    fetchApplicantStats([taskId]).then((counts) => setWorkerCount(counts?.[taskId]?.all ?? 0));
  }, [taskId]);

  const msgKeys = useMemo(() => [
    t('lso_exposure_live'),
    t('lso_scan_signaling', { workers: workerLabel }),
    t('lso_scan_scanning', { workers: workerLabel }),
    t('lso_scan_matching'),
    t('lso_scan_boosting'),
    t('lso_scan_spreading'),
    t('lso_scan_expanding'),
  ], [t, workerLabel]);

  useEffect(() => {
    let i = 1;
    const iv = setInterval(() => {
      if (i < msgKeys.length) { setStatusMsg(msgKeys[i]); i++; }
      else clearInterval(iv);
    }, 3000);
    return () => clearInterval(iv);
  }, [msgKeys]);

  useEffect(() => {
    if (!taskId) return;
    const unsub = base44.entities.TaskApplication.subscribe((event) => {
      if (event.data?.task_id === taskId && event.type === 'create') {
        setWorkerCount((c) => c + 1);
        setFirstAppReceived(true);
        setStatusMsg(t('lso_first_app'));
      }
    });
    return () => unsub();
  }, [taskId]);

  // Auto-navigate to the task after 8 seconds — the existing behaviour, kept.
  useEffect(() => {
    const id = setTimeout(() => goToTask(), 8000);
    return () => clearTimeout(id);
  }, []);

  return (
    <div style={{
      width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
      padding: '10px 20px 14px', overflowY: 'auto', overscrollBehavior: 'contain',
    }}>
      <div style={{
        margin: 'auto', width: '100%', maxWidth: 430,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 13,
      }}>

        {/* ── Header ── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          style={{ textAlign: 'center', width: '100%' }}
        >
          <div style={{
            fontSize: 11, color: 'rgba(255,255,255,.45)', marginBottom: 5,
            letterSpacing: 1, fontWeight: 700, textTransform: 'uppercase',
          }}>
            {firstAppReceived ? t('lso_worker_found') : t('lso_live_market')}
          </div>
          <div style={{
            fontSize: 21, fontWeight: 900, color: 'var(--brand-hero-text, #ffffff)',
            lineHeight: 1.25, marginBottom: 7,
          }}>
            {firstAppReceived
              ? <span style={{ animation: 'lsoFoundPop 0.5s ease' }}>{t('lso_app_received')}</span>
              : t('lso_connecting_title')}
          </div>
          <div style={{
            fontSize: 13, color: 'rgba(255,255,255,.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          }}>
            {taskTitle && <span style={{ fontWeight: 700, color: 'rgba(255,255,255,.75)' }}>"{taskTitle}"</span>}
            {taskPrice ? <><span style={{ color: 'rgba(255,255,255,.3)' }}>·</span><span style={{ color: '#4ade80', fontWeight: 800 }}>₪{taskPrice}</span></> : null}
          </div>
        </motion.div>

        {/* ── Radar ── */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          style={{ width: '100%', display: 'flex', justifyContent: 'center' }}
        >
          <RadarField workers={faces} />
        </motion.div>

        {/* ── Exposure: the real number, then the live status ── */}
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          {categoryWorkerCount > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3, duration: 0.35 }}
              style={{ textAlign: 'center' }}
            >
              <div style={{
                fontSize: 40, fontWeight: 900, lineHeight: 1, letterSpacing: -1,
                color: 'var(--brand-hero-text, #ffffff)',
                textShadow: '0 0 26px rgba(96,165,250,.45)',
                fontVariantNumeric: 'tabular-nums',
              }}>
                {shownCount}
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'rgba(255,255,255,.72)', marginTop: 4 }}>
                {t('lso_matching_workers_label')}
              </div>
            </motion.div>
          )}

          <div style={{
            fontSize: 13.5, fontWeight: 700, color: 'var(--brand-hero-text, #ffffff)',
            textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            minHeight: 20,
          }}>
            {!firstAppReceived && (
              <span style={{ display: 'flex', gap: 3 }}>
                {[0.1, 0.3, 0.5].map((d, i) => (
                  <span key={i} style={{
                    width: 5, height: 5, borderRadius: '50%',
                    background: 'var(--brand-primary, #60a5fa)',
                    display: 'inline-block', animation: `lsoDotBlink 1.2s ${d}s infinite`,
                  }} />
                ))}
              </span>
            )}
            <motion.span
              key={statusMsg}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              {statusMsg}
            </motion.span>
          </div>
        </div>

        {/* ── "You can leave" ── */}
        <div style={{
          width: '100%', display: 'flex', gap: 9, alignItems: 'flex-start',
          background: 'rgba(74,222,128,.08)', border: '1px solid rgba(74,222,128,.22)',
          borderRadius: 14, padding: '11px 13px',
        }}>
          <ShieldCheck size={16} color="#4ade80" style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#4ade80', lineHeight: 1.35 }}>
              {t('lso_still_working_title')}
            </div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,.62)', lineHeight: 1.5, marginTop: 2 }}>
              {t('lso_still_working_body')}
            </div>
          </div>
        </div>

        {/* ── Continue: available from the first frame ── */}
        <button
          onClick={goToTask}
          style={{
            width: '100%', border: 'none', borderRadius: 14, padding: '15px 0',
            background: 'linear-gradient(135deg, #fbbf24, #f59e0b)',
            color: '#4a1400', fontSize: 16, fontWeight: 900, cursor: 'pointer',
            boxShadow: '0 8px 24px rgba(251,191,36,.3)',
            WebkitTapHighlightColor: 'transparent',
            animation: 'lsoSlideUp 0.35s ease both',
          }}
        >
          {t('lso_view_task')}
        </button>
      </div>
    </div>
  );
}