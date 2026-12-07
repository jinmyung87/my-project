"use client";

import { useState } from "react";
import { AlertDialog } from "@/components/live/AlertDialog";
import { alertTargetForWatchId } from "@/components/live/format";
import { useAlerts } from "@/components/live/stores";

function BellIcon({ filled }: { filled: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6">
      <path
        d="M10 2.8a4.6 4.6 0 00-4.6 4.6v2.4L4 12.6h12l-1.4-2.8V7.4A4.6 4.6 0 0010 2.8zM8.2 15a1.9 1.9 0 003.6 0"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * "알림 받기" (bell) — opens the browser-alert dialog pre-filled for a watch id
 * (gold · fx:usd · coin:<id> · index:<key> · analysis:<asset>). Renders nothing for ids without live data.
 * Shown automatically next to <WatchButton> (opt out with `alert={false}` there).
 */
export function AlertButton({
  watchId,
  label,
  size = "md",
  className = "",
}: {
  watchId: string;
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { alerts, ready } = useAlerts();
  const target = alertTargetForWatchId(watchId);
  if (!target) return null;
  const isAnalysis = watchId.startsWith("analysis:");
  const count = ready
    ? alerts.filter((a) =>
        "key" in a ? a.key === target.key : "asset" in a ? a.asset === target.ta : a.kind === "kimchi" && target.key === "coin:bitcoin",
      ).length
    : 0;
  const pad = size === "sm" ? "px-2.5 text-xs" : "px-3 text-sm";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`${label} 알림 받기${count ? ` (설정된 알림 ${count}개)` : ""}`}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border font-semibold transition-colors ${pad} ${
          count ? "border-brand-2/40 bg-down-soft text-brand-2" : "border-line bg-surface text-sub hover:border-brand-2/50 hover:text-ink"
        } ${className}`}
      >
        <BellIcon filled={count > 0} />
        <span aria-hidden="true">{count ? `알림 ${count}` : "알림 받기"}</span>
      </button>
      <AlertDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`${label} 알림 받기`}
        initialKey={target.key}
        initialTa={target.ta}
        initialKind={isAnalysis ? "zone" : "above"}
      />
    </>
  );
}
