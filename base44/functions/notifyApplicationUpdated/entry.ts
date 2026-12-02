import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { isServiceRoleCall, forbidden } from '../../shared/internalAuth.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // ── WORKFLOW / SERVICE CALLERS ONLY ─────────────────────────────────────
    // This endpoint turns a request payload into a real push, so it must only
    // ever run for the event workflow that owns it.
    if (!isServiceRoleCall(req)) return forbidden('Service role only');
    const { data, event } = await req.json();

    if (!data || !data.task_id || !data.worker_id || !data.status) {
      return Response.json({ error: 'Invalid payload' }, { status: 400 });
    }

    // Only notify on approved status — rejected/revoked is handled exclusively by notifyApplicationRevoked
    // This prevents duplicate pushes when an approved application gets rejected (revoked)
    if (data.status !== 'approved') {
      return Response.json({ sent: false, reason: `Status ${data.status} not notifiable here` });
    }

    // Get worker's FCM tokens
    const users = await base44.asServiceRole.entities.User.filter({ id: data.worker_id });
    const worker = users[0];
    if (!worker || !worker.fcm_tokens || !worker.fcm_tokens.length) {
      return Response.json({ sent: 0, reason: 'No device tokens' });
    }

    // ── Route through NotificationManager ──
    const result = await base44.asServiceRole.functions.invoke('notificationManager', {
      event_key: 'application_approved',
      user_ids: [data.worker_id],
      task_id: data.task_id,
      variables: {
        task_title: data.task_title || '',
        task_id: data.task_id,
        worker_id: data.worker_id,
      },
    });

    return Response.json({ sent: true, result: result?.data ?? null });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});