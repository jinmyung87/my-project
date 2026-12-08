/**
 * Web push on the client (call from effects / handlers only).
 *
 * "브라우저를 닫아도 받기": subscribe this browser with the Push API and hand the current alert conditions to the
 * server (/api/push/subscribe). A scheduled server run (~every 10 min) evaluates them with the same engine and
 * pushes a notification; public/sw.js shows it and a click opens the page. Re-synced (debounced) whenever the
 * alerts change and at least daily while the site is used (server records expire after 90 idle days).
 *
 * Offered only when GET /api/push/config says enabled and the browser supports Push (Android Chrome, desktop
 * browsers, iOS 16.4+ only as a Home Screen web app).
 */
import { useEffect, useSyncExternalStore } from "react";
import { ensureServiceWorker } from "./notify";
import { getAlerts, getPushPrefs, setPushPrefs, subscribeAlerts, useMounted, usePushPrefs } from "./stores";
import { askPermission } from "./usePermission";

/* ───────────────────────────── config ───────────────────────────── */

export interface PushConfig {
  loaded: boolean;
  enabled: boolean;
  publicKey?: string;
}
const CONFIG_LOADING: PushConfig = { loaded: false, enabled: false };
let config: PushConfig = CONFIG_LOADING;
let configPromise: Promise<PushConfig> | null = null;
const configListeners = new Set<() => void>();

export function loadPushConfig(): Promise<PushConfig> {
  if (configPromise) return configPromise;
  configPromise = fetch("/api/push/config", { headers: { accept: "application/json" }, cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<{ enabled?: unknown; publicKey?: unknown }>) : { enabled: false }))
    .then((j): PushConfig => {
      const publicKey = typeof j.publicKey === "string" && /^[A-Za-z0-9_-]{87}$/.test(j.publicKey) ? j.publicKey : undefined;
      return { loaded: true, enabled: j.enabled === true && Boolean(publicKey), publicKey };
    })
    .catch((): PushConfig => ({ loaded: true, enabled: false }))
    .then((c) => {
      config = c;
      configListeners.forEach((l) => l());
      return c;
    });
  return configPromise;
}

function subscribeConfig(cb: () => void) {
  configListeners.add(cb);
  void loadPushConfig();
  return () => {
    configListeners.delete(cb);
  };
}

/** Server push config (loading state during SSR / hydration). */
export function usePushConfig(): PushConfig {
  return useSyncExternalStore(
    subscribeConfig,
    () => config,
    () => CONFIG_LOADING,
  );
}

/* ───────────────────────────── support ───────────────────────────── */

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** iPhone/iPad Safari outside a Home Screen app: push exists only after "홈 화면에 추가". */
export function isIosBrowserTab(): boolean {
  if (typeof navigator === "undefined") return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

/** Web push is switched on in this browser AND offered by the server. */
export function useWebPushOn(): boolean {
  const cfg = usePushConfig();
  const prefs = usePushPrefs();
  const mounted = useMounted();
  return mounted && cfg.enabled && prefs.enabled;
}

/* ───────────────────────────── subscribe / sync ───────────────────────────── */

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  const reg = await ensureServiceWorker();
  if (!reg) return null;
  await navigator.serviceWorker.ready;
  return reg;
}

/** Existing subscription for our key, or a new one (permission must already be granted). */
async function getOrCreateSubscription(publicKey: string): Promise<PushSubscription | null> {
  const reg = await registration();
  if (!reg) return null;
  const key = keyBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe().catch(() => false); // VAPID key rotated
    sub = null;
  }
  return sub ?? reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

async function postJson(url: string, body: unknown): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return res.ok;
  } catch {
    return false;
  }
}

async function sendToServer(sub: PushSubscription): Promise<boolean> {
  const alerts = getAlerts();
  const ok = await postJson("/api/push/subscribe", { subscription: sub.toJSON(), alerts });
  if (ok) setPushPrefs({ enabled: true, ids: alerts.filter((a) => a.enabled).map((a) => a.id), syncedAt: Date.now() });
  return ok;
}

export type PushResult = { ok: true } | { ok: false; reason: "unsupported" | "denied" | "disabled" | "failed" };

/** Turn on (call from a click: asks for notification permission first, inside the user gesture). */
export async function enablePush(): Promise<PushResult> {
  if (!pushSupported()) return { ok: false, reason: "unsupported" };
  const perm = Notification.permission === "granted" ? "granted" : await askPermission();
  if (perm !== "granted") return { ok: false, reason: "denied" };
  const cfg = await loadPushConfig();
  if (!cfg.enabled || !cfg.publicKey) return { ok: false, reason: "disabled" };
  try {
    const sub = await getOrCreateSubscription(cfg.publicKey);
    if (!sub) return { ok: false, reason: "unsupported" };
    return (await sendToServer(sub)) ? { ok: true } : { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Turn off: remove the server record and the browser subscription. */
export async function disablePush(): Promise<void> {
  setPushPrefs({ enabled: false, ids: [], syncedAt: 0 });
  try {
    const reg = await navigator.serviceWorker?.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await postJson("/api/push/unsubscribe", { endpoint: sub.endpoint });
    await sub.unsubscribe();
  } catch {
    /* already gone */
  }
}

let syncing: Promise<void> | null = null;
/** Re-send the current alerts (no-op unless push is on). Re-creates a lost subscription when permission allows. */
export function syncPush(): Promise<void> {
  if (syncing) return syncing;
  syncing = (async () => {
    if (!getPushPrefs().enabled || !pushSupported()) return;
    if (Notification.permission !== "granted") {
      await disablePush();
      return;
    }
    const cfg = await loadPushConfig();
    if (!cfg.enabled || !cfg.publicKey) return;
    try {
      const sub = await getOrCreateSubscription(cfg.publicKey);
      if (sub) await sendToServer(sub);
    } catch {
      /* try again on the next change / visit */
    }
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

/** Conditions without engine state — a change here needs a re-sync. */
function definitionsKey(): string {
  return JSON.stringify(
    getAlerts().map((a) => {
      const o = a as unknown as Record<string, unknown>;
      return [a.id, a.kind, a.enabled, o.key, o.value, o.pct, o.asset];
    }),
  );
}

const SYNC_DEBOUNCE_MS = 1_500;
const DAILY_MS = 24 * 60 * 60 * 1000;

/** Mounted once (LiveProvider): debounced re-sync on alert changes in this tab + a daily keep-alive sync. */
export function usePushAutoSync() {
  useEffect(() => {
    let t: number | undefined;
    let lastDefs = definitionsKey();
    const onChange = () => {
      if (!getPushPrefs().enabled || document.visibilityState !== "visible") return; // the tab that made the change syncs
      const defs = definitionsKey();
      if (defs === lastDefs) return; // engine-state-only save (armed / lastFiredAt) — the server keeps its own
      lastDefs = defs;
      window.clearTimeout(t);
      t = window.setTimeout(() => void syncPush(), SYNC_DEBOUNCE_MS);
    };
    const unsub = subscribeAlerts(onChange);
    const p = getPushPrefs();
    if (p.enabled && Date.now() - p.syncedAt > DAILY_MS) void syncPush();
    return () => {
      unsub();
      window.clearTimeout(t);
    };
  }, []);
}
