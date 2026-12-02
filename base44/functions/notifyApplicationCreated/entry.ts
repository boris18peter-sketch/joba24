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

    if (!data || !data.task_id || !data.worker_id) {
      return Response.json({ sent: 0, reason: 'Missing task_id or worker_id' });
    }

    // Get task to find the client
    const tasks = await base44.asServiceRole.entities.Task.filter({ id: data.task_id });
    const task = tasks[0];
    if (!task || !task.client_id) {
      return Response.json({ sent: 0, reason: 'Task or client not found' });
    }

    // Don't notify if worker is the same as client
    if (data.worker_id === task.client_id) {
      return Response.json({ sent: 0, reason: 'Worker is the client' });
    }

    // Get client's FCM tokens
    const users = await base44.asServiceRole.entities.User.filter({ id: task.client_id });
    const client = users[0];
    if (!client || !client.fcm_tokens || !client.fcm_tokens.length) {
      return Response.json({ sent: 0, reason: 'No device tokens' });
    }

    // ── Route through NotificationManager (segmentation, cooldown, logging) ──
    const result = await base44.asServiceRole.functions.invoke('notificationManager', {
      event_key: 'application_created',
      user_ids: [task.client_id],
      task_id: task.id,
      variables: {
        worker_name: data.worker_name || 'עובד',
        task_title: task.title || '',
        task_id: task.id,
        worker_id: data.worker_id,
      },
    });

    return Response.json({ sent: true, result: result?.data ?? null });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});