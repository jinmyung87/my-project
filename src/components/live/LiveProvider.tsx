"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { evaluateAlerts, type AlertFire } from "./alertEngine";
import { safeInternalHref, showNotification } from "./notify";
import { usePushAutoSync } from "./push";
import { getAlerts, getPushPrefs, saveAlerts } from "./stores";
import { QUOTES_VERSION, type QuotesPayload } from "./types";
import { Toasts, type Toast } from "./Toasts";

/**
 * Live quotes for every open tab: polls GET /api/quotes and evaluates the user's browser alerts.
 *
 * Schedule (all timers live in effects; nothing reads the clock during render):
 *  - visible tab: every 60 s; after 30 min without any interaction: every 5 min
 *  - hidden tab: paused — unless the user has enabled alerts, then every 60 s (browsers may throttle further)
 *  - errors: exponential back-off 60 s → 2 → 4 → 8 → max 10 min
 *  - tabs share the latest payload through localStorage (st_live_cache): a tab skips its own request
 *    when another tab fetched < 50 s ago. Only the tab that fetched evaluates alerts (no duplicates).
 */

export interface LiveState {
  data: QuotesPayload | null;
  /** previous payload (for flash direction) */
  prev: QuotesPayload | null;
  status: "idle" | "ok" | "error" | "paused";
  /** client epoch ms of the last successful update (set in effects only) */
  updatedAt: number | null;
  refresh: () => void;
  /** show an in-page message (e.g. alert fired without OS permission) */
  toast: (t: Omit<Toast, "id">) => void;
}

const LiveContext = createContext<LiveState | null>(null);

const BASE_MS = 60_000;
const IDLE_MS = 5 * 60_000;
const IDLE_AFTER_MS = 30 * 60_000;
const MAX_BACKOFF_MS = 10 * 60_000;
const SHARE_FRESH_MS = 50_000;
const CACHE_KEY = "st_live_cache";

function isPayload(x: unknown): x is QuotesPayload {
  return Boolean(x && typeof x === "object" && (x as QuotesPayload).v === QUOTES_VERSION && typeof (x as QuotesPayload).q === "object");
}

function readShared(): { t: number; d: QuotesPayload } | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as { t?: unknown; d?: unknown };
    return typeof o.t === "number" && isPayload(o.d) ? { t: o.t, d: o.d } : null;
  } catch {
    return null;
  }
}

