import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

// Native OAuth token handshake.
//
// On mobile (Capacitor) we open OAuth in the system browser. After auth the
// backend redirects to /auth-callback (loaded in the external browser), which
// calls this function with action='store' to persist the access_token keyed by
// a random `sid`. The native app polls action='poll' with the same sid until
// the token arrives, then reloads to authenticate.
//
// This avoids relying on the `joba24://` custom scheme, which is registered in
// the iOS Info.plist but cannot be registered in the Android manifest (Base44
// builds Android and the manifest isn't editable). The server handshake works
// identically on both platforms.
//
// ── THE HANDSHAKE IS BOUND TO THE DEVICE THAT STARTED IT ────────────────────
// The sid travels inside the OAuth `from_url`, so it can leak (Referer, history,
// provider logs, a shared screen). On its own it must therefore be worthless:
//
//   begin → the app registers the sid together with a random poll key that
//           NEVER enters a URL. Only the hash of that key is stored.
//   store → accepted only for a sid that was begun, so a caller who merely
//           knows a sid cannot plant a token in someone else's handshake.
//   poll  → returns the token only to a caller that presents the poll key.
//
// A leaked sid can therefore neither collect the victim's token nor hand them
// an attacker's session. Repeated wrong polls destroy the handshake.
const HANDSHAKE_TTL_MS = 10 * 60 * 1000;
const MAX_POLL_ATTEMPTS = 20;

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameHash(a: string, b: string) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;
    const body = await req.json().catch(() => ({}));
    const { action, sid, token } = body || {};
    const key = typeof body?.key === 'string' ? body.key : '';
    const sidStr = typeof sid === 'string' && sid.length >= 8 ? sid : null;

    const purgeExpired = async () => {
      try {
        const cutoff = new Date(Date.now() - HANDSHAKE_TTL_MS).toISOString();
        await svc.entities.OAuthHandshake.deleteMany({ created_date: { $lt: cutoff } });
      } catch {}
    };

    if (action === 'begin') {
      if (!sidStr || key.length < 16) {
        return Response.json({ error: 'sid and key required' }, { status: 400 });
      }
      await purgeExpired();
      // Never replace an existing handshake. A caller who learned a sid must not
      // be able to take over the attempt it belongs to.
      const existing = await svc.entities.OAuthHandshake.filter({ sid: sidStr }, '-created_date', 1);
      if (existing && existing[0]) return Response.json({ ok: true, existing: true });
      await svc.entities.OAuthHandshake.create({
        sid: sidStr,
        token: '',
        poll_hash: await sha256(key),
        attempts: 0,
      });
      return Response.json({ ok: true });
    }

    if (action === 'store') {
      if (!token || typeof token !== 'string') {
        return Response.json({ error: 'invalid token' }, { status: 400 });
      }
      // A null sid can never be retrieved by a poll, so storing one would leave
      // a LIVE token sitting in the table with no consumer.
      if (!sidStr) {
        return Response.json({ error: 'sid required' }, { status: 400 });
      }
      await purgeExpired();
      const rows = await svc.entities.OAuthHandshake.filter({ sid: sidStr }, '-created_date', 1);
      const rec = rows && rows[0];
      // No `begin` for this sid → this is not a login the app started.
      if (!rec) return Response.json({ error: 'unknown handshake' }, { status: 403 });
      // ── ONE TOKEN PER HANDSHAKE — FIRST WRITE WINS ─────────────────────────
      // The sid travels inside the OAuth URL, so it can leak. A leaked sid can
      // never COLLECT a token (poll requires the device key), but it could
      // REPLACE one: a caller holding it could store their own token in the
      // window between the real callback and the victim's poll, and the victim's
      // app would then sign in as the attacker. A handshake that already carries
      // a token is therefore never overwritten.
      if (rec.token) return Response.json({ ok: true, existing: true });
      // Keeps poll_hash (and therefore the binding to the device) intact.
      await svc.entities.OAuthHandshake.update(rec.id, { token });
      return Response.json({ ok: true });
    }

    if (action === 'poll') {
      if (!sidStr || !key) return Response.json({ token: null });
      const rows = await svc.entities.OAuthHandshake.filter({ sid: sidStr }, '-created_date', 1);
      const rec = rows && rows[0];
      if (!rec) return Response.json({ token: null });

      const bound = rec.poll_hash ? sameHash(rec.poll_hash, await sha256(key)) : false;
      if (!bound) {
        // A guessed or leaked sid cannot be brute-forced: the handshake dies.
        const attempts = (Number(rec.attempts) || 0) + 1;
        try {
          if (attempts >= MAX_POLL_ATTEMPTS) await svc.entities.OAuthHandshake.delete(rec.id);
          else await svc.entities.OAuthHandshake.update(rec.id, { attempts });
        } catch {}
        return Response.json({ token: null });
      }

      // Begun, but the callback has not stored the token yet.
      if (!rec.token) return Response.json({ token: null });

      // Single use: the token leaves the table as soon as it is collected.
      try {
        await svc.entities.OAuthHandshake.delete(rec.id);
      } catch {}
      return Response.json({ token: rec.token });
    }

    return Response.json({ error: 'invalid action' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}