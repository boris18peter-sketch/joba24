import { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { Star, CheckCircle2, Loader2, MessageCircle, UserX, X, Phone, Lock, Briefcase } from 'lucide-react';
import MediaLightbox from '@/components/MediaLightbox';
import { toast } from 'sonner';
import UserVerificationBadge from '@/components/UserVerificationBadge';
import { invalidateTaskCaches } from '@/lib/taskSync';
import { isUserVerified, hasSocialVerified } from '@/lib/utils';
import { trackEvent } from '@/lib/analytics';
import { useLanguage } from '@/lib/LanguageContext';
import { escapeHtml } from '@/lib/safeHtml';
import { selectTask, patchTaskCache } from '@/lib/taskCache';
import { dispatchTaskTransition } from '@/lib/taskTransition';
import { useUserProfiles } from '@/hooks/useUserProfiles';

export default function TaskApplicants({ task, onApprove }) {
  const { t, isRTL } = useLanguage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showCancelWorkerConfirm, setShowCancelWorkerConfirm] = useState(false);
  // Declining is irreversible — like cancelling or deleting a task, it asks first.
  const [declineTarget, setDeclineTarget] = useState(null);
  const [lightbox, setLightbox] = useState({ open: false, images: [], index: 0 });
  const { data: me } = useQuery({ queryKey: ['me'], queryFn: () => base44.auth.me() });

  const decliningRef = useRef(new Set());
  const [decliningIds, setDecliningIds] = useState(new Set());
  const [fadingIds, setFadingIds] = useState(new Set());

  const { data: applications = [], isLoading } = useQuery({
    queryKey: ['applications', task.id],
    queryFn: () => base44.entities.TaskApplication.filter({ task_id: task.id }, '-created_date', 20),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Fetch ALL applicant profiles in parallel — includes profile_photo, bio, etc.
  const { data: applicantProfiles = {} } = useQuery({
    queryKey: ['applicantProfiles', task.id],
    queryFn: async () => {
      const profiles = {};
      await Promise.all(applications.map(async (app) => {
        try {
          const res = await base44.functions.invoke('getPublicUserProfile', { userId: app.worker_id, taskId: task.id });
          if (res.data?.user) profiles[app.worker_id] = res.data.user;
        } catch {}
      }));
      return profiles;
    },
    enabled: applications.length > 0,
    // Short: this carries the rating, the phone and the badges — the things a
    // new photo or a completed job changes. Two minutes of a cached answer is
    // what made the list feel permanently behind.
    staleTime: 20 * 1000,
  });

  // ── THE NAME AND THE FACE COME FROM ONE LIVE SOURCE ──────────────────────
  // The list used to read the copy frozen onto the application, and the photo
  // from a per-applicant profile request. Two sources, two latencies, and a
  // rename or a new photo took up to two minutes to appear. This resolves
  // everybody in ONE batched call from the app-wide profile cache, so the row
  // paints the current name and photo on its first frame.
  const liveProfile = useUserProfiles(applications.map(a => a.worker_id));

  /** The current name of one worker, whatever this screen has resolved so far. */
  const nameOf = (workerId, fallback) =>
    liveProfile(workerId)?.name || applicantProfiles[workerId]?.full_name || fallback || '';

  const approvedWorkerId = applications.find(a => a.status === 'approved')?.worker_id;

  const [approvingId, setApprovingId] = useState(null);

  const approveMutation = useMutation({
    mutationFn: async (app) => {
      setApprovingId(app.id);
      const res = await base44.functions.invoke('approveWorker', {
        taskId: task.id,
        applicationId: app.id,
        workerId: app.worker_id,
        // The task stores the worker's CURRENT name, not the copy frozen onto the
        // application when it was sent. Approval is where that name is written.
        workerName: nameOf(app.worker_id, app.worker_name),
      });
      if (!res.data?.success) throw new Error(res.data?.error || 'שגיאה באישור');
      // Approval is what arms the worker's card, so it takes the fast lane: the
      // workflow that used to do it is measured at 30–84 s behind a burst.
      await dispatchTaskTransition(task.id, '');
      // Marketplace — the publisher selected a worker. Deduped per task, so the
      // worker-self-take path in TaskDetail never double-counts this.
      trackEvent('worker_selected', { category: task?.category, city: task?.city, value: task?.price }, { dedupeKey: task.id });
      return { task: res.data.task };
    },
    onSuccess: (data) => {
      setApprovingId(null);
      const updatedTask = data.task;
      if (updatedTask) {
        patchTaskCache(queryClient, task.id, updatedTask);
        queryClient.setQueryData(['workerTasksLayout', updatedTask.worker_id], (old = []) => {
          if (!Array.isArray(old)) return old;
          const exists = old.find(t => t.id === task.id);
          return exists ? old.map(t => t.id === task.id ? { ...t, ...updatedTask } : t) : [updatedTask, ...old];
        });
        queryClient.setQueryData(['myPublishedTasks', me?.id], (old = []) =>
          Array.isArray(old) ? old.map(t => t.id === task.id ? { ...t, ...updatedTask } : t) : old
        );
        // (the old ['myTasks'] copy is gone — ['myPublishedTasks'] above is now
        // the one shared list, so patching it once is patching it everywhere)
        queryClient.setQueryData(['allTasks'], (old = []) =>
          Array.isArray(old) ? old.map(t => t.id === task.id ? { ...t, ...updatedTask } : t) : old
        );
        window.dispatchEvent(new CustomEvent('task_status_update', { detail: { taskId: task.id, update: updatedTask } }));
      }
      queryClient.invalidateQueries({ queryKey: ['task', task.id] });
      queryClient.invalidateQueries({ queryKey: ['applications', task.id] });
      queryClient.invalidateQueries({ queryKey: ['applications-pulse', task.id] });
      // The gold "N מועמדויות" button reads its number from this counter, so the
      // approval must refresh it too — otherwise the badge kept the old count.
      queryClient.invalidateQueries({ queryKey: ['applicant-stats', task.id] });
      queryClient.invalidateQueries({ queryKey: ['workerTasksLayout', updatedTask?.worker_id] });
      toast.success(t('ta_worker_approved', { name: updatedTask?.worker_name || t('worker') }));
      onApprove?.();
    },
    onError: (error) => {
      setApprovingId(null);
      toast.error(t('error_colon') + error.message);
    },
  });

  useEffect(() => {
    const unsubscribe = base44.entities.TaskApplication.subscribe((event) => {
      const appData = event.data;
      if (appData?.task_id === task.id) {
        queryClient.setQueryData(['applications', task.id], (old = []) => {
          if (event.type === 'create') return old.find(a => a.id === appData.id) ? old : [...old, appData];
          if (event.type === 'update') return old.map(a => a.id === appData.id ? { ...a, ...appData } : a);
          if (event.type === 'delete') return old.filter(a => a.id !== appData.id);
          return old;
        });
      }
    });
    return unsubscribe;
  }, [task.id]);

  const cancelWorkerMutation = useMutation({
    mutationFn: async () => {
      const res = await base44.functions.invoke('cancelApprovedWorker', { taskId: task.id });
      if (!res.data?.success) throw new Error(t('ta_cancel_error'));
      return res.data;
    },
    onSuccess: async () => {
      setShowCancelWorkerConfirm(false);
      // Optimistic: remove cancelled worker from applicants array so badge count updates immediately
      const cancelledWorkerId = task.worker_id;
      const patchTask = (t) => t ? { ...t, applicants: (t.applicants || []).filter(a => a.worker_id !== cancelledWorkerId), worker_id: null, worker_name: null, worker_status: null, status: 'OPEN' } : t;
      patchTaskCache(queryClient, task.id, patchTask(selectTask(queryClient.getQueryData(['task', task.id]))));
      queryClient.setQueryData(['allTasks'], (old = []) => Array.isArray(old) ? old.map(t => t.id === task.id ? patchTask(t) : t) : old);
      queryClient.setQueryData(['myPublishedTasks', me?.id], (old = []) => Array.isArray(old) ? old.map(t => t.id === task.id ? patchTask(t) : t) : old);
      invalidateTaskCaches(queryClient, { taskId: task.id, meId: me?.id });
      queryClient.invalidateQueries({ queryKey: ['myApp'] });
      window.dispatchEvent(new CustomEvent('approval_revoked_by_client', { detail: { task } }));
      toast.success(t('ta_worker_cancelled'));
      onApprove?.();
    },
    onError: (err) => {
      toast.error(t('ta_cancel_error_colon') + err.message);
    },
  });

  const handleDecline = async (app) => {
    setDeclineTarget(null);
    if (decliningRef.current.has(app.id)) return;
    decliningRef.current.add(app.id);
    setDecliningIds(new Set(decliningRef.current));

    try {
      const res = await base44.functions.invoke('declineApplication', {
        applicationId: app.id,
        taskId: task.id,
      });

      if (res.data?.code === 'already_declined') {
        toast.info(t('ta_already_declined'));
        return;
      }
      if (!res.data?.success) throw new Error(res.data?.error || 'שגיאה');

      // Immediately sync applicant count (don't wait for fade animation).
      // `applicant-stats` is the ONE number the gold "N מועמדויות" button and the
      // task sheet's applicant bar render — without this invalidation the decline
      // took up to 30 seconds (its refetch interval) to be reflected, so the
      // button stayed gold and kept announcing a candidate who was already gone.
      queryClient.invalidateQueries({ queryKey: ['applications-pulse', task.id] });
      queryClient.invalidateQueries({ queryKey: ['applicant-stats', task.id] });
      queryClient.invalidateQueries({ queryKey: ['task', task.id] });

      setFadingIds(prev => new Set([...prev, app.id]));
      setTimeout(() => {
        setFadingIds(prev => { const n = new Set(prev); n.delete(app.id); return n; });
        queryClient.invalidateQueries({ queryKey: ['applications', task.id] });
        queryClient.invalidateQueries({ queryKey: ['applications-pulse', task.id] });
        queryClient.invalidateQueries({ queryKey: ['applicant-stats', task.id] });
        queryClient.invalidateQueries({ queryKey: ['task', task.id] });
        if (res.data?.auto_bump_resumed) {
          toast.success(t('ta_declined_bump'));
        } else {
          toast.success(t('ta_declined_credits'));
        }
        onApprove?.();
      }, 350);

    } catch (err) {
      if (err?.response?.status === 409) {
        toast.info(t('ta_already_declined'));
      } else {
        toast.error(t('ta_decline_error'));
      }
    } finally {
      decliningRef.current.delete(app.id);
      setDecliningIds(new Set(decliningRef.current));
    }
  };

  const approvedApp = applications.find(a => a.status === 'approved');
  const pending = applications.filter(a => a.status === 'pending');
  const workerStarted = !!(task.worker_status);

  if (isLoading) return <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div>;

  if (applications.filter(a => a.status !== 'rejected' && a.status !== 'cancelled').length === 0) {
    return (
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-center">
        <div className="text-2xl mb-2">✋</div>
        <p className="text-sm font-semibold text-blue-800">{t('ta_waiting_requests')}</p>
        <p className="text-xs text-blue-600 mt-1">{t('ta_no_requests_yet')}</p>
      </div>
    );
  }

  const sortedPending = [...pending].sort((a, b) => {
    const aProfile = applicantProfiles[a.worker_id];
    const bProfile = applicantProfiles[b.worker_id];
    if (aProfile?.is_verified && !bProfile?.is_verified) return -1;
    if (!aProfile?.is_verified && bProfile?.is_verified) return 1;
    return (bProfile?.rating || b.worker_rating || 0) - (aProfile?.rating || a.worker_rating || 0);
  });

  const visibleApps = [
    ...(approvedApp ? [approvedApp] : []),
    ...sortedPending,
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

      {/* Cancel Worker Confirmation Modal */}
      {showCancelWorkerConfirm && createPortal(
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 999999, background: 'rgba(5,15,40,0.65)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', touchAction: 'none' }}
          onClick={() => setShowCancelWorkerConfirm(false)}
        >
          <div
            dir={isRTL ? 'rtl' : 'ltr'}
            style={{ background: 'var(--sheet-bg)', borderRadius: '28px 28px 0 0', width: '100%', maxWidth: 480, padding: '0 20px', paddingBottom: 'max(28px, env(safe-area-inset-bottom))' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ width: 40, height: 4, borderRadius: 99, background: 'var(--border-1)', margin: '14px auto 20px' }} />
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <div style={{ fontSize: 40, marginBottom: 10 }}>🚫</div>
              <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--text-1)', marginBottom: 8 }}>{t('ta_cancel_worker_title')}</div>
              <div style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }} dangerouslySetInnerHTML={{ __html: t('ta_cancel_worker_body', { name: escapeHtml(approvedApp ? nameOf(approvedApp.worker_id, approvedApp.worker_name) : '') }) }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                onClick={() => setShowCancelWorkerConfirm(false)}
                style={{ width: '100%', height: 52, borderRadius: 16, background: 'linear-gradient(135deg,var(--brand-primary),#0a52b0)', border: 'none', color: 'white', fontWeight: 900, fontSize: 15, cursor: 'pointer' }}
              >
                {t('ta_keep_worker')}
              </button>
              <button
                onClick={() => cancelWorkerMutation.mutate()}
                disabled={cancelWorkerMutation.isPending}
                style={{ width: '100%', height: 48, borderRadius: 16, background: 'var(--surface-2)', border: '1.5px solid var(--color-danger-border)', color: 'var(--color-danger)', fontWeight: 700, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              >
                {cancelWorkerMutation.isPending ? <Loader2 size={18} className="animate-spin" /> : <><UserX size={16} /> {t('ta_yes_cancel_worker')}</>}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Decline Confirmation — the same warning sheet a task cancellation or
          deletion raises, so an irreversible action never happens on one tap. */}
      {declineTarget && createPortal(
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 2000000, background: 'var(--overlay-bg)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', touchAction: 'none' }}
          onClick={() => setDeclineTarget(null)}
        >
          <div
            dir={isRTL ? 'rtl' : 'ltr'}
            className="mobile-sheet"
            style={{ width: '100%', maxWidth: 480, padding: '20px 20px 0' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ width: 40, height: 4, borderRadius: 99, background: 'var(--border-1)', margin: '0 auto 16px' }} />
            <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text-1)', marginBottom: 6 }}>
              {t('ta_decline_confirm_title')}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6, marginBottom: 18 }}>
              {t('ta_decline_confirm_body', { name: nameOf(declineTarget.worker_id, declineTarget.worker_name) })}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                onClick={() => handleDecline(declineTarget)}
                disabled={decliningIds.has(declineTarget.id)}
                style={{ width: '100%', height: 48, borderRadius: 14, background: 'var(--color-danger)', border: 'none', color: 'white', fontWeight: 900, fontSize: 15, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
              >
                {decliningIds.has(declineTarget.id) ? <Loader2 size={18} className="animate-spin" /> : <><UserX size={16} /> {t('ta_decline_confirm_btn')}</>}
              </button>
              <button
                onClick={() => setDeclineTarget(null)}
                style={{ width: '100%', height: 44, borderRadius: 14, background: 'var(--surface-3)', border: '1px solid var(--border-1)', color: 'var(--text-1)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}
              >
                {t('ta_decline_confirm_keep')}
              </button>
            </div>
            <div style={{ height: 'max(24px, env(safe-area-inset-bottom))' }} />
          </div>
        </div>,
        document.body
      )}

      {/* ── WHAT THIS BLOCK IS ASKING FOR ────────────────────────────────────
          Publishers read the row as a list of names, saw two buttons of nearly
          equal weight on each one, and never worked out that the job does not
          start until one of them is confirmed. The section now says that first,
          in one sentence, and keeps a confirmed state that explains what has
          already happened — instead of leaving a card whose only meaning was a
          green tint. */}
      {approvedApp ? (
        <div style={{ display: 'flex', gap: 11, alignItems: 'flex-start', background: 'var(--color-success-bg)', border: '1.5px solid var(--color-success-border)', borderRadius: 16, padding: '12px 14px' }}>
          <div style={{ width: 34, height: 34, borderRadius: 11, background: 'rgba(5,150,105,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <CheckCircle2 size={18} color="var(--color-success)" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: '#065f46' }}>
              {t('ta_approved_title', { name: nameOf(approvedApp.worker_id, approvedApp.worker_name) })}
            </div>
            <div style={{ fontSize: 12, color: '#047857', lineHeight: 1.55, marginTop: 3 }}>
              {t('ta_approved_body')}
            </div>
          </div>
        </div>
      ) : pending.length > 0 ? (
        <div style={{ display: 'flex', gap: 11, alignItems: 'flex-start', background: 'var(--brand-primary-light)', border: '1.5px solid var(--border-2)', borderRadius: 16, padding: '12px 14px' }}>
          <div style={{ width: 34, height: 34, borderRadius: 11, background: 'rgba(26,111,212,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <CheckCircle2 size={18} color="var(--brand-primary)" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--text-1)' }}>
              {t('ta_pick_title')}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.55, marginTop: 3 }}>
              {t('ta_pick_body')}
            </div>
          </div>
        </div>
      ) : null}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-3)', letterSpacing: 0.3 }}>{t('ta_applicants_count', { n: visibleApps.length })}</span>
      </div>

      {visibleApps.map(app => {
        const isApproved = app.status === 'approved';
        const isBeingDeclined = decliningIds.has(app.id);
        const isFading = fadingIds.has(app.id);
        const profile = applicantProfiles[app.worker_id];
        // Shown under the worker's CURRENT name, resolved by their id. The
        // application's own worker_name is only the fallback for the moment
        // before the live profile arrives.
        const currentName = nameOf(app.worker_id, app.worker_name);
        const photo = liveProfile(app.worker_id)?.photo || profile?.profile_photo;
        const rating = profile?.rating || app.worker_rating || 0;
        const isVerified = isUserVerified(profile) || app.worker_verified;
        const isGold = hasSocialVerified(profile);
        const tasksCompleted = profile?.tasks_completed ?? app.worker_tasks_count ?? 0;
        const phone = isApproved ? profile?.phone : null;

        return (
          <div
            key={app.id}
            style={{
              background: isApproved ? '#f0fdf4' : 'var(--surface-2)',
              border: isApproved ? '1.5px solid #86efac' : '1px solid var(--border-1)',
              borderRadius: 16,
              overflow: 'hidden',
              boxShadow: 'var(--shadow-xs)',
              transition: 'opacity 0.35s ease, transform 0.35s ease',
              opacity: isFading ? 0 : 1,
              transform: isFading ? 'translateX(30px)' : 'translateX(0)',
              pointerEvents: isFading ? 'none' : 'auto',
            }}
          >
            {/* ── Status of THIS request, on the card itself ── */}
            {!isApproved && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', background: 'var(--color-warning-bg)', borderBottom: '1px solid var(--color-warning-border)' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--color-warning)', flexShrink: 0 }} />
                <span style={{ fontSize: 10.5, fontWeight: 800, color: '#b45309', letterSpacing: 0.2 }}>{t('ta_pending_your_approval')}</span>
              </div>
            )}

            {/* ── Top section: avatar + info + actions ── */}
            <div style={{ padding: '12px 14px', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              {/* Avatar — circular with photo or gradient fallback */}
              <div
                onClick={() => { window.dispatchEvent(new CustomEvent('hide_task_sheet')); navigate(`/public-profile?id=${app.worker_id}&taskId=${task.id}`); }}
                style={{
                  width: 48, height: 48, borderRadius: '50%',
                  background: photo ? 'var(--surface-3)' : 'linear-gradient(135deg,var(--brand-primary),#0a52b0)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 18, fontWeight: 900, color: 'white', cursor: 'pointer', flexShrink: 0,
                  overflow: 'hidden', position: 'relative',
                  border: isVerified ? `2px solid ${isGold ? '#fbbf24' : '#16a34a'}` : '2px solid transparent',
                  boxShadow: isVerified ? `0 0 0 2px ${isGold ? 'rgba(251,191,36,0.15)' : 'rgba(22,163,74,0.15)'}` : 'none',
                }}
              >
                {photo ? (
                  <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                ) : (
                  currentName?.[0]?.toUpperCase() || '?'
                )}
              </div>

              {/* Name + badges */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <span
                    onClick={() => { window.dispatchEvent(new CustomEvent('hide_task_sheet')); navigate(`/public-profile?id=${app.worker_id}&taskId=${task.id}`); }}
                    style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)', cursor: 'pointer' }}
                  >
                    {currentName}
                  </span>
                  {isApproved && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 800, color: '#059669', background: '#dcfce7', border: '1px solid #86efac', borderRadius: 20, padding: '2px 8px' }}>
                      <CheckCircle2 size={11} /> {t('ta_approved_badge')}
                    </span>
                  )}
                </div>

                {/* Stats row */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                  {rating > 0 && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, fontWeight: 700, color: '#b45309' }}>
                      <Star size={11} style={{ fill: '#f59e0b', color: '#f59e0b' }} />
                      {rating.toFixed(1)}
                    </span>
                  )}
                  {isVerified && (
                    <UserVerificationBadge user={profile} size="sm" />
                  )}
                  {tasksCompleted > 0 && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 600, color: 'var(--text-3)' }}>
                      <Briefcase size={10} /> {tasksCompleted} {t('tasks')}
                    </span>
                  )}
                </div>

                {/* Phone (approved only) or privacy note */}
                {isApproved && phone ? (
                  <a href={`tel:${phone}`} onClick={e => e.stopPropagation()} dir="ltr"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 6, fontSize: 13, fontWeight: 800, color: '#16a34a', textDecoration: 'none', background: '#f0fdf4', border: '1px solid #86efac', borderRadius: 10, padding: '3px 10px' }}>
                    <Phone size={12} color="#16a34a" /> {phone}
                  </a>
                ) : !isApproved ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4, fontSize: 10, fontWeight: 600, color: 'var(--text-3)' }}>
                    <Lock size={9} color="#d97706" /> {t('ta_phone_after_approval')}
                  </div>
                ) : null}
              </div>

              {/* Quick action: chat */}
              <button
                onClick={() => { window.dispatchEvent(new CustomEvent('hide_task_sheet')); navigate(`/chat/${task.id}?with=${app.worker_id}`); }}
                style={{
                  width: 36, height: 36, borderRadius: 11, flexShrink: 0,
                  background: '#eff6ff', border: '1px solid #bfdbfe',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <MessageCircle size={16} color="var(--brand-primary)" />
              </button>
            </div>

            {/* ── Message (if any) ── */}
            {app.message && (
              <div style={{ padding: '0 14px 8px' }}>
                <div style={{ background: 'var(--surface-3)', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: 'var(--text-2)', lineHeight: 1.5 }}>
                  {app.message}
                </div>
              </div>
            )}

            {/* ── Images (if any) ── */}
            {app.images?.length > 0 && (
              <div style={{ padding: '0 14px 10px', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {app.images.slice(0, 5).map((url, i) => (
                  <button
                    key={i}
                    onClick={() => setLightbox({ open: true, images: app.images, index: i })}
                    style={{ width: 44, height: 44, borderRadius: 10, overflow: 'hidden', border: '1.5px solid var(--border-1)', padding: 0, cursor: 'pointer', position: 'relative', background: 'var(--surface-3)', flexShrink: 0 }}
                  >
                    <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    {i === 4 && app.images.length > 5 && (
                      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, color: 'white' }}>
                        +{app.images.length - 5}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* ── Action bar ── */}
            <div style={{ borderTop: `1px solid ${isApproved ? '#bbf7d0' : 'var(--border-1)'}`, padding: '8px 14px', display: 'flex', gap: 8 }}>
              {isApproved ? (
                !workerStarted && (
                  /* A compact pill, not a full-width banner: cancelling is a
                     secondary, reversible action and it was taking a whole row
                     of the card at primary-button size. */
                  <button
                    onClick={() => setShowCancelWorkerConfirm(true)}
                    style={{
                      flexShrink: 0, alignSelf: 'flex-start', height: 32, padding: '0 11px', borderRadius: 9,
                      background: '#fff1f2', border: '1px solid #fca5a5',
                      color: '#dc2626', fontWeight: 700, fontSize: 11.5,
                      cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                    }}
                  >
                    <UserX size={13} /> {t('ta_cancel_worker_btn')}
                  </button>
                )
              ) : !approvedApp ? (
                <>
                  {/* ── ONE primary action, named ──────────────────────────────
                      "אשר עובד" next to an almost-identical "דחה" made the two
                      look like a symmetrical pair, and publishers could not tell
                      which one was the required step. Approval is now the only
                      solid button, it carries the person's name so it is obvious
                      WHO it approves, and declining steps back to a quiet text
                      action underneath — it is the exception, not the choice. */}
                  <button
                    onClick={() => approveMutation.mutate(app)}
                    disabled={approvingId === app.id}
                    style={{
                      flex: 1, height: 46, borderRadius: 12,
                      background: approvingId === app.id ? '#86efac' : 'linear-gradient(135deg,#059669,#047857)',
                      border: 'none', color: 'white', fontWeight: 900, fontSize: 14.5,
                      cursor: 'pointer', opacity: approvingId === app.id ? 0.75 : 1,
                      boxShadow: '0 4px 14px rgba(5,150,105,0.32)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                    }}
                  >
                    {approvingId === app.id
                      ? <Loader2 size={17} className="animate-spin" />
                      : <><CheckCircle2 size={17} style={{ flexShrink: 0 }} /> <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('ta_approve_named', { name: currentName })}</span></>}
                  </button>
                  <button
                    onClick={() => setDeclineTarget(app)}
                    disabled={isBeingDeclined}
                    style={{
                      flexShrink: 0, alignSelf: 'center', height: 34, padding: '0 10px', borderRadius: 9,
                      background: 'transparent', border: 'none',
                      color: isBeingDeclined ? 'var(--text-3)' : 'var(--text-2)',
                      fontWeight: 700, fontSize: 11.5,
                      cursor: isBeingDeclined ? 'not-allowed' : 'pointer',
                      opacity: isBeingDeclined ? 0.6 : 1,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                    }}
                  >
                    {isBeingDeclined ? <Loader2 size={13} className="animate-spin" /> : <><X size={13} /> {t('ta_decline_btn')}</>}
                  </button>
                </>
              ) : null}
            </div>
          </div>
        );
      })}

      <MediaLightbox
        isOpen={lightbox.open}
        items={lightbox.images.map(url => ({ type: 'image', url }))}
        initialIndex={lightbox.index}
        onClose={() => setLightbox(l => ({ ...l, open: false }))}
      />
    </div>
  );
}