function hasEnabledAlerts(): boolean {
  return getAlerts().some((a) => a.enabled);
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<{
    data: QuotesPayload | null;
    prev: QuotesPayload | null;
    status: LiveState["status"];
    updatedAt: number | null;
  }>({
    data: null,
    prev: null,
    status: "idle",
    updatedAt: null,
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const failures = useRef(0);
  const lastInteraction = useRef(0);
  const tickRef = useRef<() => void>(() => {});
  const toastSeq = useRef(0);
  usePushAutoSync();

  const pushToast = useCallback((t: Omit<Toast, "id">) => {
    toastSeq.current += 1;
    const id = toastSeq.current;
    setToasts((list) => [...list.slice(-2), { ...t, id }]);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const open = useCallback((href: string) => router.push(safeInternalHref(href)), [router]);

  const apply = useCallback((d: QuotesPayload) => {
    setState((s) => (s.data && s.data === d ? s : { data: d, prev: s.data, status: "ok", updatedAt: Date.now() }));
  }, []);

  const runAlerts = useCallback(
    (d: QuotesPayload) => {
      const list = getAlerts();
      if (!list.length) return;
      const { next, fired, changed } = evaluateAlerts(list, d, Date.now());
      if (changed) saveAlerts(next);
      // web push on: the server notifies for the conditions it holds → this tab only shows the in-page toast
      const push = getPushPrefs();
      const serverHandled = push.enabled ? new Set(push.ids) : null;
      fired.forEach((f: AlertFire) => {
        if (serverHandled?.has(f.id)) {
          if (document.visibilityState === "visible") pushToast({ title: f.title, body: f.body, href: f.href });
          return;
        }
        void showNotification(f, open).then((shown) => {
          // in-page toast when the tab is visible, or when the OS notification could not be shown
          if (!shown || document.visibilityState === "visible") pushToast({ title: f.title, body: f.body, href: f.href });
        });
      });
    },
    [open, pushToast],
  );

  useEffect(() => {
    lastInteraction.current = Date.now();
    let alive = true;
    let inflight = false; // per effect run (StrictMode / Fast Refresh re-run the effect while a request is pending)

    const schedule = (ms: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => tickRef.current(), ms);
    };

    const nextDelay = () => {
      if (failures.current > 0) return Math.min(MAX_BACKOFF_MS, BASE_MS * 2 ** failures.current);
      if (document.visibilityState === "visible" && Date.now() - lastInteraction.current > IDLE_AFTER_MS) return IDLE_MS;
      return BASE_MS;
    };

    const tick = async () => {
      if (!alive || inflight) return;
      const visible = document.visibilityState === "visible";
      if (!visible && !hasEnabledAlerts()) {
        setState((s) => (s.status === "paused" ? s : { ...s, status: "paused" }));
        return; // resumes on visibilitychange
      }
      const shared = readShared();
      if (shared && Date.now() - shared.t < SHARE_FRESH_MS) {
        apply(shared.d);
        schedule(Math.max(5_000, SHARE_FRESH_MS - (Date.now() - shared.t) + 1_000));
        return;
      }
      inflight = true;
      try {
        const res = await fetch("/api/quotes", { headers: { accept: "application/json" } });
        if (!res.ok) throw new Error(String(res.status));
        const d: unknown = await res.json();
        if (!isPayload(d)) throw new Error("bad payload");
        failures.current = 0;
        try {
          window.localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), d }));
        } catch {
          /* storage full */
        }
        if (!alive) return;
        apply(d);
        runAlerts(d);
      } catch {
        failures.current = Math.min(failures.current + 1, 4);
        if (alive) setState((s) => ({ ...s, status: "error" }));
      } finally {
        inflight = false;
      }
      if (alive) schedule(nextDelay());
    };
    tickRef.current = () => void tick();

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      lastInteraction.current = Date.now();
      tickRef.current(); // refresh right away when the user comes back (shared cache avoids double requests)
    };
    let lastBump = 0;
    const onInteract = () => {
      const now = Date.now();
      if (now - lastBump < 10_000) return;
      lastBump = now;
      const wasIdle = now - lastInteraction.current > IDLE_AFTER_MS;
      lastInteraction.current = now;
      if (wasIdle) tickRef.current();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== CACHE_KEY || !e.newValue) return;
      const shared = readShared();
      if (shared) apply(shared.d); // another tab fetched → update the display (that tab evaluated the alerts)
    };
    const onSwMessage = (e: MessageEvent) => {
      const m = e.data as { type?: string; url?: string } | null;
      if (m && m.type === "st-open" && typeof m.url === "string") open(m.url);
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onStorage);
    for (const ev of ["pointerdown", "keydown", "scroll", "touchstart"] as const) window.addEventListener(ev, onInteract, { passive: true });
    navigator.serviceWorker?.addEventListener("message", onSwMessage);

    // initial: uses another tab's fresh data if any (< 50 s), else fetches
    tickRef.current();

    return () => {
      alive = false;
      window.clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onStorage);
      for (const ev of ["pointerdown", "keydown", "scroll", "touchstart"] as const) window.removeEventListener(ev, onInteract);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
    };
  }, [apply, runAlerts, open]);

  const refresh = useCallback(() => {
    failures.current = 0;
    tickRef.current();
  }, []);

  const value = useMemo<LiveState>(() => ({ ...state, refresh, toast: pushToast }), [state, refresh, pushToast]);

  return (
    <LiveContext.Provider value={value}>
      {children}
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </LiveContext.Provider>
  );
}

const EMPTY: LiveState = { data: null, prev: null, status: "idle", updatedAt: null, refresh: () => {}, toast: () => {} };

/** Live quotes (null data during SSR / before the first response). Safe outside the provider. */
export function useLive(): LiveState {
  return useContext(LiveContext) ?? EMPTY;
}
