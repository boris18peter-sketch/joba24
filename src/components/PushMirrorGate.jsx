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
 * ── WHY IT ASKS RATHER THAN ASSUMES ────────────────────────────────────────
 * Permission can be granted or withdrawn at any moment (the phone's own
 * settings, a reinstall). It is read on mount, on every return to the
 * foreground, and whenever a push actually arrives — three cheap checks that
 * keep the answer true instead of one answer frozen at launch. The default is
 * "not receiving", so a check that has not finished yet leaves the banners on:
 * a duplicate is better than a notification nobody saw.
 */
export default function PushMirrorGate() {
  useEffect(() => {
    const native = hasCapacitorBridge() || isAndroidWebView();
    if (!native) {
      setDevicePushEnabled(false);
      return undefined;
    }

    let alive = true;

    const read = async () => {
      let granted = false;
      try {
        if (hasCapacitorBridge()) {
          const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
          const { receive } = await FirebaseMessaging.checkPermissions();
          granted = receive === 'granted';
        }
      } catch {
        granted = false;
      }
      if (alive) setDevicePushEnabled(granted);
    };

    read();

    const onVisible = () => {
      if (document.visibilityState === 'visible') read();
    };
    document.addEventListener('visibilitychange', onVisible);
    // The app's own foreground handler fires this the moment a push lands, so a
    // permission granted a second ago is already reflected by the next event.
    window.addEventListener('joba24:push-received', read);

    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('joba24:push-received', read);
    };
  }, []);

  return null;
}