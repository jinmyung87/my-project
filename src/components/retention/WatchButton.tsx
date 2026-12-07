"use client";

import Link from "next/link";
import { useState } from "react";
import { FREE_WATCHLIST_LIMIT } from "@/lib/site";
import { usePremium } from "@/components/premium/PremiumProvider";
import { trackEvent } from "@/components/layout/Analytics";
import { toggleWatch, useWatchlist, type WatchItem } from "./watchlistStore";
import { AlertButton } from "./AlertButton";

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6">
      <path d="M10 2.8l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * "☆ 관심 추가" toggle. Saves {id,label,href} to localStorage (see watchlistStore id convention).
 * Free plan: up to FREE_WATCHLIST_LIMIT items, then an inline message linking /premium.
 * Also shows "알림 받기" (browser condition alerts, see components/live) for ids with live quotes; `alert={false}` hides it.
 */
export function WatchButton({
  item,
  size = "md",
  className = "",
  alert = true,
}: {
  item: WatchItem;
  size?: "sm" | "md";
  className?: string;
  /** show the "알림 받기" button next to it (default true) */
  alert?: boolean;
}) {
  const { items, ready } = useWatchlist();
  const { isPremium } = usePremium();
  const [limitHit, setLimitHit] = useState(false);
  const saved = ready && items.some((x) => x.id === item.id);

  function onClick() {
    const res = toggleWatch(item, isPremium ? Number.POSITIVE_INFINITY : FREE_WATCHLIST_LIMIT);
    setLimitHit(res === "limit");
    if (res === "added") trackEvent("watchlist_add", { item_id: item.id });
  }

  const pad = size === "sm" ? "px-2.5 text-xs" : "px-3 text-sm";
  return (
    <span className={`inline-flex flex-col items-start gap-1.5 ${className}`}>
      <span className="inline-flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onClick}
          aria-pressed={saved}
          aria-label={`${item.label} 관심자산`}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border font-semibold transition-colors ${pad} ${
            saved
              ? "border-accent bg-accent-soft text-premium hover:brightness-95"
              : "border-line bg-surface text-sub hover:border-accent/60 hover:text-ink"
          }`}
        >
          <StarIcon filled={saved} />
          <span aria-hidden="true">{saved ? "관심 추가됨" : "관심 추가"}</span>
        </button>
        {alert && <AlertButton watchId={item.id} label={item.label} size={size} />}
      </span>
      {limitHit && (
        <span role="status" className="max-w-xs rounded-lg bg-accent-soft px-2.5 py-1.5 text-xs leading-5 text-ink">
          무료 플랜은 관심자산을 {FREE_WATCHLIST_LIMIT}개까지 저장할 수 있어요.{" "}
          <Link href="/premium" className="font-semibold text-premium underline underline-offset-2">
            프리미엄은 무제한 (지금은 결제 없이 데모 체험)
          </Link>
        </span>
      )}
    </span>
  );
}
