/**
 * useRealtimeSync — centralizes all WebSocket subscriptions from Layout.
 * Fixes:
 *  1. Dedup key includes actor+second-level timestamp → prevents false dedup of legit sequential notifs
 *  2. Credits invalidated on any CreditTransaction create
 *  3. All subscriptions have guaranteed cleanup via returned unsubscribe
 */
import { useEffect, useRef, useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { chatMessagePreview } from '@/lib/chatPreview';
import { patchTaskCache } from '@/lib/taskCache';

const TERMINAL_STATUSES = ['CANCELLED', 'COMPLETED', 'EXPIRED'];
const ACTIVE_WORKER_STATUSES = ['TAKEN', 'APPROVED_PENDING_DEPARTURE', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'];

export default function useRealtimeSync({
  me,
  isAuthenticated,
  myPublishedTasksRef,
  workerTasksRef,
  prevTasksRef,
  takenWorkerRef,
  appStatusRef,
  addNotification,
  setUnreadMessages,
  setRevokedTask,
  setCancelledTask,
  setCancelSuccessTask,
  maybeShowRating,
  t,
}) {
  const queryClient = useQueryClient();
  const recentNotifKeysRef = useRef(new Set());

  // Re-establish WebSocket subscriptions when app returns to foreground
  // (iOS/Android kill WS connections when backgrounded — must re-subscribe on resume)
  const [wsTick, setWsTick] = useState(0);
  useEffect(() => {
    const handler = () => { if (document.visibilityState === 'visible') setWsTick(t => t + 1); };
    document.addEventListener('visibilitychange', handler);
    window.addEventListener('focus', handler);
    return () => {
      document.removeEventListener('visibilitychange', handler);
      window.removeEventListener('focus', handler);
    };
  }, []);

  // Improved dedup: type + taskId + actor + 10-second bucket
  const isDuplicateNotif = useCallback((notification) => {
    const bucket = Math.floor(Date.now() / 10000);
    const key = `${notification.type}:${notification.taskId || ''}:${notification.actorId || ''}:${bucket}`;
    if (recentNotifKeysRef.current.has(key)) return true;
    recentNotifKeysRef.current.add(key);
    // Auto-clean after 12 seconds (slightly over 1 bucket)
    setTimeout(() => recentNotifKeysRef.current.delete(key), 12000);
    return false;
  }, []);

  const notify = useCallback((notification) => {
    if (isDuplicateNotif(notification)) return;
    addNotification(notification);
  }, [isDuplicateNotif, addNotification]);

  // ── Task subscription ────────────────────────────────────────────────────
  useEffect(() => {
    if (!me?.id || !isAuthenticated) return;

    const unsub = base44.entities.Task.subscribe((event) => {
      const t_data = event.data || {};
      const cleanPatch = Object.fromEntries(Object.entries(t_data).filter(([, v]) => v !== undefined));

      // 1. Multi-cache sync.
      // Each list is patched with the ownership it actually represents. The old
      // version accepted a new task into EITHER list when the user was client OR
      // worker, so a task you were merely working on could be injected into the
      // list of tasks you PUBLISHED — which fed the client-side banner and the
      // "my published" tab. Ownership is now explicit.
      const updateListCache = (key, ownerField) => {
        queryClient.setQueryData([key, me.id], (old = []) => {
          if (!Array.isArray(old)) return old;
          if (event.type === 'delete') return old.filter((x) => x.id !== event.id);
          if (event.type === 'update') {
            // ── OWNERSHIP CLEARED → THE TASK LEAVES THE LIST ─────────────────
            // Each of these lists means "tasks I am the worker/client OF", so the
            // moment ownership is cleared — the worker left the job, or the
            // publisher cancelled the pick — the task no longer belongs in it.
            // Patching it in place (the old behaviour) left a phantom row behind:
            // the task stayed on My Tasks with an OPEN status, for a job that was
            // no longer the worker's at all.
            if (ownerField in cleanPatch && cleanPatch[ownerField] === null) {
              return old.filter((x) => x.id !== event.id);
            }
            const exists = old.find((x) => x.id === event.id);
            return exists ? old.map((x) => x.id === event.id ? { ...x, ...cleanPatch } : x) : old;
          }
          if (event.type === 'create' && t_data[ownerField] === me.id) {
            return [...old.filter(x => x.id !== t_data.id), t_data];
          }
          return old;
        });
      };
      updateListCache('workerTasksLayout', 'worker_id');
      updateListCache('myPublishedTasks', 'client_id');

      // ── THE OPEN TASK SHEET / DETAIL PAGE ─────────────────────────────────
      // Those screens read their own single-task cache, and NOTHING patched it on
      // a task update — only the task LISTS were kept live. So while the publisher
      // had the task open, a worker advancing the status flow (בדרך → הגעתי →
      // סיימתי) or leaving the job changed nothing on that sheet until something
      // else happened to refresh it. patchTaskCache merges into whichever shape
      // the cache currently holds; `create: false` leaves it alone when nobody has
      // this task cached.
      if (event.type === 'update') {
        patchTaskCache(queryClient, event.id, cleanPatch, { create: false });
      }

      // ── The moment I am chosen for a task ────────────────────────────────
      // `updateListCache` can only PATCH a list that already holds the task, and
      // a task I have just been given was never in my worker list before — so the
      // list kept no trace of it. The home banner is DERIVED from that list, so
      // it stayed empty until something else happened to refresh it (a return to
      // the foreground, or an action that invalidates the caches): that is why
      // being selected took so long to show.
      //
      // The event itself cannot be inserted into the list — a status change
      // carries only the fields it changed, and a half-populated task would be
      // wrong everywhere the list is read. So the list is refreshed instead, and
      // the banner appears as soon as the full task arrives.
      if (event.type === 'update' && cleanPatch.status === 'TAKEN' && cleanPatch.worker_id === me.id) {
        queryClient.invalidateQueries({ queryKey: ['workerTasksLayout', me.id] });
      }

      // A task reaching a terminal state settles its applications (credits are
      // released or consumed), and a DELETED task releases every applicant's
      // committed jobas. Refresh the committed-balance queries either way so the
      // header/wallet indicator never keeps a stale "בהתחייבות" number.
      if (event.type === 'delete' || (event.type === 'update' && TERMINAL_STATUSES.includes(t_data.status))) {
        queryClient.invalidateQueries({ queryKey: ['myLockedJobas'] });
        queryClient.invalidateQueries({ queryKey: ['myApplicationsFeed'] });
        queryClient.invalidateQueries({ queryKey: ['applications'] });
        queryClient.invalidateQueries({ queryKey: ['applications-pulse'] });
        queryClient.invalidateQueries({ queryKey: ['applicant-stats'] });
        queryClient.invalidateQueries({ queryKey: ['me'] });
      }

      // ── THE MARKETPLACE FEED, MOVED BY THE EVENT ITSELF ────────────────────
      // The feed's list was never touched by a realtime event at all, so a task
      // being taken, cancelled, repriced or boosted showed up only when that
      // list's own minute-long poll came round — the "everything syncs slowly"
      // a user sees while the rest of the app is already live. Updates and
      // deletions are applied to the cache directly; a NEW task is re-read
      // instead of inserted, because the feed is filtered (city, category,
      // brand) and only the query knows which offers belong in it.
      if (event.type === 'create') {
        if (t_data.status === 'OPEN') queryClient.invalidateQueries({ queryKey: ['allTasks'] });
      } else {
        queryClient.setQueryData(['allTasks'], (old) => {
          if (!Array.isArray(old)) return old;
          if (event.type === 'delete') return old.filter((x) => x.id !== event.id);
          if (event.type !== 'update') return old;
          if (!old.some((x) => x.id === event.id)) return old;
          // A task that is no longer open is no longer an offer.
          if (cleanPatch.status && cleanPatch.status !== 'OPEN') {
            return old.filter((x) => x.id !== event.id);
          }
          return old.map((x) => (x.id === event.id ? { ...x, ...cleanPatch } : x));
        });
      }

      // activeWorkerTask — synced across all pages via shared cache
      queryClient.setQueryData(['activeWorkerTask', me.id], (old) => {
        if (event.type === 'delete') return old?.id === event.id ? null : old;
        if (event.type === 'update' && old?.id === event.id) {
          // The banner represents an ASSIGNED, in-progress task. Anything that
          // ends the assignment clears it at once — cancellation, completion,
          // expiry, OR the worker leaving (status returns to OPEN). Waiting for
          // a "terminal" status left a stale banner up after an exit.
          if (cleanPatch.status && cleanPatch.status !== 'TAKEN') return null;
          return { ...old, ...cleanPatch };
        }
        // Not tracking yet — try to populate full task data from list caches
        if (event.type === 'update' && !old && cleanPatch.status === 'TAKEN' && cleanPatch.worker_id === me.id) {
          const allTasks = queryClient.getQueryData(['allTasks']) || [];
          const fullTask = allTasks.find(t => t.id === event.id);
          if (fullTask) return { ...fullTask, ...cleanPatch };
          const wTasks = queryClient.getQueryData(['workerTasksLayout', me.id]) || [];
          const wTask = wTasks.find(t => t.id === event.id);
          if (wTask) return { ...wTask, ...cleanPatch };
          // Fallback: partial patch — refetch for complete data
          setTimeout(() => queryClient.invalidateQueries({ queryKey: ['activeWorkerTask', me.id] }), 200);
          return cleanPatch;
        }
        return old;
      });

      // activeClientTask — synced across all pages via shared cache
      queryClient.setQueryData(['activeClientTask', me.id], (old) => {
        if (event.type === 'delete') return old?.id === event.id ? null : old;
        if (event.type === 'update' && old?.id === event.id) {
          // Same rule as the worker banner: only a TAKEN task is "active".
          if (cleanPatch.status && cleanPatch.status !== 'TAKEN') return null;
          return { ...old, ...cleanPatch };
        }
        // Not tracking yet — populate from myPublishedTasks cache (full data, just updated above)
        if (event.type === 'update' && !old && cleanPatch.status === 'TAKEN') {
          const pubTasks = queryClient.getQueryData(['myPublishedTasks', me.id]) || [];
          const fullTask = pubTasks.find(t => t.id === event.id);
          if (fullTask && fullTask.client_id === me.id) return fullTask;
        }
        return old;
      });

      // COMPLETED → refresh me + show rating (only for real-time transitions, NOT historical re-broadcasts)
      // NOTE: completeTask patches only { status, client_confirmed, completed_at } — the WS event
      // data is a PARTIAL patch without worker_id/client_id. Look up the full task from the caches
      // (just synced above) to recover ownership so the rating modal actually fires.
      if (event.type === 'update' && t_data.status === 'COMPLETED') {
        const pubTasks = queryClient.getQueryData(['myPublishedTasks', me.id]) || [];
        const wTasks = queryClient.getQueryData(['workerTasksLayout', me.id]) || [];
        const fullTask = pubTasks.find(t => t.id === event.id) || wTasks.find(t => t.id === event.id) || {};
        const ownerId = fullTask.client_id || t_data.client_id;
        const workerId = fullTask.worker_id || t_data.worker_id;
        if (ownerId === me.id || workerId === me.id) {
          queryClient.invalidateQueries({ queryKey: ['me'] });
          // Only show rating modal if this is a genuine status change (not a re-broadcast of an already-COMPLETED task)
          const prev = prevTasksRef.current[event.id];
          if (!prev || prev.status !== 'COMPLETED') {
            maybeShowRating({ ...fullTask, ...t_data, client_id: ownerId, worker_id: workerId });
          }
        }
      }

      // 2. Notifications (update events only)
      if (event.type !== 'update') return;
      const task = t_data;
      const prev = prevTasksRef.current[task.id];

      if (!prev) {
        if (task.client_id === me.id || task.worker_id === me.id) {
          prevTasksRef.current[task.id] = task;
        }
        return;
      }

      if (task.status === 'TAKEN' && task.worker_id) {
        takenWorkerRef.current[task.id] = task.worker_id;
      }

      // Client notifications
      if (task.client_id === me.id) {
        if (task.status === 'TAKEN' && prev.status !== 'TAKEN') {
          notify({ type: 'task_taken', taskTitle: task.title, taskId: task.id, actorId: task.worker_id });
        }
        if (task.worker_status && task.worker_status !== prev.worker_status) {
          if (task.worker_status === 'on_the_way') notify({ type: 'worker_on_the_way', taskTitle: task.title, taskId: task.id, actorId: task.worker_id });
          else if (task.worker_status === 'arrived') notify({ type: 'worker_arrived', taskTitle: task.title, taskId: task.id, actorId: task.worker_id });
          else if (task.worker_status === 'done') notify({ type: 'worker_done', taskTitle: task.title, taskId: task.id, actorId: task.worker_id });
        }
      }

      // TAKEN → OPEN (worker left)
      const prevWorkerId = prev.worker_id || takenWorkerRef.current[task.id];
      if (prev.status === 'TAKEN' && task.status === 'OPEN' && prevWorkerId && !task.worker_id) {
        if (task.client_id === me.id && me.id !== prevWorkerId) {
          notify({ type: 'worker_left_task', taskTitle: task.title, taskId: task.id, actorId: prevWorkerId });
        }
      }

      // Task CANCELLED → notify worker
      const workerIdForTask = takenWorkerRef.current[task.id] || prev.worker_id;
      const prevWasActiveForWorker = ACTIVE_WORKER_STATUSES.includes(prev.status);
      if (task.status === 'CANCELLED' && prevWasActiveForWorker && workerIdForTask === me.id && me.id !== task.client_id) {
        notify({ type: 'task_cancelled_worker', taskTitle: prev.title || task.title, taskId: task.id, actorId: task.client_id });
        // The full-screen cancellation popup is raised globally by useTaskAlerts
        // (mounted in GlobalPopups) so it also reaches routes outside Layout.
      }

      // Task CANCELLED → notify client
      if (task.client_id === me.id && me.id !== prev.worker_id && prev.status === 'TAKEN' && task.status === 'CANCELLED') {
        setCancelSuccessTask(task);
      }

      prevTasksRef.current[task.id] = { ...prev, ...task };
    });

    return unsub;
  }, [me?.id, isAuthenticated, queryClient, maybeShowRating, wsTick]);

  // ── ChatMessage subscription ─────────────────────────────────────────────
  useEffect(() => {
    if (!me?.id || !isAuthenticated) return;

    const unsub = base44.entities.ChatMessage.subscribe((event) => {
      if (event.type !== 'create' || !event.data) return;
      const msg = event.data;
      if (msg.sender_id === me.id) return;
      // A message belongs to exactly one conversation — only its recipient hears about it.
      if (msg.recipient_id && msg.recipient_id !== me.id) return;
      const allTasks = [...(myPublishedTasksRef.current || []), ...(workerTasksRef.current || [])];
      const task = allTasks.find((t) => t.id === msg.task_id);
      if (!task) return;
      setUnreadMessages((prev) => prev + 1);
      notify({ type: 'new_message', senderName: msg.sender_name, preview: chatMessagePreview(msg.content, t), taskId: msg.task_id, actorId: msg.sender_id });
    });

    return unsub;
  }, [me?.id, isAuthenticated, wsTick]);

  // ── CreditTransaction subscription ──────────────────────────────────────
  useEffect(() => {
    if (!me?.id || !isAuthenticated) return;

    const unsub = base44.entities.CreditTransaction.subscribe((event) => {
      if (event.type !== 'create' || !event.data) return;
      const tx = event.data;
      if (tx.user_id !== me.id) return;
      // Update credits in cache directly from the transaction's balance_after (avoids refetch)
      if (tx.balance_after != null) {
        queryClient.setQueryData(['me'], (old) => old ? { ...old, worker_credits: tx.balance_after } : old);
      }
      // A Loyalty_Reward is announced by its own celebration popup
      // (useLoyaltyBonus → LoyaltyBonusPopup), which reveals the amount as a
      // surprise. Raising a banner here as well would double the same news.
    });

    return unsub;
  }, [me?.id, isAuthenticated, queryClient, wsTick]);

  // ── Review subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!me?.id || !isAuthenticated) return;

    const unsub = base44.entities.Review.subscribe((event) => {
      if (event.type !== 'create' || !event.data) return;
      if (event.data.reviewee_id !== me.id) return;
      notify({ type: 'new_review', taskId: event.data.task_id, rating: event.data.rating, actorId: event.data.reviewer_id, preview: t('review_received_notif').replace('{n}', event.data.rating) });
    });

    return unsub;
  }, [me?.id, isAuthenticated, wsTick]);

  // ── TaskApplication subscription ────────────────────────────────────────
  useEffect(() => {
    if (!me?.id || !isAuthenticated) return;

    const unsub = base44.entities.TaskApplication.subscribe((event) => {
      const appData = event.data || {};
      let prevAppStatus = null;

      // Update/delete events may contain only id/status, without worker_id.
      // Refresh after application settlement too, not only the earlier task event.
      if (!appData.worker_id || appData.worker_id === me.id) {
        queryClient.invalidateQueries({ queryKey: ['myLockedJobas', me.id] });
        // The credits that were locked by this application are released the
        // moment it is declined or cancelled, so every surface that shows a
        // locked figure is refreshed here — not only on its own minute-long poll.
        // `lockedPopupTasks` backs the "locked credits" popup, which kept showing
        // tasks whose applications had already been settled.
        queryClient.invalidateQueries({ queryKey: ['lockedPopupTasks'] });
        // The canonical applications list — ['myApplications', me.id] was a second
        // cache of this same list and no longer exists.
        queryClient.invalidateQueries({ queryKey: ['myApplicationsFeed', me.id] });
      }

      // Sync applications-pulse cache
      if (appData.task_id) {
        queryClient.setQueryData(['applications-pulse', appData.task_id], (old = []) => {
          if (event.type === 'create') return old.find((a) => a.id === appData.id) ? old : [...old, appData];
          if (event.type === 'update') return old.map((a) => a.id === appData.id ? { ...a, ...appData } : a);
          if (event.type === 'delete') return old.filter((a) => a.id !== appData.id);
          return old;
        });
      }

      // ── ACTIVE-APPLICANT COUNT — one global sync, every task cache ─────────
      // This is the SINGLE place the applicant count is kept live. A cancelled
      // or rejected application must drop out of the task's `applicants` array
      // EVERYWHERE at once (feed, My Tasks, task sheet, the orange indicator),
      // not only on the screen that happened to own the handler. Counting is
      // derived from the array length, so pruning it here updates all of them.
      if (appData.task_id) {
        const ACTIVE = ['pending', 'approved'];
        const INACTIVE = ['cancelled', 'rejected', 'declined'];

        const patchApplicants = (old) => {
          if (!Array.isArray(old)) return old;
          return old.map((t) => {
            if (!t || t.id !== appData.task_id) return t;
            const list = Array.isArray(t.applicants) ? t.applicants : [];
            const without = list.filter((a) => a.worker_id !== appData.worker_id);
            if (event.type === 'create') {
              return { ...t, applicants: [...without, { worker_id: appData.worker_id, worker_name: appData.worker_name }] };
            }
            if (event.type === 'delete') return { ...t, applicants: without };
            if (event.type === 'update') {
              if (INACTIVE.includes(appData.status)) return { ...t, applicants: without };
              if (ACTIVE.includes(appData.status)) {
                return without.length === list.length
                  ? t
                  : { ...t, applicants: [...without, { worker_id: appData.worker_id, worker_name: appData.worker_name }] };
              }
            }
            return t;
          });
        };

        // Task-bearing caches the applicant count is derived from.
        const CACHE_KEYS = [
          ['allTasks'], ['myTasksPage', me.id],
          ['workerTasksLayout', me.id], ['myPublishedTasks', me.id],
          ['appliedTasksData', me.id], ['lockedPopupTasks'],
        ];
        for (const key of CACHE_KEYS) {
          queryClient.setQueryData(key, (old) => (Array.isArray(old) ? patchApplicants(old) : old));
        }
        // The task sheet holds a single task object under ['task', id].
        queryClient.setQueryData(['task', appData.task_id], (old) => {
          const patched = patchApplicants(old ? [old] : []);
          return Array.isArray(patched) && patched.length ? patched[0] : old;
        });
      }

      // Detect approved → rejected (revocation)
      if (event.type === 'update' && appData.worker_id === me.id) {
        const appId = event.id || appData.id;
        const prevStatus = appStatusRef.current[appId];
        prevAppStatus = prevStatus;
        appStatusRef.current[appId] = appData.status;
        if (prevStatus === 'approved' && appData.status === 'rejected') {
          const allTasks = [...(myPublishedTasksRef.current || []), ...(workerTasksRef.current || [])];
          const relatedTask = allTasks.find((t) => t.id === appData.task_id);
          setRevokedTask(relatedTask || { id: appData.task_id, title: appData.task_title || 'משימה' });
        }
      }

      if (event.type === 'create' && appData.task_id) {
        const isMyTask = myPublishedTasksRef.current.some((t) => t.id === appData.task_id);
        const iAmApplicant = appData.worker_id === me.id;
        if (isMyTask && !iAmApplicant) {
          const task = myPublishedTasksRef.current.find((t) => t.id === appData.task_id);
          notify({ type: 'application_received', taskTitle: task?.title || 'משימה', taskId: appData.task_id, actorId: appData.worker_id });
        }
        if (iAmApplicant && !isMyTask) {
          const appliedTask = workerTasksRef.current.find((t) => t.id === appData.task_id);
          notify({ type: 'application_sent', taskTitle: appliedTask?.title || appData.task_title || 'משימה', taskId: appData.task_id, actorId: me.id });
        }
      } else if (event.type === 'update') {
        if (appData.status === 'rejected' && appData.worker_id === me.id) {
          const isMyOwnTask = myPublishedTasksRef.current.some((t) => t.id === appData.task_id);
          if (isMyOwnTask) return;
          if (prevAppStatus !== 'approved') {
            const allTasks = [...(myPublishedTasksRef.current || []), ...(workerTasksRef.current || [])];
            const rejectedTask = allTasks.find((t) => t.id === appData.task_id);
            notify({ type: 'application_rejected', taskTitle: rejectedTask?.title || 'משימה', taskId: appData.task_id, actorId: appData.task_id });
          }
        }
      }
    });

    return unsub;
  }, [me?.id, isAuthenticated, queryClient, wsTick]);
}