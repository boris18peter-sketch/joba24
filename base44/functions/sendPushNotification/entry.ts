import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getAuthenticatedUser, isServiceRoleCall, unauthorized, forbidden } from '../../shared/internalAuth.ts';
import { validRecordIds } from '../../shared/recordIds.ts';
import { sendPushToUsers } from '../../shared/pushSender.ts';

/**
 * sendPushNotification — the direct push endpoint.
 *
 * The FCM transport itself lives in `shared/pushSender.ts`, because the path
 * every real notification takes (`notificationManager`) now calls it IN PROCESS
 * instead of invoking this function as a second, nested function call. This
 * endpoint stays for the callers that address it directly: the admin dashboard's
 * manual send, and the few in-app actions that push on the user's own behalf.
 *
 * ── WHO MAY ADDRESS WHOM ───────────────────────────────────────────────────
 * Service callers (another function, a workflow, a schedule) may address any
 * recipient, because the content they send is built server-side.
 *
 * A SIGNED-IN USER may not. The endpoint used to accept any authenticated caller
 * with any `user_ids` and any title/body/link, so any free account could push
 * "Joba24 Support: verify your account at attacker.example" to every user id it
 * could collect — phishing through the highest-trust channel the app has.
 *
 * The user path is now limited to the one real in-app use case: a participant of
 * a task notifying the OTHER participant of that same task. The caller proves
 * participation with `task_id`, the task is read from the database (never from
 * the request), and every recipient must be one of its two participants.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const payload = await req.json().catch(() => ({}));
    const { user_ids, title, body, url, tag, task_id } = payload || {};

    if (!user_ids || !user_ids.length || !title) {
      return Response.json({ error: 'Missing required fields: user_ids, title' }, { status: 400 });
    }

    // Only real record IDs may reach the query: the entity layer rejects an
    // `$in` list containing anything else, and it rejects the WHOLE list — so one
    // demo/legacy id would otherwise fail the send for every real recipient.
    const requestedIds = Array.isArray(user_ids) ? user_ids : [user_ids];
    const safeIds = validRecordIds(requestedIds);
    if (!safeIds.length) {
      return Response.json({ sent: 0, reason: 'No valid recipient ids' });
    }

    // ── The signed-in-user path ────────────────────────────────────────────
    // The user is resolved BEFORE the service header is considered, so a user
    // who adds that header to their own request is still treated as a user.
    const caller = await getAuthenticatedUser(base44);
    if (caller) {
      if (caller.role !== 'admin') {
        if (!task_id) return forbidden('task_id is required');
        const tasks = await base44.asServiceRole.entities.Task.filter({ id: task_id });
        const task = tasks?.[0];
        if (!task) return forbidden('Unknown task');
        const participants = [task.client_id, task.worker_id].filter(Boolean);
        if (!participants.includes(caller.id)) {
          return forbidden('Not a participant of this task');
        }
        if (safeIds.some((id) => !participants.includes(id))) {
          return forbidden('Recipients must be participants of this task');
        }
      }
    } else if (!isServiceRoleCall(req)) {
      console.warn('[Push] Rejected unauthenticated invocation');
      return unauthorized();
    }

    const result = await sendPushToUsers({ base44, userIds: safeIds, title, body, url, tag });

    if (result.reason === 'fcm_not_configured') {
      return Response.json({ error: 'FCM not configured — missing Firebase secrets' }, { status: 500 });
    }

    return Response.json({
      sent: result.sent,
      failed: result.failed,
      totalTokens: result.totalTokens,
      reason: result.reason,
      message: `Successfully sent ${result.sent} notifications, ${result.failed} failed`,
    });
  } catch (error: any) {
    console.error('sendPushNotification error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});