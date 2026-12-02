import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { resolveBrandFromRequest } from '../../shared/brandContext.ts';

/**
 * trackReferralClick — Track referral link clicks AND app downloads/installs.
 *
 * - count_click=true: increments referral_clicks counter (called once per session, client-controlled)
 * - device_id: creates a ReferralEvent record (idempotent per device) to track the download
 *   even before the user registers. This lets us attribute app opens to agents.
 *
 * ── WHY IT IS VALIDATED, NOT JUST TRUSTED ──────────────────────────────────
 * This endpoint runs BEFORE anyone signs in (it is the first thing a referral
 * link does), so it cannot require an account. It can, however, refuse input
 * that cannot be genuine:
 *
 *   · the agent code must be well formed AND belong to a real agent, so no junk
 *     records or click counters can be created for codes that do not exist;
 *   · the device id must look like the app's own id, not arbitrary text;
 *   · one agent can only create a bounded number of download events per hour, so
 *     a script cannot inflate the funnel (and the admin push it triggers) at will.
 */
const AGENT_CODE_RE = /^[A-Za-z0-9_-]{2,40}$/;
const DEVICE_ID_RE = /^[A-Za-z0-9_.:-]{4,80}$/;
const MAX_EVENTS_PER_AGENT_PER_HOUR = 100;

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);

    const body = await req.json().catch(() => ({}));
    const { agent_code, device_id, count_click } = body || {};

    if (!agent_code) return Response.json({ error: 'Missing agent_code' }, { status: 400 });
    if (typeof agent_code !== 'string' || !AGENT_CODE_RE.test(agent_code)) {
      return Response.json({ error: 'Invalid agent_code' }, { status: 400 });
    }
    const deviceId = typeof device_id === 'string' && DEVICE_ID_RE.test(device_id) ? device_id : null;

    // The code must belong to a real agent — a click or download for an unknown
    // code is not an event, it is noise (or a forgery).
    const agents = await base44.asServiceRole.entities.User.filter({ agent_code }, '-created_date', 1);
    const agent = agents[0];
    if (!agent) return Response.json({ success: true, ignored: 'unknown_agent' });

    // Increment click counter only when explicitly requested (once per session, client-side)
    // Can't use updateMany on User (restricted) — fetch then update individually
    if (count_click) {
      await base44.asServiceRole.entities.User.update(agent.id, {
        referral_clicks: (agent.referral_clicks || 0) + 1,
      });
    }

    // Create a ReferralEvent for this device (idempotent — only if not already exists)
    if (deviceId) {
      // Attribution only — which Brand's surface the click came from, resolved
      // from the request host, never from client input.
      const brand = await resolveBrandFromRequest(base44, req).catch(() => null);
      const existing = await base44.asServiceRole.entities.ReferralEvent.filter({
        agent_code,
        device_id: deviceId,
      }, '-created_date', 1);

      if (existing.length === 0) {
        // Per-agent ceiling, so a script cannot create download events (and the
        // admin push each one triggers) faster than real installs ever arrive.
        const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        const recent = await base44.asServiceRole.entities.ReferralEvent.filter({
          agent_code,
          created_date: { $gte: hourAgo },
        }, '-created_date', MAX_EVENTS_PER_AGENT_PER_HOUR + 1);
        if (recent.length > MAX_EVENTS_PER_AGENT_PER_HOUR) {
          console.warn(`trackReferralClick: rate limit hit for agent=${agent_code}`);
          return Response.json({ success: true, throttled: true });
        }

        await base44.asServiceRole.entities.ReferralEvent.create({
          agent_code,
          device_id: deviceId,
          event_type: 'download',
          registered: false,
          brand_id: brand?.brandId || null,
        });
        console.log(`trackReferralClick: created ReferralEvent for agent=${agent_code} device=${deviceId}`);

        // ── Notify all admins about the new download ──
        try {
          const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' }, '-created_date', 10);
          const adminIds = admins.filter(a => a.fcm_tokens?.length > 0).map(a => a.id);
          if (adminIds.length > 0) {
            await base44.asServiceRole.functions.invoke('sendPushNotification', {
              user_ids: adminIds,
              title: 'הורדה חדשה של האפליקציה! 📱',
              body: `הורדה חדשה דרך סוכן ${agent_code}. סה"כ הורדות מצטברות.`,
              url: '/admin?tab=referrals',
              tag: `admin_new_download_${deviceId}`,
            });
            console.log(`trackReferralClick: notified ${adminIds.length} admin(s) about new download`);
          }
        } catch (e) {
          console.error('trackReferralClick: failed to notify admins:', e);
        }
      }
    }

    return Response.json({ success: true });
  } catch (error) {
    console.error('trackReferralClick error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}