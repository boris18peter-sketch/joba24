import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

/**
 * Meta Conversions API — the server-side twin of the website pixel.
 *
 * It is called by the browser for the conversion events only, with the SAME
 * event id the pixel used, so Meta counts one conversion instead of two. It
 * never invents an event: an unknown name, an unsigned caller or a URL that is
 * not this app's own is refused.
 *
 * The access token is a backend secret. Until META_CAPI_ACCESS_TOKEN is set the
 * function answers { ok: false, skipped: 'missing_access_token' } — it never
 * fails the caller, and it never pretends a conversion was delivered.
 */

// Joba24 Business Portfolio pixel — the same id the website pixel uses, so the
// browser event and its server twin land in ONE dataset.
const PIXEL_ID = '1464029631951268';
const GRAPH_VERSION = 'v21.0';

// Only these ever travel server-side — the same set the browser may report.
const ALLOWED_EVENTS = new Set([
  'CompleteRegistration',
  'WorkerProfileCompleted',
  'TaskPublished',
  'SubmitApplication',
  'FirstApplicationReceived',
  'WorkerSelected',
  'TaskCompleted',
]);

// A strict parameter whitelist, enforced here as well as in the browser, so a
// crafted request cannot push a task description, an address or any personal
// detail into Meta.
const ALLOWED_PARAMS = new Set([
  'category',
  'city',
  'urgency',
  'source',
  'content_type',
  'currency',
  'value',
  'task_value',
  'payment_value',
  'platform',
  'user_role',
]);

const ALLOWED_ORIGINS = ['https://joba24.com', 'https://joba24.base44.app'];

function sanitizeCustomData(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const [key, raw] of Object.entries(input)) {
    if (!ALLOWED_PARAMS.has(key)) continue;
    if (raw === null || raw === undefined) continue;
    if (typeof raw === 'number') {
      if (Number.isFinite(raw)) out[key] = raw;
    } else {
      const value = String(raw).trim();
      if (value) out[key] = value.slice(0, 100);
    }
  }
  return out;
}

const CANONICAL_SITE = 'https://joba24.com';

/**
 * TEMPORARY TEST EVENTS. When the caller supplies a Meta test code, the event is
 * sent with it: it lands in the pixel's Test Events feed and is NOT counted as a
 * production conversion. Only the shape of a real test code is accepted, so a
 * crafted request cannot smuggle anything else into the payload.
 */
function safeTestEventCode(value: unknown): string {
  const code = String(value || '').trim().toUpperCase();
  return /^[A-Z0-9]{4,32}$/.test(code) ? code : '';
}

/**
 * Meta REQUIRES event_source_url on a website event and rejects the entire
 * request without it. Dropping an unknown origin here therefore did not make the
 * event safer, it made it impossible: a preview or staging deployment of this
 * same app produced no server-side events at all, every call came back 400, and
 * the failure was invisible because the caller never waits for the answer.
 *
 * A known origin is kept as-is. Any other deployment of this app keeps its path
 * and is attributed to the canonical site, so the server leg works wherever the
 * visitor actually is. The query string is always dropped: during an OAuth
 * return it can carry an access token.
 */
function safeSourceUrl(value: string): string {
  try {
    const url = new URL(String(value));
    const origin = ALLOWED_ORIGINS.includes(url.origin) ? url.origin : CANONICAL_SITE;
    return `${origin}${url.pathname || '/'}`.slice(0, 500);
  } catch {
    return `${CANONICAL_SITE}/`;
  }
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth
      .me()
      .catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const eventName = String(body.event_name || '').trim();
    const eventId = String(body.event_id || '').trim();

    if (!ALLOWED_EVENTS.has(eventName)) {
      return Response.json({ ok: false, error: 'Unsupported event' }, { status: 400 });
    }
    if (!eventId || eventId.length > 120) {
      return Response.json({ ok: false, error: 'event_id is required' }, { status: 400 });
    }

    const accessToken = secrets.get('META_CAPI_ACCESS_TOKEN');
    if (!accessToken) {
      // Expected state until the token is configured. Nothing is claimed.
      return Response.json({ ok: false, skipped: 'missing_access_token' });
    }

    const headers = req.headers;
    const userData = {
      client_ip_address:
        headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('cf-connecting-ip') || '',
      client_user_agent: headers.get('user-agent') || '',
    };
    const fbp = String(body.fbp || '').slice(0, 200);
    const fbc = String(body.fbc || '').slice(0, 200);
    if (fbp) userData.fbp = fbp;
    if (fbc) userData.fbc = fbc;

    // Meta refuses an event that carries no customer-information parameter at
    // all. The browser normally supplies the pixel's own `_fbp`, but when it has
    // none and no request headers are available, sending would only produce a
    // guaranteed rejection — so this is reported as skipped instead.
    const hasIdentifier =
      !!userData.fbp || !!userData.fbc || !!userData.client_ip_address || !!userData.client_user_agent;
    if (!hasIdentifier) {
      return Response.json({ ok: false, skipped: 'no_matching_parameters' });
    }

    const event = {
      event_name: eventName,
      event_time: Math.floor(Date.now() / 1000),
      event_id: eventId,
      action_source: 'website',
      user_data: userData,
      custom_data: sanitizeCustomData(body.custom_data),
    };

    event.event_source_url = safeSourceUrl(body.event_source_url);
    const testEventCode = safeTestEventCode(body.test_event_code);

    // ── PREFLIGHT ────────────────────────────────────────────────────────────
    // Everything is validated and the exact payload is built, but nothing is
    // sent. This is how the server leg is verified WITHOUT inventing a
    // conversion in the dataset.
    if (body.dry_run === true) {
      return Response.json({
        ok: true,
        dry_run: true,
        event_name: event.event_name,
        event_id: event.event_id,
        action_source: event.action_source,
        event_source_url: event.event_source_url,
        custom_data: event.custom_data,
        test_event_code: testEventCode || null,
        user_data_keys: Object.keys(event.user_data),
      });
    }

    const response = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${PIXEL_ID}/events`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: [event],
          access_token: accessToken,
          partner_agent: 'Base44',
          ...(testEventCode ? { test_event_code: testEventCode } : {}),
        }),
        signal: AbortSignal.timeout(10000),
      },
    );

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      return Response.json(
        { ok: false, error: result?.error?.message || 'Meta rejected the event' },
        { status: 502 },
      );
    }

    return Response.json({ ok: true, received: result?.events_received ?? 0 });
  } catch (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }
}