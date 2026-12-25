import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * deleteMyAccount — the account deletion the privacy page promises.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * The privacy page's delete button called `base44.auth.deleteAccount()`, which
 * does not exist in the SDK. The call always threw, the catch quietly set a
 * flag on the profile, and nothing was deleted: the person stayed in App Users
 * with their name, photo, tasks and chats intact, while the screen told them
 * the account was gone. This function is the real deletion.
 *
 * ── WHO IT CAN DELETE ───────────────────────────────────────────────────────
 * ONLY the caller's own account. The id comes from the verified session
 * (`auth.me()`), never from the request body, so no id in a payload can make it
 * delete somebody else. Anonymous callers get 401. A `confirm: true` flag is
 * required so an accidental or scripted call cannot wipe an account.
 *
 * ── WHAT IT DOES ────────────────────────────────────────────────────────────
 * Removes the person's records (tasks they published, applications, chat
 * messages, reviews, presence, push history, support thread, Live Activity
 * rows), scrubs their name out of other people's task applicant lists, deletes
 * the account record itself, and finally removes any pre-launch signup left
 * under the same email. Transaction/credit rows are deliberately kept — the
 * privacy copy promises they are retained for 7 years as a legal requirement —
 * and so is the account id inside them, which is what prevents duplicates.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user?.id) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== true) {
      return Response.json({ error: 'confirmation_required' }, { status: 400 });
    }

    const svc = base44.asServiceRole;
    const uid = user.id; // the session's id — never a value from the body
    const removed: Record<string, number> = {};

    const drop = async (entity: string, query: Record<string, any>) => {
      try {
        const rows = await svc.entities[entity].filter(query, '-created_date', 500);
        const ids = (rows || []).map((r: any) => r.id).filter(Boolean);
        if (ids.length) {
          await svc.entities[entity].deleteMany({ id: { $in: ids } });
          removed[entity] = (removed[entity] || 0) + ids.length;
        }
      } catch (e) {
        console.error(`deleteMyAccount: ${entity} failed`, (e as Error)?.message);
      }
    };

    // ── THE NAME EMBEDDED IN OTHER PEOPLE'S TASKS ───────────────────────────
    // A task stores its applicants as a copy inside the task record, so deleting
    // TaskApplication rows alone would leave the person's name sitting in other
    // publishers' tasks. Read the applications first, then rewrite those tasks
    // without them — bounded, and only the records that actually changed.
    const myApplications = await svc.entities.TaskApplication
      .filter({ worker_id: uid }, '-created_date', 500)
      .catch(() => []);
    const appliedTaskIds = [...new Set((myApplications || []).map((a: any) => a.task_id).filter(Boolean))].slice(0, 200);
    if (appliedTaskIds.length) {
      const affected = await svc.entities.Task
        .filter({ id: { $in: appliedTaskIds } }, '-created_date', 200)
        .catch(() => []);
      const updates = (affected || [])
        .filter((task: any) => Array.isArray(task.applicants) && task.applicants.some((a: any) => a?.worker_id === uid))
        .map((task: any) => ({
          id: task.id,
          applicants: task.applicants.filter((a: any) => a?.worker_id !== uid),
        }));
      if (updates.length) {
        await svc.entities.Task.bulkUpdate(updates).catch(() => {});
      }
    }

    // ── THEIR OWN RECORDS ───────────────────────────────────────────────────
    await drop('Task', { client_id: uid });
    await drop('TaskApplication', { worker_id: uid });
    await drop('TaskApplication', { client_id: uid });
    await drop('ChatMessage', { sender_id: uid });
    await drop('Review', { reviewer_id: uid });
    await drop('Review', { reviewee_id: uid });
    await drop('UserPresence', { user_id: uid });
    await drop('NotificationLog', { user_id: uid });
    await drop('SupportMessage', { user_id: uid });
    await drop('LiveActivityToken', { user_id: uid });
    await drop('LiveActivityState', { user_id: uid });
    await drop('LiveActivityDispatch', { user_id: uid });
    await drop('LiveActivityDeviceEvent', { user_id: uid });
    await drop('LiveActivityEvent', { user_id: uid });

    // Tasks they WORKED ON belong to their publisher — the task stays, the
    // person's identity comes off it.
    try {
      await svc.entities.Task.updateMany(
        { worker_id: uid },
        { $set: { worker_id: null, worker_name: 'משתמש שנמחק', contactPhone: null, worker_rating: null, worker_verified: false } }
      );
      await svc.entities.Task.updateMany(
        { signal_worker_id: uid },
        { $set: { signal_worker_id: null, signal_worker_name: 'משתמש שנמחק' } }
      );
    } catch (e) {
      console.error('deleteMyAccount: task detach failed', (e as Error)?.message);
    }

    // Referral attribution rows: the agent keeps the attribution, the person's
    // email and name come off it.
    try {
      const referrals = await svc.entities.ReferralEvent.filter({ user_id: uid }, '-created_date', 100);
      const referralUpdates = (referrals || []).map((r: any) => ({ id: r.id, user_email: '', user_name: '' }));
      if (referralUpdates.length) await svc.entities.ReferralEvent.bulkUpdate(referralUpdates);
    } catch (e) {
      console.error('deleteMyAccount: referral scrub failed', (e as Error)?.message);
    }

    // A pre-launch signup under the same address is another row carrying this
    // person's name and email — "no account left under my email" covers it.
    try {
      if (user.email) await svc.entities.EarlySignup.deleteMany({ email: user.email });
    } catch (e) {
      console.error('deleteMyAccount: early signup failed', (e as Error)?.message);
    }

    // ── THE ACCOUNT ITSELF ──────────────────────────────────────────────────
    // This is what takes the person out of App Users and ends the identity that
    // could sign in again. If the platform refuses the delete, the account is
    // anonymized instead — name, photo, phone, ID and social handles cleared,
    // blocked — and the call reports success only when one of the two happened.
    let accountDeleted = false;
    try {
      await svc.entities.User.delete(uid);
      accountDeleted = true;
    } catch (e) {
      console.error('deleteMyAccount: user delete failed, anonymizing', (e as Error)?.message);
      await svc.entities.User.update(uid, {
        full_name: 'משתמש שנמחק',
        display_name: '',
        phone: '',
        bio: '',
        profession: '',
        profile_photo: '',
        profile_photos: [],
        profile_media: [],
        intro_video_url: '',
        id_number: '',
        id_photo_url: '',
        certificates: [],
        certificate_files: [],
        fcm_tokens: [],
        instagram_username: '',
        facebook_username: '',
        tiktok_username: '',
        is_blocked: true,
        account_deleted: true,
      });
    }

    return Response.json({ ok: true, account_deleted: accountDeleted, removed });
  } catch (error) {
    console.error('deleteMyAccount error:', (error as Error)?.message);
    return Response.json({ error: (error as Error)?.message || 'delete_failed' }, { status: 500 });
  }
}