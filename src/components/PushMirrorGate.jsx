import { useEffect } from 'react';
import { setDevicePushEnabled } from '@/lib/notificationStore';
import { hasCapacitorBridge, isAndroidWebView } from '@/lib/nativeEnv';

/**
 * PushMirrorGate — tells the in-app banner stack whether the phone itself is
 * already delivering these events.
 *
 * ── THE PROBLEM IT SOLVES ──────────────────────────────────────────────────
 * An event such as "מישהו הגיש מועמדות" reaches the phone twice: once as a real
 * push notification from the server, and once as an in-app banner raised by the
 * app's own realtime subscription. With notifications allowed, the person read
 * the same sentence twice, from two different places, and the in-app one covered
 * the screen for several seconds. The in-app banner is therefore switched off
 * for exactly those events while the device is receiving pushes (see
 * DEVICE_PUSHED_TYPES in notificationStore) — and left on for everything else,
 * because an in-app-only event has no other way of reaching anyone.
 *
 * ── WHY IT IS NATIVE ONLY ──────────────────────────────────────────────────
 * In a browser, a web push is NOT displayed while the tab is in front of the
 * person: the browser hands it to the page instead of showing it. Suppressing
 * the banner there would mean the notification was never seen at all, so the
 * browser keeps its banners and only an installed app applies this rule.
 *
 * ── TWO PIECES OF EVIDENCE, BECAUSE ONE IS NOT ALWAYS AVAILABLE ────────────
 *  1. The permission itself, read from the native bridge. It is the cleanest
 *     answer, and it is re-read on every return to the foreground so a
 *     permission changed in the phone's own settings is followed.
 *  2. A push that actually ARRIVED while the app was open. The Android app runs
 *     the site from the server, so its JavaScript bridge — and with it the
 *     permission check — is not injected there at all. A delivered message is
 *     proof the phone is receiving them, which is the only fact this decision
 *     needs; it is remembered so the very next launch starts in the right state.
 *
 * The default is "not receiving": a check that has not finished yet leaves the
 * banners on, because a duplicate is better than a notification nobody saw.
 */
const RECEIVED_KEY = 'joba24_push_received';

export default function PushMirrorGate() {
  useEffect(() => {
    const native = hasCapacitorBridge() || isAndroidWebView();
    if (!native) {
      setDevicePushEnabled(false);
      return undefined;
    }

    let alive = true;

    // Evidence 2 — a push has reached this phone before.
    let receivedBefore = false;
    try { receivedBefore = localStorage.getItem(RECEIVED_KEY) === '1'; } catch { receivedBefore = false; }
    if (receivedBefore) setDevicePushEnabled(true);

    // Evidence 1 — the permission the phone is actually holding.
    const read = async () => {
      if (!hasCapacitorBridge()) return;
      let granted = false;
      try {
        const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
        const { receive } = await FirebaseMessaging.checkPermissions();
        granted = receive === 'granted';
      } catch {
        granted = false;
      }
      if (alive && granted) setDevicePushEnabled(true);
    };

    read();

    // A push arriving in the foreground is both the proof and the moment the
    // rule starts applying.
    const onPush = () => {
      try { localStorage.setItem(RECEIVED_KEY, '1'); } catch { /* private mode */ }
      setDevicePushEnabled(true);
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') read();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('joba24:push-received', onPush);

    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('joba24:push-received', onPush);
    };
  }, []);

  return null;
}