import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

/**
 * Facebook Login — connect a member's Facebook profile by AUTHORIZING, instead
 * of asking them to type a name and paste a code into their bio.
 *
 * ── WHY THIS REPLACES THE BIO CODE FOR FACEBOOK ──────────────────────────────
 * Most Facebook profiles have no username at all: their address is a link
 * (facebook.com/share/…, /people/<name>/<id>, profile.php?id=…). A display name
 * cannot be turned into one, which is why "username" was the wrong field, and
 * the bio is hidden from non-friends and blocked from automated reading, so the
 * code could only ever be checked by hand.
 *
 * Here Facebook itself says who the member is. The token is exchanged server
 * side, the numeric profile id comes back, and the link is built from it — so
 * the stored address always resolves, and ownership is proven by the
 * authorization itself. Nothing to copy, nothing to approve.
 *
 * TWO ENTRY POINTS, ONE FUNCTION:
 *   POST { action: 'start', mode }  → signed-in member asks for the consent URL
 *   POST { action: 'probe' }        → "did it finish?" (used on return, and when
 *                                     the sheet is reopened)
 *   GET  ?code=…&state=…            → Facebook redirects the browser here
 *
 * The callback is public by necessity, so the member it writes to is carried in
 * a state token signed with the app secret and valid for 15 minutes. Nothing in
 * the request can name a different user.
 */

// The OFFICIAL domain, not the platform one: this exact string is what must be
// registered in the Meta app, and Facebook compares it character for character.
// It is served by the same function — verified reachable at this address.
const REDIRECT_URI = 'https://joba24.com/functions/facebookLogin';
const APP_URL = 'https://joba24.com';
const GRAPH = 'https://graph.facebook.com/v19.0';
// The consent dialog is served by the WEB host, not the Graph host.
// `graph.facebook.com/v19.0/dialog/oauth` returns a 400 GraphMethodException
// ("Object with ID 'dialog' does not exist") — verified live on 2026-12-01 —
// so every "connect Facebook" tap landed on a JSON error page instead of the
// Facebook login. The web host serves the same dialog and returns 200.
const OAUTH_DIALOG = 'https://www.facebook.com/v19.0/dialog/oauth';
const STATE_TTL_MS = 15 * 60 * 1000;

