"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { EventRow } from "@/lib/calendar";
import { fmtCountdown, kstWall } from "@/lib/calendar/time";

export type { EventRow };


const KIND_CLASS: Record<string, string> = {
  fomc: "bg-brand text-white",
  cpi: "bg-brand-2/10 text-brand-2",
  ppi: "bg-brand-2/10 text-brand-2",
  jobs: "bg-brand-2/10 text-brand-2",
  bok: "bg-accent-soft text-premium",
  "us-market": "bg-bg text-sub border border-line",
  krx: "bg-bg text-sub border border-line",
};

/**
 * Upcoming-event list. The server passes every event that had not ended at its reference time; after mount
 * this component reads the clock (in an effect), hides ended events, marks 오늘 / 다음 and shows a live
 * countdown ("발표까지 2일 3시간"). Optional type filters (chips).
 */
export function EventList({
  rows,
  filters,
  limit,
  pageSize = 20,
  compact = false,
  emptyText = "예정된 일정이 없습니다.",
}: {
  rows: EventRow[];
  /** filter chips: [{ kind, label }] — omit to hide */
  filters?: { kind: string; label: string }[];
  /** fixed number of rows (widget) — disables "더 보기" */
  limit?: number;
  pageSize?: number;
  compact?: boolean;
  emptyText?: string;
}) {
  const [now, setNow] = useState<number | null>(null);
  const [kind, setKind] = useState<string>("all");
  const [shown, setShown] = useState(pageSize);

  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const t = window.setInterval(tick, 30_000);
    return () => window.clearInterval(t);
  }, []);

  const visible = useMemo(() => {
    const live = now === null ? rows : rows.filter((r) => r.endUnix > now);
    return kind === "all" ? live : live.filter((r) => r.kind === kind);
  }, [rows, now, kind]);

  const today = now === null ? null : kstWall(now).dateKey;
  const nextId = now === null ? null : visible.find((r) => r.unix > now)?.id;
  const count = limit ?? shown;
  const list = visible.slice(0, count);

  return (
    <div>
      {filters && filters.length > 0 && (
        <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="일정 종류 필터">
          {[{ kind: "all", label: "전체" }, ...filters].map((f) => (
            <button
              key={f.kind}
              type="button"
              aria-pressed={kind === f.kind}
              onClick={() => {
                setKind(f.kind);
                setShown(pageSize);
              }}
              className={`chip shrink-0 ${kind === f.kind ? "border-brand bg-brand text-white" : "hover:bg-bg"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
      {list.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-line/70">
          {list.map((r) => {
            const isToday = today !== null && r.kstDate === today;
            const isNext = r.id === nextId;
            const ongoing = now !== null && r.unix <= now && now < r.endUnix;
            return (
              <li key={r.id} className={`flex gap-3 py-3 ${isNext ? "-mx-2 rounded-xl bg-accent-soft/60 px-2" : ""}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className={`rounded-md px-1.5 py-0.5 font-semibold ${KIND_CLASS[r.kind] ?? "bg-bg text-sub"}`}>{r.kindLabel}</span>
                    {r.badge && <span className="rounded-md border border-line px-1.5 py-0.5 text-sub">{r.badge}</span>}
                    {isToday && <span className="rounded-md bg-up-soft px-1.5 py-0.5 font-semibold text-up">오늘</span>}
                    {isNext && <span className="rounded-md bg-accent px-1.5 py-0.5 font-semibold text-brand">다음</span>}
                    <span className="num text-sub">{r.when}</span>
                  </div>
                  <Link href={r.href} className="mt-1 block font-semibold text-ink hover:underline">
                    {r.title}
                  </Link>
                  {!compact && r.detail && <p className="mt-0.5 text-xs leading-5 text-muted">{r.detail}</p>}
                </div>
                <div className="num shrink-0 self-center text-right text-xs text-sub" aria-live="off">
                  {now === null ? null : ongoing ? (
                    <span className="font-semibold text-up">{r.verb === "발표" ? "발표됨" : r.verb === "휴장" ? "휴장 중" : "진행 중"}</span>
                  ) : (
                    <>
                      <span className="block text-muted">{r.verb}까지</span>
                      <span className="font-semibold text-ink">{fmtCountdown(r.unix - now)}</span>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {limit === undefined && visible.length > list.length && (
        <button type="button" className="btn-ghost mt-3 w-full" onClick={() => setShown((n) => n + pageSize)}>
          일정 더 보기 ({visible.length - list.length}개 남음)
        </button>
      )}
    </div>
  );
}
