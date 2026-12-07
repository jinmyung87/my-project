"use client";

import { DEMO_DAYS } from "@/lib/site";
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { PlanId } from "@/lib/site";

/**
 * Demo premium state (no accounts/payments yet).
 * - Source of truth: localStorage "st_plan" = {"plan":"premium","exp":<ms>,"demo":true} (a bare "premium"/"pro" string is also accepted).
 * - Mirror cookie "st_premium=demo" (7 days) so server routes such as /api/premium/* can check it.
 * - Hydration-safe: the server and the first client render always see the free plan; `ready` flips to true after mount.
 */

export type PaidPlan = Exclude<PlanId, "free">;

export interface PremiumState {
  plan: PlanId;
  /** plan !== 'free' */
  isPremium: boolean;
  /** false during SSR and the hydration render — gate UI that must not flash on it */
  ready: boolean;
  /** true while a demo (trial) is active */
  isDemo: boolean;
  /** demo end time in epoch ms (null when no expiry) */
  expiresAt: number | null;
  startDemo: (plan?: PaidPlan) => void;
  endDemo: () => void;
}

export const PLAN_STORAGE_KEY = "st_plan";
export const PREMIUM_COOKIE = "st_premium";
/**
 * @deprecated Import DEMO_DAYS from "@/lib/site". This re-export only works inside Client Components:
 * read from a Server Component it is a client reference, not a number.
 */
export { DEMO_DAYS };
const DEMO_SECONDS = DEMO_DAYS * 24 * 60 * 60; // 604800

interface Stored {
  plan: PlanId;
  exp: number | null;
  demo: boolean;
}

const FREE: Stored = { plan: "free", exp: null, demo: false };

function isPaid(v: unknown): v is PaidPlan {
  return v === "premium" || v === "pro";
}

function parse(raw: string | null): Stored {
  if (!raw) return FREE;
  if (isPaid(raw)) return { plan: raw, exp: null, demo: false };
  try {
    const v = JSON.parse(raw) as Partial<Stored> | null;
    if (v && isPaid(v.plan)) {
      return { plan: v.plan, exp: typeof v.exp === "number" && Number.isFinite(v.exp) ? v.exp : null, demo: Boolean(v.demo) };
    }
  } catch {
    /* corrupted value → free */
  }
  return FREE;
}

/* ───────────── tiny external store over localStorage ───────────── */

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedVal: Stored = FREE;

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(PLAN_STORAGE_KEY);
  } catch {
    return null; // storage blocked (private mode / disabled)
  }
}

function getSnapshot(): Stored {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedVal = parse(raw);
  }
  return cachedVal;
}

function getServerSnapshot(): Stored {
  return FREE;
}

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === PLAN_STORAGE_KEY || e.key === null) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function setCookie(maxAgeSec: number) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie =
    maxAgeSec > 0
      ? `${PREMIUM_COOKIE}=demo; path=/; max-age=${Math.floor(maxAgeSec)}; SameSite=Lax${secure}`
      : `${PREMIUM_COOKIE}=; path=/; max-age=0; SameSite=Lax${secure}`;
}

function hasCookie(): boolean {
  return document.cookie.split(/;\s*/).some((c) => c.startsWith(`${PREMIUM_COOKIE}=demo`));
}

/** Start the 7-day demo. Call from event handlers only (reads the clock). */
export function startDemo(plan: PaidPlan = "premium") {
  const exp = Date.now() + DEMO_SECONDS * 1000;
  try {
    window.localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify({ plan, exp, demo: true } satisfies Stored));
  } catch {
    /* ignore */
  }
  setCookie(DEMO_SECONDS);
  emit();
}

/** End the demo / go back to the free plan. */
export function endDemo() {
  try {
    window.localStorage.removeItem(PLAN_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  setCookie(0);
  emit();
}

const noopSubscribe = () => () => {};

/** false on the server and during hydration, true afterwards. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/* ───────────── context ───────────── */

const FALLBACK: PremiumState = {
  plan: "free",
  isPremium: false,
  ready: false,
  isDemo: false,
  expiresAt: null,
  startDemo,
  endDemo,
};

const PremiumContext = createContext<PremiumState | null>(null);

export function PremiumProvider({ children }: { children: ReactNode }) {
  const stored = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const ready = useHydrated();

  // Expire finished demos and keep the cookie in sync with localStorage (clock read inside an effect only).
  useEffect(() => {
    if (stored.plan === "free") {
      if (hasCookie()) setCookie(0);
      return;
    }
    if (stored.exp === null) {
      // manually set plan without expiry (testing) — just make sure the server sees the cookie
      if (!hasCookie()) setCookie(DEMO_SECONDS);
      return;
    }
    const left = stored.exp - Date.now();
    if (left <= 0) {
      endDemo();
      return;
    }
    if (!hasCookie()) setCookie(Math.min(DEMO_SECONDS, left / 1000));
    // end the demo exactly when it expires if the tab stays open (cap to avoid setTimeout overflow)
    const t = window.setTimeout(endDemo, Math.min(left, 2 ** 31 - 1));
    return () => window.clearTimeout(t);
  }, [stored]);

  const value = useMemo<PremiumState>(() => {
    const plan: PlanId = ready ? stored.plan : "free";
    return {
      plan,
      isPremium: plan !== "free",
      ready,
      isDemo: ready && stored.demo,
      expiresAt: ready ? stored.exp : null,
      startDemo,
      endDemo,
    };
  }, [stored, ready]);

  return <PremiumContext.Provider value={value}>{children}</PremiumContext.Provider>;
}

/** Current plan + demo actions. Outside <PremiumProvider> it returns a free fallback. */
export function usePremium(): PremiumState {
  return useContext(PremiumContext) ?? FALLBACK;
}
