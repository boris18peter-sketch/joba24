import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { fetchApplicantStats } from '@/lib/publicTasks';
import { autoDetectCategory } from '@/lib/taskFlowConfig';
import { actionableCategoryKey } from '@/lib/brand/categoryRegistry';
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
 * Only the presentation changed. `goToTask` is byte-for-byte the same action the
 * old button fired (the first-task intro / app offer, then the feed with the new
 * task highlighted), the first-application realtime subscription is the same,
 * and the auto-advance is the same timer with a slightly longer hold. Nothing
 * here sends a notification, starts a search or changes matching: the task was
 * already published, and the server-side exposure runs whether this screen is
 * open or not.
 *
 * The copy is deliberately thin now. The radar, the faces and the number already
 * say "the system is working and the community is real" — a status line repeating
 * it in words was the noise this removes.
 */

// Counts up to the real number the system returned. Purely presentational, and
// it lands exactly on that number — it never invents one.
function useCountUp(target, { duration = 1000, delay = 500 } = {}) {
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
  const [, setWorkerCount] = useState(0);
  const [firstAppReceived, setFirstAppReceived] = useState(false);

  // The copy follows the task's ACTIONABLE category (e.g. DJs) — the title-based
  // guess is a last resort for genuinely uncategorised tasks only.
  const effectiveCategory = actionableCategoryKey(taskCategory)
    || (taskCategory === 'other' ? (autoDetectCategory(taskTitle || '') || 'other') : taskCategory);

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

  // ── THE FACES ARE ALWAYS CURRENT ──────────────────────────────────────────
  // The pool is shared and cached for five minutes (the publish form's avatar
  // row reads the same key). Opening the scanner straight after publishing
  // therefore re-used whatever snapshot the form had fetched minutes earlier,
  // so a professional who had just changed their photo still appeared with the
  // old one — in the one moment the publisher is looking at those faces as the
  // answer to "who will actually come?". The pool is refreshed as the scanner
  // opens, so what is drawn is who those professionals are NOW.
  const queryClient = useQueryClient();
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ['workerPool'] });
  }, [queryClient]);

  const { count: categoryWorkerCount } = useWorkerStats(effectiveCategory, null);
  const faces = useWorkerFaces(effectiveCategory);
  const shownCount = useCountUp(categoryWorkerCount);

  useEffect(() => {
    if (!taskId) return;
    fetchApplicantStats([taskId]).then((counts) => setWorkerCount(counts?.[taskId]?.all ?? 0));
  }, [taskId]);

  useEffect(() => {
    if (!taskId) return;
    const unsub = base44.entities.TaskApplication.subscribe((event) => {
      if (event.data?.task_id === taskId && event.type === 'create') {
        setWorkerCount((c) => c + 1);
        setFirstAppReceived(true);
      }
    });
    return () => unsub();
  }, [taskId]);

  // Auto-advance to the task — the existing behaviour, held ~1.5s longer so the
  // radar has time to fill. The button above is live from the first frame, so
  // nobody ever waits for this.
  useEffect(() => {
    const id = setTimeout(() => goToTask(), 9500);
    return () => clearTimeout(id);
  }, []);

  return (
    <div style={{
      width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
      padding: '10px 20px 14px', overflowY: 'auto', overscrollBehavior: 'contain',
    }}>
      <div style={{
        margin: 'auto', width: '100%', maxWidth: 430,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
      }}>

        {/* ── Title + task ── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          style={{ textAlign: 'center', width: '100%' }}
        >
          <div style={{
            fontSize: 22, fontWeight: 900, color: 'var(--brand-hero-text, #ffffff)',
            lineHeight: 1.25, marginBottom: 7,
          }}>
            {firstAppReceived
              ? <span style={{ animation: 'lsoFoundPop 0.5s ease' }}>{t('lso_app_received')}</span>
              : t('lso_connecting_title')}
          </div>

          {(taskTitle || taskPrice) && (
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 7, maxWidth: 300,
              background: 'rgba(96,165,250,.1)', border: '1px solid rgba(96,165,250,.22)',
              borderRadius: 11, padding: '6px 14px',
              fontSize: 13, color: 'rgba(255,255,255,.86)', fontWeight: 700,
            }}>
              {taskTitle && (
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>
                  "{taskTitle}"
                </span>
              )}
              {taskPrice ? <span style={{ color: '#4ade80', fontWeight: 900, flexShrink: 0 }}>₪{taskPrice}</span> : null}
            </div>
          )}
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

        {/* ── The exposure, in one number ── */}
        {categoryWorkerCount > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25, duration: 0.35 }}
            style={{ textAlign: 'center' }}
          >
            <div style={{
              fontSize: 46, fontWeight: 900, lineHeight: 1, letterSpacing: -1.5,
              color: '#4ade80',
              textShadow: '0 0 26px rgba(74,222,128,.4)',
              fontVariantNumeric: 'tabular-nums',
            }}>
              {shownCount}
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'rgba(255,255,255,.72)', marginTop: 5 }}>
              {t('lso_matching_workers_label')}
            </div>
          </motion.div>
        )}

        {/* ── Stay available ── */}
        <div style={{ textAlign: 'center', padding: '2px 8px 0' }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: '#fbbf24', marginBottom: 3 }}>
            {t('lso_still_working_title')}
          </div>
          <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,.62)', lineHeight: 1.45 }}>
            {t('lso_still_working_body')}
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