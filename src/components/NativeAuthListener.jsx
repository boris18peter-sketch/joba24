import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { completeNativeAuth, pollHandshakeToken } from '@/lib/nativeAuthComplete';
import { isNativeLike } from '@/lib/nativeEnv';

// Native OAuth callback receiver.
//
// On mobile, OAuth opens in the system browser (Browser.open → SFSafariViewController
// on iOS, Chrome Custom Tab on Android). After auth the backend redirects to
// /auth-callback (or the app base), which stores the access_token in a server
// handshake (nativeAuthHandshake). This component retrieves it.
//
// The `sid` is written to localStorage by LoginPromptModal right BEFORE
// Browser.open. We poll whenever a sid is present and burst-poll whenever the
// app returns to the foreground / the browser tab is dismissed, so the token is
// picked up shortly after /auth-callback stores it.

export default function NativeAuthListener() {
  useEffect(() => {
    if (!isNativeLike()) return;
    const nativeBridge = Capacitor.isNativePlatform(); // true on iOS, false on Android (no bridge)
    let stopped = false;
    let appUrlListener;
    let stateListener;
    let browserFinishedListener;

    const applyToken = (token) => completeNativeAuth(token);

    const pollOnce = async () => {
      if (stopped) return;
      const sid = localStorage.getItem('joba24_auth_sid');
      // The key is what proves this device started the login; the sid alone
      // (which travels in the OAuth URL) is worthless to the server.
      const key = localStorage.getItem('joba24_auth_key');
      if (!sid || !key) return;
      const token = await pollHandshakeToken(sid, key);
      if (token) applyToken(token);
    };

    // Burst-poll: retry rapidly. Used on mount and whenever the app returns to
    // the foreground / the browser tab is dismissed — the token may not be
    // stored yet (race with /auth-callback's store call), so we retry until it
    // appears. Stops as soon as applyToken fires (it clears the sid).
    let burstRunning = false;
    const pollBurst = () => {
      if (stopped || burstRunning) return;
      burstRunning = true;
      let attempts = 0;
      const tick = async () => {
        // ── SLOW ENOUGH TO STAY INSIDE THE READ BUDGET ──────────────────────
        // This used to fire every 250ms for up to 120 attempts — 240 reads a
        // minute on its own, on top of the waiting screen's own loop. Together
        // they exhausted the person's per-minute budget, and the task feed, the
        // profile and the Live Activity then had every read refused. One poll
        // per 1.5s still picks the token up within two seconds of it being
        // stored, which is what the visitor experiences.
        if (stopped || attempts++ > 20) { burstRunning = false; return; }
        await pollOnce();
        if (!stopped && localStorage.getItem('joba24_auth_sid')) {
          setTimeout(tick, 1500);
        } else {
          burstRunning = false;
        }
      };
      tick();
    };

    // 1) iOS: appUrlOpen fires when the joba24:// scheme opens the app.
    //    Capacitor bridge only (iOS). On Android (no bridge) the joba24://
    //    intent opens the app but this JS listener can't fire — the
    //    visibilitychange + setInterval poll below completes login instead.
    if (nativeBridge) {
      (async () => {
        try {
          appUrlListener = await App.addListener('appUrlOpen', ({ url }) => {
            if (!url || !url.startsWith('joba24://auth-callback')) return;
            let token = null;
            try {
              const u = new URL(url);
              token = u.searchParams.get('access_token');
            } catch {}
            if (token) applyToken(token);
          });
        } catch (err) {
          console.error('[NativeAuthListener] appUrlOpen listener failed', err);
        }
      })();
    }

    // 2) Keep polling while a handshake is pending.
    // Same budget: a steady poll every 2s while a login is pending. The shared
    // poller also refuses to run two requests inside 1.5s, so this can never
    // stack with the burst.
    const pollTimer = setInterval(pollOnce, 2000);
    pollBurst();

    // 3) App returns to foreground → poll immediately. (Capacitor bridge only.)
    if (nativeBridge) {
      (async () => {
        try {
          stateListener = await App.addListener('appStateChange', ({ isActive }) => {
            if (isActive) pollBurst();
          });
        } catch {}
      })();
    }

    // 4) Android: browserFinished fires when the Chrome Custom Tab is dismissed.
    //    (Capacitor Browser plugin only — absent on Android with no bridge.)
    if (nativeBridge) {
      (async () => {
        try {
          browserFinishedListener = await Browser.addListener('browserFinished', () => {
            pollBurst();
          });
        } catch {}
      })();
    }

    // 5) document.visibilitychange — fastest signal that the user is back.
    const onVisibility = () => {
      if (document.visibilityState === 'visible') pollBurst();
    };
    document.addEventListener('visibilitychange', onVisibility);

    // 6) postMessage from the external browser's /auth-callback tab. The
    //    AuthCallback page (opened via window.open) postMessages the token
    //    directly to window.opener (this app window) — the fastest, most
    //    reliable completion path (no polling). Backup: the handshake poll.
    const onMessage = (event) => {
      const data = event?.data;
      if (data && data.type === 'joba24_native_token' && data.token) {
        applyToken(data.token);
      }
    };
    window.addEventListener('message', onMessage);

    return () => {
      stopped = true;
      clearInterval(pollTimer);
      const removeListener = (l) => {
        if (l && typeof l.remove === 'function') l.remove();
        else if (l && typeof l.then === 'function') l.then((x) => x && x.remove && x.remove());
      };
      removeListener(appUrlListener);
      removeListener(stateListener);
      removeListener(browserFinishedListener);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  return null;
}