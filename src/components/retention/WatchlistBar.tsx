"use client";

import Link from "next/link";
import { useState } from "react";
import { FREE_WATCHLIST_LIMIT } from "@/lib/site";
import { fmtPct, toneOf } from "@/lib/format";
import type { Tone } from "@/lib/types";
import { usePremium } from "@/components/premium/PremiumProvider";
import { trackEvent } from "@/components/layout/Analytics";
import { addWatch, removeWatch, useWatchlist, type WatchItem } from "./watchlistStore";

/** Pre-formatted live quote for a watch id (built by the page on the server). */
export interface WatchQuote {
  /** formatted price, e.g. "63,408,000원" */
  price: string;
  /** daily change % (colored up red / down blue) */
  changePct?: number;
}

const TONE_TEXT: Record<Tone, string> = { up: "text-up", down: "text-down", flat: "text-muted" };

/**
 * "내 관심자산" bar for the home page: chips of saved items (with live quotes when `quotes` has the id),
 * remove buttons, and an empty state that explains the "☆ 관심 추가" buttons (+ optional one-tap suggestions).
 */
export function WatchlistBar({
  quotes = {},
  suggestions = [],
  title = "내 관심자산",
  className = "",
}: {
  /** id → quote, e.g. { "coin:bitcoin": { price: "63,408,000원", changePct: -1.2 } } */
  quotes?: Record<string, WatchQuote>;
  /** shown as "+ 비트코인" quick-add buttons in the empty state */
  suggestions?: WatchItem[];
  title?: string;
  className?: string;
}) {
  const { items, ready } = useWatchlist();
  const { isPremium } = usePremium();
  const [limitHit, setLimitHit] = useState(false);
  const limit = isPremium ? Number.POSITIVE_INFINITY : FREE_WATCHLIST_LIMIT;

  function quickAdd(item: WatchItem) {
    const ok = addWatch(item, limit);
    setLimitHit(!ok);
    if (ok) trackEvent("watchlist_add", { item_id: item.id, via: "suggestion" });
  }

  const freshSuggestions = suggestions.filter((s) => !items.some((x) => x.id === s.id));

  return (
    <section aria-label={title} className={`card ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-base font-bold tracking-tight text-ink">
          <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 text-accent" fill="currentColor">
            <path d="M10 2.8l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z" />
          </svg>
          {title}
          {ready && (
            <span className="num text-xs font-medium text-muted">
              {items.length}
              {!isPremium && `/${FREE_WATCHLIST_LIMIT}`}
            </span>
          )}
        </h2>
        <p className="flex items-center gap-2 text-[11px] text-muted">
          이 기기 브라우저에만 저장됩니다
          <Link href="/alerts" className="inline-flex min-h-11 items-center font-semibold text-brand-2 underline underline-offset-2">
            내 알림
          </Link>
        </p>
      </div>

      {!ready ? (
        <div aria-hidden="true" className="mt-3 flex gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 w-28 animate-pulse rounded-xl bg-bg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-line px-3 py-3">
          <p className="text-sm leading-6 text-sub">
            시세 페이지의 <span className="font-semibold whitespace-nowrap text-ink">☆ 관심 추가</span> 버튼을 누르면 자주 보는 자산이 여기에 모여, 다음
            방문 때 한눈에 확인할 수 있어요.
          </p>
          {freshSuggestions.length > 0 && (
            <ul className="mt-2.5 flex flex-wrap gap-2" aria-label="자주 찾는 자산 바로 추가">
              {freshSuggestions.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => quickAdd(s)} className="chip min-h-11 px-3.5 text-sm hover:border-accent/60 hover:text-ink">
                    <span aria-hidden="true">+</span> {s.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {items.map((it) => {
            const q = quotes[it.id];
            return (
              <li key={it.id} className="flex items-stretch overflow-hidden rounded-xl border border-line bg-surface">
                <Link href={it.href} className="flex min-h-11 flex-col justify-center px-3 py-1.5 hover:bg-bg">
                  <span className="text-sm font-semibold text-ink">{it.label}</span>
                  {q && (
                    <span className="num text-xs text-sub">
                      {q.price}
                      {typeof q.changePct === "number" && Number.isFinite(q.changePct) && (
                        <span className={`ml-1 font-semibold ${TONE_TEXT[toneOf(q.changePct)]}`}>{fmtPct(q.changePct)}</span>
                      )}
                    </span>
                  )}
                </Link>
                <button
                  type="button"
                  onClick={() => removeWatch(it.id)}
                  aria-label={`${it.label} 관심자산에서 삭제`}
                  className="flex min-w-11 items-center justify-center border-l border-line px-2 text-muted hover:bg-bg hover:text-ink"
                >
                  <svg aria-hidden="true" viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" strokeLinecap="round" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {limitHit && (
        <p role="status" className="mt-2 text-xs text-sub">
          무료 플랜은 관심자산을 {FREE_WATCHLIST_LIMIT}개까지 저장할 수 있어요.{" "}
          <Link href="/premium" className="font-semibold text-premium underline underline-offset-2">
            프리미엄은 무제한 (지금은 결제 없이 데모 체험)
          </Link>
        </p>
      )}
    </section>
  );
}