function toB64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let raw = '';
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(value: string): Uint8Array {
  const normalised = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalised + '='.repeat((4 - (normalised.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function sign(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toB64Url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)));
}

async function makeState(userId: string, mode: string, secret: string): Promise<string> {
  const payload = `${userId}.${mode}.${Date.now()}`;
  const encoded = toB64Url(new TextEncoder().encode(payload).buffer as ArrayBuffer);
  return `${encoded}.${await sign(secret, payload)}`;
}

/**
 * The user id and return mode inside a state token.
 *
 * `error` distinguishes the two ways this can fail, because they are NOT the
 * same thing to the person on the other end: `invalid` is a forged or mangled
 * token, while `expired` means the round trip took longer than the 15 minutes
 * the token lives for — usually because they had to recover a Facebook password
 * first. Saying which one it was, and giving them a way straight back, is the
 * difference between "it just doesn't work" and "try once more".
 */
type StateResult =
  | { ok: true; userId: string; mode: 'app' | 'popup' }
  | { ok: false; error: 'invalid' | 'expired' };

async function readState(state: string, secret: string): Promise<StateResult> {
  const [encoded, signature] = String(state || '').split('.');
  if (!encoded || !signature) return { ok: false, error: 'invalid' };
  const payload = new TextDecoder().decode(fromB64Url(encoded));
  if ((await sign(secret, payload)) !== signature) return { ok: false, error: 'invalid' };
  const [userId, mode, issuedAt] = payload.split('.');
  if (!userId || !issuedAt) return { ok: false, error: 'invalid' };
  if (Date.now() - Number(issuedAt) > STATE_TTL_MS) return { ok: false, error: 'expired' };
  return { ok: true, userId, mode: mode === 'app' ? 'app' : 'popup' };
}

/**
 * The page Facebook's redirect lands on. It exists so the flow ENDS somewhere
 * sensible on both surfaces:
 *   popup (web)  → closes itself; if the browser refuses, it returns to the app
 *   app   (native) → the in-app browser shows a short confirmation, and the
 *                  member closing it is what the app listens for
 * A page that instead redirected straight to the app would load the whole app
 * inside the in-app browser overlay, leaving the member stranded there.
 */
function resultPage(ok: boolean, mode: string, reason: string): Response {
  const title = ok ? 'החיבור עם Facebook הושלם' : 'החיבור לא הושלם';
  const expired = reason === 'state_expired';
  const detail = ok
    ? 'אפשר לסגור את החלון ולחזור לאפליקציה'
    : expired
      ? 'החיבור ארך יותר מרבע שעה ולכן פג תוקפו. חזרו לאפליקציה ונסו שוב.'
      : 'אפשר לסגור את החלון ולנסות שוב';
  const target = ok
    ? `${APP_URL}/?facebook=ok`
    : `${APP_URL}/?facebook=error&reason=${encodeURIComponent(reason)}`;
  const autoReturn = mode === 'popup'
    ? `<script>
        try { window.close(); } catch (e) {}
        setTimeout(function () { if (!window.closed) location.replace(${JSON.stringify(target)}); }, 500);
      </script>`
    : '';

  return new Response(
    `<!doctype html><html dir="rtl"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title}</title></head>
      <body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#f2f5fb;font-family:system-ui,-apple-system,sans-serif;color:#0d1e40">
        <div style="text-align:center;padding:24px">
          <div style="width:64px;height:64px;border-radius:50%;margin:0 auto 16px;display:flex;align-items:center;justify-content:center;font-size:30px;background:${ok ? '#dcfce7' : '#fef3c7'}">${ok ? '✓' : '!'}</div>
          <p style="font-size:17px;font-weight:800;margin:0 0 6px">${title}</p>
          <p style="font-size:13px;color:#4b6083;margin:0;max-width:260px;line-height:1.5">${detail}</p>
          ${ok ? '' : `<a href="${APP_URL}/profile" style="display:inline-block;margin-top:18px;padding:11px 22px;border-radius:11px;background:#1e6fd2;color:#ffffff;font-size:14px;font-weight:800;text-decoration:none">חזרה לאפליקציה</a>`}
        </div>
        ${autoReturn}
      </body></html>`,
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

export default async function (req: Request): Promise<Response> {
  const url = new URL(req.url);
  const appId = secrets.get('FACEBOOK_APP_ID');
  const appSecret = secrets.get('FACEBOOK_APP_SECRET');
  const configured = Boolean(appId && appSecret);

  // ── CALLBACK: Facebook sent the browser back here ────────────────────────
  if (req.method === 'GET') {
    if (!configured) return resultPage(false, 'app', 'not_configured');

    const denied = url.searchParams.get('error');
    const code = url.searchParams.get('code');
    if (denied && !code) {
      const reason = url.searchParams.get('error_description') || denied;
      return resultPage(false, 'popup', reason);
    }
    if (!code) return resultPage(false, 'popup', 'no_code');

    const state = await readState(url.searchParams.get('state') || '', appSecret);
    if (!state.ok) {
      return resultPage(false, 'popup', state.error === 'expired' ? 'state_expired' : 'state');
    }

    try {
      const tokenQuery = new URLSearchParams({
        client_id: appId,
        redirect_uri: REDIRECT_URI,
        client_secret: appSecret,
        code,
      });
      const tokenRes = await fetch(`${GRAPH}/oauth/access_token?${tokenQuery}`, {
        signal: AbortSignal.timeout(10000),
      });
      const tokenBody = await tokenRes.json();
      const accessToken = tokenBody?.access_token;
      if (!accessToken) {
        const reason = tokenBody?.error?.message || 'token';
        return resultPage(false, state.mode, reason);
      }

      // ── `link` IS THE ONLY FIELD THAT CARRIES A PROFILE ADDRESS ────────────
      // It needs the `user_link` permission, which Meta grants only after App
      // Review. Asking for the field costs nothing while the permission is
      // missing: Facebook answers without it, or refuses the field alone, and
      // the request is repeated for `id` only. So the day the review is
      // approved this flow becomes a SINGLE CLICK with no code change — the
      // address arrives with the login and is stored right here, with nothing
      // left to ask the member.
      const askMe = (fields: string) =>
        fetch(`${GRAPH}/me?fields=${fields}&access_token=${encodeURIComponent(accessToken)}`, {
          signal: AbortSignal.timeout(10000),
        }).then((r) => r.json()).catch(() => null);

      let me = await askMe('id,link');
      if (!me?.id) me = await askMe('id');
      if (!me?.id) return resultPage(false, state.mode, 'profile');

      const profileLink =
        typeof me?.link === 'string' && /^https?:\/\//i.test(me.link) ? me.link : '';

      const base44 = createClientFromRequest(req);
      await base44.asServiceRole.entities.User.update(state.userId, {
        // ── THE ID META RETURNS IS NOT A PROFILE ADDRESS ────────────────────
        // `me.id` is an APP-SCOPED id, and `profile.php?id=<it>` answers "This
        // content isn't available right now" — confirmed on a real
        // authorization. The address a person can actually open comes from the
        // `user_link` permission, which needs its own review.
        //
        // So the authorization is recorded as what it proves (this member owns
        // a Facebook account) and NOTHING is written to the profile link: the
        // link is collected from the member instead, and an existing one is
        // never overwritten with a dead address.
        facebook_verified: true,
        facebook_verified_at: new Date().toISOString(),
        facebook_verify_code: '',
        // A real address only, and only when Meta handed one over. Never the
        // app-scoped id — building a link from it is what opened "content
        // isn't available".
        ...(profileLink ? { facebook_username: profileLink } : {}),
      });

      return resultPage(true, state.mode, '');
    } catch (error) {
      console.error('facebookLogin callback failed:', error?.message);
      return resultPage(false, state.mode, 'server');
    }
  }

  // ── INVOKED FROM THE APP ─────────────────────────────────────────────────
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { action, mode } = await req.json().catch(() => ({}));

    if (action === 'probe') {
      const rows = await base44.asServiceRole.entities.User.filter({ id: user.id });
      const record = rows?.[0] || {};
      // `verified` is the BADGE — ownership, proven by the authorization alone.
      // `username` is the optional clickable address. They are separate: the
      // login earns the badge, and the address is only ever a bonus.
      return Response.json({
        verified: Boolean(record.facebook_verified),
        username: record.facebook_username || '',
      });
    }

    if (action === 'start') {
      if (!configured) {
        return Response.json(
          { error: 'חיבור Facebook עדיין לא מוגדר. חסרים פרטי אפליקציית ה-Meta.' },
          { status: 400 },
        );
      }
      const state = await makeState(user.id, mode === 'app' ? 'app' : 'popup', appSecret);
      // ── `user_link` IS REQUESTED FOR THE TEST ACCOUNT ONLY, FOR NOW ─────────
      // Meta will not approve the permission until it has seen one successful
      // API call made WITH it, and the call can only carry it if the token was
      // granted it. But asking every member for a permission that is not yet
      // approved makes Facebook refuse the whole dialog ("Invalid Scopes") and
      // the login breaks for everyone. So the scope is widened for the accounts
      // running the test, and everyone else keeps the approved scope.
      //
      // The moment the review is approved: drop this list and request
      // 'public_profile,user_link' for everybody. Nothing else has to change —
      // the callback already reads and stores `link`.
      const USER_LINK_TEST_EMAILS = ['boris18peter@gmail.com'];
      const scope = USER_LINK_TEST_EMAILS.includes(String(user.email || '').toLowerCase())
        ? 'public_profile,user_link'
        : 'public_profile';
      const params = new URLSearchParams({
        client_id: appId,
        redirect_uri: REDIRECT_URI,
        state,
        response_type: 'code',
        scope,
        display: 'popup',
      });
      return Response.json({ url: `${OAUTH_DIALOG}?${params}` });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}