/**
 * localStorage-backed stores for the live features (client-only module). Same pattern as
 * retention/watchlistStore.ts: useSyncExternalStore, synced across components and tabs, hydration-safe
 * (server/hydration snapshot = defaults, `ready` false).
 *
 *   st_alerts      AlertCondition[]  (max MAX_ALERTS)
 *   st_live_prefs  { tabTitle: boolean; tipDismissed: boolean }
 */
import { useSyncExternalStore } from "react";
import { MAX_ALERTS, evaluateAlerts, normalizeAlert, type AlertCondition, type AlertDraft } from "./alertEngine";
import type { QuotesPayload } from "./types";

function createStore<T>(key: string, parse: (raw: string | null) => T, empty: T) {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined;
  let cached: T = empty;

  function read(): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  function get(): T {
    const raw = read();
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cached = parse(raw);
    }
    return cached;
  }
  function subscribe(cb: () => void) {
    listeners.add(cb);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) cb();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", onStorage);
    };
  }
  function set(value: T, serialize: (v: T) => string | null) {
    try {
      const s = serialize(value);
      if (s === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, s);
    } catch {
      /* storage full / blocked */
    }
    for (const l of listeners) l();
  }
  const serverSnapshot = () => empty;
  function useStore(): T {
    return useSyncExternalStore(subscribe, get, serverSnapshot);
  }
  return { get, set, subscribe, useStore };
}

const noopSubscribe = () => () => {};
/** false during SSR + hydration, true after mount. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/* ───────────────────────────── alerts ───────────────────────────── */

export const ALERTS_KEY = "st_alerts";
const NO_ALERTS: AlertCondition[] = [];

export function parseAlerts(raw: string | null): AlertCondition[] {
  if (!raw) return NO_ALERTS;
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return NO_ALERTS;
    const seen = new Set<string>();
    const out: AlertCondition[] = [];
    for (const x of v) {
      const a = normalizeAlert(x);
      if (a && !seen.has(a.id)) {
        seen.add(a.id);
        out.push(a);
      }
    }
    return out.slice(0, MAX_ALERTS);
  } catch {
    return NO_ALERTS;
  }
}

const alertStore = createStore<AlertCondition[]>(ALERTS_KEY, parseAlerts, NO_ALERTS);
const serializeAlerts = (v: AlertCondition[]) => (v.length ? JSON.stringify(v) : null);

export const getAlerts = alertStore.get;
export const subscribeAlerts = alertStore.subscribe;

export function useAlerts(): { alerts: AlertCondition[]; ready: boolean } {
  const alerts = alertStore.useStore();
  return { alerts, ready: useMounted() };
}

export function saveAlerts(list: AlertCondition[]) {
  alertStore.set(list.slice(0, MAX_ALERTS), serializeAlerts);
}

/**
 * Event handlers only (reads the clock). Returns false when the cap is reached.
 * With `current` data the condition is armed right away from the price at creation time
 * (true now → waits until it is false once; false now → fires on the next crossing).
 */
export function addAlert(draft: AlertDraft, current?: QuotesPayload | null): boolean {
  const list = getAlerts();
  if (list.length >= MAX_ALERTS) return false;
  const now = Date.now();
  const id = `a${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  const cond = normalizeAlert({ ...draft, id, createdAt: now, enabled: true });
  if (!cond) return false;
  const initial = current ? (evaluateAlerts([cond], current, now).next[0] ?? cond) : cond;
  saveAlerts([...list, initial]);
  return true;
}

export function removeAlert(id: string) {
  saveAlerts(getAlerts().filter((a) => a.id !== id));
}

export function toggleAlert(id: string) {
  // re-arming from scratch when switched back on (armed: undefined → no instant fire)
  saveAlerts(getAlerts().map((a) => (a.id === id ? { ...a, enabled: !a.enabled, armed: undefined } : a)));
}

/* ───────────────────────────── prefs ───────────────────────────── */

export interface LivePrefs {
  /** live price in the tab title on market pages (default on) */
  tabTitle: boolean;
  /** "탭 고정 / 앱 설치" tip dismissed */
  tipDismissed: boolean;
}
export const PREFS_KEY = "st_live_prefs";
const DEFAULT_PREFS: LivePrefs = { tabTitle: true, tipDismissed: false };

function parsePrefs(raw: string | null): LivePrefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const o = JSON.parse(raw) as Partial<LivePrefs>;
    return { tabTitle: o.tabTitle !== false, tipDismissed: o.tipDismissed === true };
  } catch {
    return DEFAULT_PREFS;
  }
}
const prefStore = createStore<LivePrefs>(PREFS_KEY, parsePrefs, DEFAULT_PREFS);

export function useLivePrefs(): LivePrefs {
  return prefStore.useStore();
}
export function setLivePref<K extends keyof LivePrefs>(k: K, v: LivePrefs[K]) {
  prefStore.set({ ...prefStore.get(), [k]: v }, (p) => JSON.stringify(p));
}

/* ───────────────────────────── web push state ───────────────────────────── */

/**
 * st_push — this browser's web-push opt-in (see push.ts).
 *   enabled   user turned on "브라우저를 닫아도 받기"
 *   ids       alert ids the server holds (the open tab skips OS notifications for these → no double alert)
 *   syncedAt  epoch ms of the last successful sync (re-synced daily so the server record does not expire)
 */
export interface PushPrefs {
  enabled: boolean;
  ids: string[];
  syncedAt: number;
}
export const PUSH_KEY = "st_push";
const DEFAULT_PUSH: PushPrefs = { enabled: false, ids: [], syncedAt: 0 };

function parsePush(raw: string | null): PushPrefs {
  if (!raw) return DEFAULT_PUSH;
  try {
    const o = JSON.parse(raw) as Partial<PushPrefs>;
    const ids = Array.isArray(o.ids) ? o.ids.filter((x): x is string => typeof x === "string").slice(0, MAX_ALERTS) : [];
    return { enabled: o.enabled === true, ids, syncedAt: typeof o.syncedAt === "number" ? o.syncedAt : 0 };
  } catch {
    return DEFAULT_PUSH;
  }
}
const pushStore = createStore<PushPrefs>(PUSH_KEY, parsePush, DEFAULT_PUSH);

export const getPushPrefs = pushStore.get;
export function usePushPrefs(): PushPrefs {
  return pushStore.useStore();
}
export function setPushPrefs(p: PushPrefs) {
  pushStore.set(p, (v) => (v.enabled ? JSON.stringify(v) : null));
}
