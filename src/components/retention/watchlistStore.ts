import { useSyncExternalStore } from "react";

/**
 * Watchlist (관심자산) persisted in localStorage "st_watchlist" — a tiny external store so every
 * <WatchButton> / <WatchlistBar> on the page (and other tabs) stays in sync. Client-only module.
 *
 * Id convention (keep stable — the home page maps ids to live quotes):
 *   gold · fx:usd · fx:jpy · coin:bitcoin · coin:ethereum · stock:005930 · stock:AAPL · index:kospi
 */

export interface WatchItem {
  id: string;
  label: string;
  /** internal path, e.g. "/crypto/ethereum" (external URLs are rejected) */
  href: string;
  /** epoch ms when added (set automatically) */
  addedAt?: number;
}

export type ToggleResult = "added" | "removed" | "limit";

export const WATCHLIST_KEY = "st_watchlist";
/** hard cap even for premium (keeps localStorage small) */
export const WATCHLIST_MAX = 100;

const EMPTY: WatchItem[] = [];
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedItems: WatchItem[] = EMPTY;

function isInternalPath(href: unknown): href is string {
  return typeof href === "string" && href.startsWith("/") && !href.startsWith("//") && !/[\s<>"']/.test(href);
}

function normalize(x: unknown): WatchItem | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || !o.id || typeof o.label !== "string" || !isInternalPath(o.href)) return null;
  return {
    id: o.id.slice(0, 80),
    label: o.label.slice(0, 40),
    href: o.href,
    addedAt: typeof o.addedAt === "number" && Number.isFinite(o.addedAt) ? o.addedAt : undefined,
  };
}

function parse(raw: string | null): WatchItem[] {
  if (!raw) return EMPTY;
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return EMPTY;
    const seen = new Set<string>();
    const out: WatchItem[] = [];
    for (const x of v) {
      const it = normalize(x);
      if (it && !seen.has(it.id)) {
        seen.add(it.id);
        out.push(it);
      }
    }
    return out.slice(0, WATCHLIST_MAX);
  } catch {
    return EMPTY;
  }
}

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(WATCHLIST_KEY);
  } catch {
    return null;
  }
}

/** Current items (stable reference while unchanged). */
export function getWatchlist(): WatchItem[] {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedItems = parse(raw);
  }
  return cachedItems;
}

function getServerSnapshot(): WatchItem[] {
  return EMPTY;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === WATCHLIST_KEY || e.key === null) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function write(items: WatchItem[]) {
  try {
    if (items.length) window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(items));
    else window.localStorage.removeItem(WATCHLIST_KEY);
  } catch {
    /* storage full / blocked */
  }
  for (const l of listeners) l();
}

/** Add an item (event handlers only). Returns false when `limit` is reached or the item is invalid. */
export function addWatch(item: WatchItem, limit: number = WATCHLIST_MAX): boolean {
  const it = normalize(item);
  if (!it) return false;
  const items = getWatchlist();
  if (items.some((x) => x.id === it.id)) return true;
  if (items.length >= Math.min(limit, WATCHLIST_MAX)) return false;
  write([...items, { ...it, addedAt: Date.now() }]);
  return true;
}

export function removeWatch(id: string) {
  const items = getWatchlist();
  if (!items.some((x) => x.id === id)) return;
  write(items.filter((x) => x.id !== id));
}

export function toggleWatch(item: WatchItem, limit: number = WATCHLIST_MAX): ToggleResult {
  if (getWatchlist().some((x) => x.id === item.id)) {
    removeWatch(item.id);
    return "removed";
  }
  return addWatch(item, limit) ? "added" : "limit";
}

export function clearWatchlist() {
  write([]);
}

const noopSubscribe = () => () => {};

/**
 * React hook: `{ items, ready }`. `items` is [] on the server and during hydration (`ready` false),
 * then the saved list — hydration-safe.
 */
export function useWatchlist(): { items: WatchItem[]; ready: boolean } {
  const items = useSyncExternalStore(subscribe, getWatchlist, getServerSnapshot);
  const ready = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  return { items, ready };
}
