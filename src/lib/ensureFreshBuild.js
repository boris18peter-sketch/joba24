import { reloadFresh } from '@/lib/reloadFresh';
import { bootMark } from '@/lib/bootTrace';

/**
 * ensureFreshBuild — a NATIVE app must never keep running an old build…
 * without ever reloading the app the visitor is already using.
 *
 * ── WHAT IT USED TO DO (AND WHY IT WAS THE "SECOND LOAD") ───────────────────
 * This check runs a couple of seconds after launch, and it used to call
 * reloadFresh() the moment it found a different entry chunk on the server. On
 * iOS the WebView loads the LIVE site (capacitor.config.json → server.url), so
 * the served index.html can name a newer bundle than the one already running —
 * and the app reloaded itself 2.5 seconds AFTER the visitor was already inside
 * it. That is a second full boot out of nowhere: the splash, the skeleton and
 * the loading screen again, as if the app had just been opened a second time.
 * index.html's own guard had already been taught this exact lesson
 * ("DO NOT RELOAD A WORKING APP"); this file had not.
 *
 * ── WHAT IT DOES NOW ───────────────────────────────────────────────────────
 * A newer build is DETECTED here and APPLIED on the next launch, at boot,
 * before React renders — while the native splash is still on screen. The
 * visitor never sees a reload happen; they simply start on the current build.
 *
 *   launch N   : the app runs, notices a newer build, writes a marker.
 *   launch N+1 : main.jsx applies the marker at boot → the current build is
 *                fetched with a cache-buster, during the splash.
 *
 * ── AND IT CANNOT LOOP ─────────────────────────────────────────────────────
 * The marker stores WHICH build was served. If a launch comes up already on
 * that build, the marker is simply dropped — so even a comparison that could
 * never agree (a rewritten script src, a proxy that rewrites the HTML) costs at
 * most one boot-time refresh, once, instead of a reload on every launch.
 */

const CHECKED_KEY = 'joba24_build_checked';
const PENDING_KEY = 'joba24_build_pending';
const REFRESHED_KEY = 'joba24_build_refreshed_to';

/** The chunk's own file name — the only part that changes between builds. */
function chunkName(src) {
  if (!src) return '';
  try {
    const path = new URL(src, window.location.href).pathname;
    return path.split('/').pop() || '';
  } catch {
    return '';
  }
}

/**
 * The APP'S OWN entry chunk — Vite's hashed bundle.
 *
 * Taking whichever module script came first in the document made this
 * comparison disagree on every single launch: a platform-injected runtime
 * script can sit ahead of the app's entry in <head>, so the live page named one
 * file while the served HTML named the bundle. The app then believed it was
 * stale on every boot, which is what made the extra load repeat.
 */
function entryChunk(srcs) {
  const list = (srcs || []).filter(Boolean);
  const entry = list.find((s) => /\/assets\/[^/]*index[^/]*\.js/i.test(s)) || list[list.length - 1] || '';
  return chunkName(entry);
}

function runningChunk() {
  return entryChunk(
    Array.from(document.querySelectorAll('script[type="module"][src]')).map((el) => el.getAttribute('src') || '')
  );
}

/**
 * Runs once per launch, a couple of seconds in. Detects only — never reloads.
 */
export function ensureFreshBuild() {
  // Native only. A web visitor picks a new deploy up on their next navigation.
  if (!window.Capacitor?.isNativePlatform?.()) return;

  // Once per launch, marked BEFORE the work so a failure can never loop.
  try {
    if (sessionStorage.getItem(CHECKED_KEY) === '1') return;
    sessionStorage.setItem(CHECKED_KEY, '1');
  } catch {
    // Storage blocked (some private/WebView states). Without it there is no way
    // to guarantee "once", so the check is skipped rather than risking a loop.
    return;
  }

  const running = runningChunk();
  if (!running) return;

  fetch('/index.html?cb=' + Date.now(), { cache: 'no-store' })
    .then((r) => r.text())
    .then((html) => {
      const served = entryChunk(
        Array.from(html.matchAll(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/g)).map((m) => m[1])
      );
      if (!served || served === running) {
        bootMark('build', 'ok', 'current');
        return;
      }

      // We already refreshed onto exactly this build and the running one still
      // reports differently — the comparison cannot be trusted on this device,
      // so it stops here instead of refreshing on every single launch.
      let refreshedTo = '';
      try {
        refreshedTo = localStorage.getItem(REFRESHED_KEY) || '';
      } catch {
        return;
      }
      if (refreshedTo === served) {
        bootMark('build', 'skip', 'comparison unavailable');
        return;
      }

      // A newer build exists. The app is RUNNING — it is never reloaded here.
      try {
        localStorage.setItem(PENDING_KEY, served);
      } catch {
        /* storage blocked — the app keeps working on its current build */
      }
      bootMark('build', 'stale', 'refresh scheduled for next launch');
    })
    .catch(() => {
      // Offline, or the check itself failed. The app keeps working on whatever
      // build it has; this is an update, not a repair.
      bootMark('build', 'skip', 'check unavailable');
    });
}

/**
 * Called at boot from main.jsx, BEFORE React renders. If a previous launch found
 * a newer build, the app is moved onto it now — during the splash, with nothing
 * on screen to interrupt.
 */
export function applyPendingBuildRefresh() {
  if (!window.Capacitor?.isNativePlatform?.()) return;

  let served = '';
  try {
    served = localStorage.getItem(PENDING_KEY) || '';
  } catch {
    return;
  }
  if (!served) return;

  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    /* the refresh below is still worth attempting */
  }

  const running = runningChunk();
  // Already on it (or the running script cannot be read): nothing to do.
  if (!running || served === running) return;

  try {
    localStorage.setItem(REFRESHED_KEY, served);
  } catch {
    /* not fatal — the marker only prevents a repeat */
  }

  bootMark('build', 'stale', 'applying the newer build at boot');
  reloadFresh();
}