import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { isServiceRoleCall, forbidden } from '../../shared/internalAuth.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // ── WORKFLOW / SERVICE CALLERS ONLY ─────────────────────────────────────
    // This endpoint turns a request payload into a real push, so it must only
    // ever run for the event workflow that owns it. Without this check anyone
    // could POST a fabricated message and have the app's own notification
    // pipeline deliver attacker-chosen wording (and a fake sender name) to real
    // users.
    if (!isServiceRoleCall(req)) return forbidden('Service role only');
    const { data, event } = await req.json();

    if (!data || !data.task_id || !data.sender_id || !data.content) {
      return Response.json({ error: 'Invalid payload' }, { status: 400 });
    }

    // Get task to find both client and worker
    const tasks = await base44.asServiceRole.entities.Task.filter({ id: data.task_id });
    const task = tasks[0];
    if (!task) {
      return Response.json({ sent: 0, reason: 'Task not found' });
    }

    // Determine who to notify. The message carries its own recipient, which is
    // the only reliable source once several applicants chat on one task —
    // falling back to client/worker only covers pre-thread messages.
    const isSenderClient = data.sender_id === task.client_id;
    const targetUserId = data.recipient_id || (isSenderClient ? task.worker_id : task.client_id);

    if (!targetUserId) {
      return Response.json({ sent: 0, reason: 'No recipient' });
    }

    // Don't notify if no other party (e.g., task has no worker yet)
    if (targetUserId === data.sender_id) {
      return Response.json({ sent: 0, reason: 'Self message' });
    }

    // Get recipient's FCM tokens
    const users = await base44.asServiceRole.entities.User.filter({ id: targetUserId });
    const recipient = users[0];
    if (!recipient || !recipient.fcm_tokens || !recipient.fcm_tokens.length) {
      return Response.json({ sent: 0, reason: 'No device tokens' });
    }

    // Friendly preview for media messages instead of raw file URLs
    let preview = data.content || '';
    if (preview.startsWith('[img]')) {
      preview = 'נשלחה תמונה';
    } else if (preview.startsWith('[audio]')) {
      preview = 'נשלחה הודעה קולית';
    } else if (preview.length > 80) {
      preview = preview.substring(0, 80) + '...';
    }

    // ── Route through NotificationManager ──
    const result = await base44.asServiceRole.functions.invoke('notificationManager', {
      event_key: 'new_chat_message',
      user_ids: [targetUserId],
      task_id: data.task_id,
      variables: {
        sender_name: data.sender_name || 'מישהו',
        message_preview: preview,
        task_id: data.task_id,
      },
    });

    return Response.json({ sent: true, result: result?.data ?? result });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});