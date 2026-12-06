/** Alerts: a chime and a vibration, plus a system notification when the screen isn't in view. No pop-ups over the app. */
import { api } from "@workspace/shared";

let audio: AudioContext | null = null;
let worker: ServiceWorkerRegistration | null = null;

/** Registers the notification service worker. Browsers only allow this on https or localhost. */
export async function registerAlertsWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  try {
    worker = await navigator.serviceWorker.register("/sw.js");
  } catch {
    worker = null;
  }
}

/** Why system notifications can't work here, if they can't. */
export function notificationBlocker(): string | null {
  if (!("Notification" in window) || !window.isSecureContext) {
    return "Pop-up notifications need a secure address. The chime still works.";
  }
  if (Notification.permission === "denied") return "Notifications are blocked for this site in your browser settings.";
  return null;
}

/** Two firm pulses: new work for a cook, food ready for a waiter. Phones only; iPhones don't support it. */
const BUZZ = [220, 110, 220];

/** Android Chrome only vibrates after the person has tapped the page at least once. */
export function vibrate(pattern: number | number[] = BUZZ) {
  try {
    if ("vibrate" in navigator) navigator.vibrate(pattern);
  } catch {
    // not allowed here (no tap yet, or the browser blocks it): the chime still plays
  }
}

const PREF = "rms.alerts";

/** Alerts are on unless this person switched them off on this device. */
export function alertsWanted(): boolean {
  try {
    return localStorage.getItem(PREF) !== "off";
  } catch {
    return true;
  }
}

export function setAlertsWanted(on: boolean) {
  try {
    localStorage.setItem(PREF, on ? "on" : "off");
  } catch {
    // for this visit only
  }
}

/**
 * Browsers only allow sound after a tap, so alerts that are on come alive with the first one
 * anywhere on the page (signing in counts), and again if the phone put the sound to sleep.
 */
export function armAlerts() {
  const wake = () => {
    if (alertsWanted() && audio?.state !== "running") void enableAlerts({ buzz: false });
  };
  window.addEventListener("pointerup", wake);
  window.addEventListener("keydown", wake);
}

/** Call from a tap or key press. */
export async function enableAlerts({ buzz = true }: { buzz?: boolean } = {}): Promise<boolean> {
  if (buzz) vibrate(120); // a short buzz so they can feel that it works
  // Asked first, while the tap still counts: iPhones refuse the question after any waiting.
  const permission =
    "Notification" in window && window.isSecureContext && Notification.permission === "default"
      ? Notification.requestPermission().catch(() => undefined)
      : Promise.resolve(undefined);
  void permission.then(() => subscribePush());
  try {
    audio ??= new AudioContext();
    await audio.resume();
  } catch {
    audio = null;
  }
  return audio !== null;
}

export function chime() {
  if (!audio || audio.state !== "running") return;
  const now = audio.currentTime;
  // Two-tone "ding-ding", like a service bell.
  [880, 1320].forEach((freq, i) => {
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const start = now + i * 0.18;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    osc.connect(gain).connect(audio!.destination);
    osc.start(start);
    osc.stop(start + 0.55);
  });
}

/** Chime and buzz; a system notification too when the page is in the background. */
export function alertUser(title: string, body: string) {
  if (!alertsWanted()) return;
  chime();
  vibrate();
  if (document.visibilityState === "visible") return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const options = { body, tag: title, renotify: true, vibrate: BUZZ, icon: "/icon-192.png", badge: "/favicon.png" } as NotificationOptions;
  if (worker) {
    void worker.showNotification(title, options);
    return;
  }
  try {
    new Notification(title, options);
  } catch {
    // Some browsers only allow notifications from a service worker; the chime still played.
  }
}

// ---- Push: the server notifies this device, which is the only way an iPhone vibrates ----

const keyBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Registers this device for the signed-in person. Quietly does nothing where push isn't possible. */
export async function subscribePush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !window.isSecureContext) return;
  if (!alertsWanted() || Notification.permission !== "granted") return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const { publicKey } = await api<{ publicKey: string }>("/push/key");
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
    await api("/push/subscribe", { method: "POST", body: subscription.toJSON() });
  } catch (e) {
    console.warn("Push notifications unavailable", e);
  }
}

/** Stops notifications to this device: alerts switched off, or signing out. */
export async function unsubscribePush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !window.isSecureContext) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await api("/push/subscribe", { method: "DELETE", body: { endpoint: subscription.endpoint } }).catch(() => undefined);
    await subscription.unsubscribe();
  } catch (e) {
    console.warn("Couldn't stop notifications", e);
  }
}
