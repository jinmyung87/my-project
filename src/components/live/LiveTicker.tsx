"use client";

import Link from "next/link";
import { Suspense } from "react";
import { fmtKstTime, isNum, toneClass, toneOf } from "@/lib/format";
import { useLive } from "./LiveProvider";
import { flashOf } from "./LiveValue";
import { TabTitleTicker } from "./TabTitleTicker";
import { fmtArrowPct, fmtLive } from "./format";
import { TICKER_KEYS } from "./types";
import styles from "./live.module.css";

/** Screen readers hear at most one update per 5 minutes (bucketed data time → derived text, no timers). */
const ANNOUNCE_BUCKET_S = 300;

/**
 * Row of live quotes. Generic: pass `items` (quote keys + short labels); defaults to the global ticker set.
 * Height is fixed by the parent (no layout shift); values show "—" until the first response.
 */
export function LiveTicker({ items = TICKER_KEYS, className = "" }: { items?: ReadonlyArray<{ key: string; label: string }>; className?: string }) {
  const { data, prev, updatedAt } = useLive();
  return (
    <ul className={`flex items-stretch ${className}`}>
      {items.map(({ key, label }) => {
        const q = data?.q[key];
        const dir = flashOf(data, prev, key);
        const value = q ? (key === "fng" ? `${fmtLive(q)}${q.l ? ` ${q.l}` : ""}` : fmtLive(q)) : "—";
        const inner = (
          <>
            <span className="text-muted">{label}</span>
            <span
              key={dir ? `${updatedAt}` : "still"}
              className={`num px-0.5 font-semibold text-ink ${dir === "up" ? styles.flashUp : dir === "down" ? styles.flashDown : ""}`}
            >
              {value}
            </span>
            {q && isNum(q.c) && <span className={`num font-medium ${toneClass(toneOf(q.c))}`}>{fmtArrowPct(q.c)}</span>}
          </>
        );
        return (
          <li key={key} className="flex shrink-0 items-stretch">
            {q ? (
              <Link href={q.href} className="flex items-center gap-1.5 px-2.5 whitespace-nowrap hover:bg-bg">
                {inner}
              </Link>
            ) : (
              <span className="flex items-center gap-1.5 px-2.5 whitespace-nowrap">{inner}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Slim site-wide bar under the header: 원/달러 · 금 1돈 · BTC · 코스피 · 공포탐욕 + "자동 갱신 중 · hh:mm 기준" + 내 알림.
 * Mounted once in the root layout (inside <LiveProvider>). Also hosts the tab-title ticker.
 */
export function LiveTickerBar() {
  const { data, status } = useLive();
  const asOf = data?.asOf;
  const statusText =
    status === "error"
      ? "연결 지연 · 다시 시도 중"
      : status === "paused"
        ? `일시정지${isNum(asOf) && asOf > 0 ? ` · ${fmtKstTime(asOf)} 기준` : ""}`
        : data
          ? `자동 갱신 중 · ${fmtKstTime(asOf)} 기준`
          : "시세 불러오는 중";
  const announce =
    isNum(asOf) && asOf > 0 ? `실시간 시세 ${fmtKstTime(Math.floor(asOf / ANNOUNCE_BUCKET_S) * ANNOUNCE_BUCKET_S)} 무렵 기준으로 갱신됨` : "";

  return (
    <div className="border-b border-line bg-surface text-xs">
      <div className="mx-auto flex h-11 max-w-6xl items-stretch">
        <div
          className="no-scrollbar flex min-w-0 flex-1 items-stretch overflow-x-auto px-1.5 sm:px-2.5"
          role="region"
          aria-label="주요 시세 (1분마다 자동 갱신)"
        >
          <LiveTicker />
        </div>
        <div
          className="hidden shrink-0 items-center gap-1.5 px-2 text-[11px] text-muted lg:flex"
          title="1분마다 자동으로 새 시세를 불러옵니다 (데이터 원천에 따라 지연될 수 있음)"
        >
          <span aria-hidden="true" className={`${styles.dot} ${status === "error" ? styles.dotError : status === "ok" ? "" : styles.dotIdle}`} />
          <span className="num whitespace-nowrap">{statusText}</span>
        </div>
        <Link
          href="/alerts"
          className="flex shrink-0 items-center gap-1 border-l border-line px-3 font-semibold whitespace-nowrap text-brand-2 hover:bg-bg"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor">
            <path d="M10 2a5 5 0 00-5 5v2.6L3.6 12.4A1 1 0 004.5 14h11a1 1 0 00.9-1.6L15 9.6V7a5 5 0 00-5-5zm-2 13a2 2 0 004 0H8z" />
          </svg>
          내 알림
        </Link>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
      {/* usePathname can suspend under Cache Components → own boundary */}
      <Suspense fallback={null}>
        <TabTitleTicker />
      </Suspense>
    </div>
  );
}
