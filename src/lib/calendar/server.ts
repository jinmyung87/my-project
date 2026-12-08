/**
 * Server-only data helpers for the calendar pages: the reference time for "upcoming" lists and the
 * "발표일 시장 반응" table. Both derive from the cached market getters (never the clock).
 */
import { getLongHistory } from "../data/market";
import type { LongHistoryKey } from "../types";
import { CALENDAR_AS_OF_UNIX, type CalendarKind, pastEvents } from "./index";
import { sessionChange } from "./reaction";

/**
 * Reference instant for server-rendered upcoming lists: the newest market-data timestamp, but never earlier
 * than the date the schedule was checked. Client components re-filter with the real clock after mount.
 */
export async function getCalendarReference(): Promise<number> {
  const h = await getLongHistory("usdkrw").catch(() => null);
  return Math.max(CALENDAR_AS_OF_UNIX, h?.status.fetchedAt ?? 0);
}

export const REACTION_ASSETS: { key: LongHistoryKey; label: string; href: string }[] = [
  { key: "usdkrw", label: "원/달러", href: "/exchange" },
  { key: "gold", label: "국제 금", href: "/gold" },
  { key: "spx", label: "S&P 500", href: "/stocks" },
  { key: "btc", label: "비트코인", href: "/bitcoin" },
];

export interface ReactionRow {
  id: string;
  title: string;
  /** US date of the release */
  date: string;
  /** % change per REACTION_ASSETS key (null = not available) */
  changes: (number | null)[];
}

export interface ReactionTable {
  rows: ReactionRow[];
  /** "Yahoo Finance" etc. */
  source: string | null;
  fetchedAt: number | null;
}

/** Session-of-release % changes for the most recent past events of a kind (skips rows with no data). */
export async function getReactionTable(kind: CalendarKind, ref: number, limit = 8): Promise<ReactionTable> {
  const histories = await Promise.all(REACTION_ASSETS.map((a) => getLongHistory(a.key).catch(() => null)));
  const fetchedAt = histories.reduce<number | null>((m, h) => (h ? Math.max(m ?? 0, h.status.fetchedAt) : m), null);
  const source = histories.find((h) => h)?.status.source ?? null;
  const events = pastEvents(ref, { kinds: [kind] }).filter((e) => !e.title.includes("금리 결정 없음"));
  const rows: ReactionRow[] = [];
  for (const e of events) {
    const changes = histories.map((h) => sessionChange(h?.points, e.localDate, { asOf: h?.status.fetchedAt })?.pct ?? null);
    if (changes.every((c) => c === null)) continue;
    rows.push({ id: e.id, title: e.title, date: e.localDate, changes });
    if (rows.length >= limit) break;
  }
  return { rows, source, fetchedAt };
}
