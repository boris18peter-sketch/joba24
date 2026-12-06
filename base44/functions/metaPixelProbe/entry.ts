import { createClientFromRequest } from 'npm:@base44/sdk@0.8.56';
import { Stagehand } from 'npm:@browserbasehq/stagehand@3.7.3';
import 'npm:zod@^4.4.0';

/**
 * TEMPORARY DIAGNOSTIC — deleted once the investigation is done.
 *
 * Walks the REAL visitor path on the live site: land on a normal page, answer
 * the consent notice by CLICKING ITS OWN BUTTON, and record what the browser
 * then sends to Meta. Proves (or disproves) that a real visitor can produce a
 * production PageView.
 */
const HOOK = `
window.__metaHits = [];
var isMeta = function (u) {
  try { return typeof u === 'string' && (u.indexOf('facebook.com') >= 0 || u.indexOf('facebook.net') >= 0); } catch (e) { return false; }
};
var add = function (k, u) {
  try { if (isMeta(u) && window.__metaHits.length < 60) window.__metaHits.push({ k: k, u: String(u).slice(0, 280) }); } catch (e) {}
};
try {
  var d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    get: function () { return d.get.call(this); },
    set: function (v) { add('img', v); return d.set.call(this, v); }
  });
} catch (e) {}
try {
  var ds = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
  Object.defineProperty(HTMLScriptElement.prototype, 'src', {
    configurable: true,
    get: function () { return ds.get.call(this); },
    set: function (v) { add('script', v); return ds.set.call(this, v); }
  });
} catch (e) {}
true;
`;

export default async function (req: Request) {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const session = await base44.asServiceRole.browser.getSession();
  let stagehand: any;

  try {
    const { baseURL, token, headers } = base44.asServiceRole.aiGateway.connection();
    stagehand = new Stagehand({
      env: 'LOCAL',
      localBrowserLaunchOptions: { cdpUrl: session.connectionUrl },
      model: {
        modelName: 'openai/gpt_6_luna',
        apiKey: token,
        baseURL,
        headers,
        openaiEndpointFormat: 'chat',
      },
      disablePino: true,
    });
    await stagehand.init();

    const ctx: any = stagehand.context;
    await ctx.addInitScript(HOOK);
    const page: any = ctx.pages()[0];

    // A clean first-time visitor on a normal page.
    await page.goto('https://joba24.com/faq', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.evaluate(() => {
      try {
        localStorage.clear();
      } catch {}
    });
    await page.goto('https://joba24.com/faq', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(6000);

    const before = await page.evaluate(() => ({
      consent: (() => {
        try {
          return localStorage.getItem('joba24_ads_consent');
        } catch {
          return 'unreadable';
        }
      })(),
      banner: Array.from(document.querySelectorAll('[role="dialog"]')).some((n) => /cookie/i.test(n.textContent || '')),
      hits: (window as any).__metaHits || [],
    }));

    // Click the notice's own accept button, exactly as a visitor would.
    const clicked = await page.evaluate(() => {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
      for (const dlg of dialogs) {
        const btns = Array.from(dlg.querySelectorAll('button'));
        const accept = btns.find((b) => /^(אישור|Accept)$/.test((b.textContent || '').trim()));
        if (accept) {
          (accept as HTMLElement).click();
          return true;
        }
      }
      return false;
    });
    await page.waitForTimeout(6000);

    const after = await page.evaluate(() => ({
      consent: (() => {
        try {
          return localStorage.getItem('joba24_ads_consent');
        } catch {
          return 'unreadable';
        }
      })(),
      banner: Array.from(document.querySelectorAll('[role="dialog"]')).some((n) => /cookie/i.test(n.textContent || '')),
      hits: (window as any).__metaHits || [],
      cookies: document.cookie,
    }));

    const summarize = (list: any[]) =>
      list.map((h) => {
        const u = String(h.u || '');
        const p = new URLSearchParams(u.split('?')[1] || '');
        return {
          k: h.k,
          host: (u.match(/^https?:\/\/([^/]+)/) || [])[1] || '',
          path: (u.match(/^https?:\/\/[^/]+(\/[^?]*)/) || [])[1] || '',
          id: p.get('id') || '',
          ev: p.get('ev') || '',
        };
      });

    return Response.json({
      ok: true,
      clicked,
      before: { ...before, hits: summarize(before.hits) },
      after: {
        consent: after.consent,
        banner: after.banner,
        hasFbp: /(^|;\s*)_fbp=/.test(after.cookies),
        hits: summarize(after.hits),
      },
    });
  } catch (error: any) {
    return Response.json({ ok: false, error: String(error?.message || error) }, { status: 500 });
  } finally {
    await stagehand?.close().catch(() => {});
    await session.end();
  }
}