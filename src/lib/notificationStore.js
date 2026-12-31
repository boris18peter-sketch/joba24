/**
 * notificationStore — global pub/sub for live notification banners.
 * Works on ALL pages (including routes outside Layout like /chat/:taskId).
 * Layout's addNotification delegates here; GlobalPopups (rendered in App.jsx) renders the banners.
 *
 * ── WHY THIS IS A SHORT STACK AND NOT A ONE-AT-A-TIME QUEUE ─────────────────
 * It used to hold a single banner and queue the rest. Three notifications
 * arriving together — which is exactly what happens when a worker accepts a
 * task and the publisher gets "task taken", then "message", then "on the way" —
 * became a 22-second relay: one banner, 7.5s, a 400ms gap, the next, and so on.
 * By the third one the user had scrolled away and had no idea the first two had
 * existed, and the gap between them read as the app glitching.
 *
 * A stack of up to three shows the whole situation at once, in the order it
 * happened, and each one leaves on its own timer. Nothing is ever hidden behind
 * something else the user never saw.
 *
 * The full history still goes to localStorage untouched — this only changes
 * what is on screen at any moment.
 */
const MAX_VISIBLE = 3;
const listeners = new Set();
let active = [];

/**
 * ── ONE EVENT, ONE NOTIFICATION ─────────────────────────────────────────────
 * These types describe events the server ALSO delivers as a device push (the
 * notify* functions: a new application, a chat message, a status change, a
 * review, a cancellation…). With notifications allowed on the phone, showing
 * the in-app banner for the same event means the person reads the same sentence
 * twice — once from the system, once from the app.
 *
 * So while the device is receiving pushes, these types are recorded and shown
 * in the notification list, but they are not raised as banners. Everything NOT
 * in this set is in-app only (a boost that became available, for example) and is
 * always raised: silence there would be a notification nobody ever sees.
 *
 * The list is explicit rather than "everything except…", so a new type keeps its
 * banner until someone decides it is pushed too — the safe default when the
 * alternative is losing a notification.
 */
export const DEVICE_PUSHED_TYPES = new Set([
  'task_taken',
  'worker_on_the_way',
  'worker_arrived',
  'worker_done',
  'worker_left_task',
  'task_cancelled_worker',
  'new_message',
  'new_review',
  'application_received',
  'application_sent',
  'application_rejected',
  'approval_revoked',
  'no_show_reported',
]);

let devicePushEnabled = false;

/** Set by the permission gate: is this device actually receiving pushes now? */
export function setDevicePushEnabled(value) {
  devicePushEnabled = Boolean(value);
}

function emit() {
  listeners.forEach((fn) => fn(active));
}

function persist(notification) {
  try {
    const stored = JSON.parse(localStorage.getItem('joba24_notifications') || '[]');
    const updated = [{ ...notification, timestamp: new Date().toISOString(), read: false }, ...stored].slice(0, 50);
    localStorage.setItem('joba24_notifications', JSON.stringify(updated));
  } catch {}
}

/**
 * Two banners are "the same event" when they describe the same thing happening
 * to the same task involving the same person. Realtime subscriptions and the
 * notify functions can both report one event, which is what produced two
 * identical banners arriving a second apart — the "notifications one after
 * another" that looked like a bug. An identical banner already on screen is
 * simply not added again.
 */
function eventKey(n) {
  return [n.type, n.taskId, n.actorId, n.senderName, n.workerName].filter(Boolean).join('|');
}

export const notificationStore = {
  subscribe(fn) {
    listeners.add(fn);
    fn(active);
    return () => listeners.delete(fn);
  },

  addNotification(notification) {
    const key = eventKey(notification);
    if (active.some((n) => eventKey(n) === key)) return;

    // The history is written FIRST and unconditionally: it is what the
    // notifications screen and the unread badge read, so suppressing a banner
    // can never lose the event itself.
    persist(notification);

    // The device already showed this one — see DEVICE_PUSHED_TYPES above.
    if (devicePushEnabled && DEVICE_PUSHED_TYPES.has(notification.type)) return;

    const notifObj = { ...notification, id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}` };
    // Newest first: the banner the user just earned is the one they read.
    active = [notifObj, ...active].slice(0, MAX_VISIBLE);
    emit();
  },

  removeNotification(id) {
    active = id ? active.filter((n) => n.id !== id) : active.slice(1);
    emit();
  },
};