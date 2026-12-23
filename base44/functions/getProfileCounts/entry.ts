import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * getProfileCounts — the profile's two numbers, counted for real.
 *
 * ── WHY THIS IS NOT A CLIENT-SIDE count() ──────────────────────────────────
 * The profile used to derive "tasks posted" from a 50-record LIST, so anyone
 * past 50 saw a number that stopped at 50 (a publisher with 98 tasks read 50,
 * and the capped figure was shown for the first seconds of every visit before
 * anything corrected it). The client-side count that was added to fix that is
 * evaluated against the Task entity's read rules, where it can fail and fall
 * straight back to the capped list — the same wrong number again.
 *
 * Counted here with the service role, it cannot: it is the real total, it is
 * the same definition the public profile uses (every task this account
 * published; every task it completed as a worker), and it costs no records.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    // Another member's counts are public (the public profile shows them), so a
    // caller may name one; with no id it is the caller's own profile.
    const userId = typeof body?.userId === 'string' && body.userId ? body.userId : user.id;

    const [posted, completed] = await Promise.all([
      base44.asServiceRole.entities.Task.count({ client_id: userId }),
      base44.asServiceRole.entities.Task.count({ worker_id: userId, status: 'COMPLETED' }),
    ]);

    return Response.json({ posted, completed });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}