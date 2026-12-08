/**
 * OS notifications via the Notification API (client-only; call from effects / handlers).
 *
 * Desktop browsers: `new Notification()`; its click focuses this tab and navigates to the condition's page.
 * Android Chrome forbids `new Notification()` → falls back to a minimal service worker (public/sw.js) that only
 * handles `notificationclick` (focus an open tab of this site or open the page). The SW is registered lazily,
 * only after the user granted permission. These in-tab notifications need an open tab; the optional web push
 * ("브라우저를 닫아도 받기", push.ts) is sent by the server and shown by the same service worker.
 */
import type { AlertFire } from "./alertEngine";

export type NotifyPermission = NotificationPermission | "unsupported";

export function notificationSupport(): NotifyPermission {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

/** Must be called from a user gesture (button click). */
export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (notificationSupport() === "unsupported") return "unsupported";
  try {
    const p = await Notification.requestPermission();
    if (p === "granted") void ensureServiceWorker();
    return p;
  } catch {
    return Notification.permission;
  }
}

let swPromise: Promise<ServiceWorkerRegistration | null> | null = null;
export function ensureServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (swPromise) return swPromise;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !window.isSecureContext) {
    return Promise.resolve(null);
  }
  swPromise = navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => null);
  return swPromise;
}

/** Only same-origin internal paths are ever opened. */
export function safeInternalHref(href: string): string {
  return typeof href === "string" && href.startsWith("/") && !href.startsWith("//") && !/[\s<>"'\\]/.test(href) ? href : "/alerts";
}

/**
 * Show an OS notification. Returns false when not permitted / unsupported (caller shows the in-page toast).
 * `onOpen` navigates inside the SPA when the page-level Notification is clicked.
 */
export async function showNotification(fire: AlertFire, onOpen: (href: string) => void): Promise<boolean> {
  if (notificationSupport() !== "granted") return false;
  const href = safeInternalHref(fire.href);
  const options: NotificationOptions = {
    body: fire.body,
    tag: fire.tag,
    icon: "/apple-icon",
    badge: "/icon.svg",
    data: { url: href },
    lang: "ko",
  };
  try {
    const n = new Notification(fire.title, options);
    n.onclick = (e) => {
      e.preventDefault();
      window.focus();
      onOpen(href);
      n.close();
    };
    return true;
  } catch {
    // Android Chrome: "Illegal constructor" → use the service worker
    const reg = await ensureServiceWorker();
    if (!reg) return false;
    try {
      await reg.showNotification(fire.title, options);
      return true;
    } catch {
      return false;
    }
  }
}
