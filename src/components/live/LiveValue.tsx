"use client";

import type { ReactNode } from "react";
import { isNum, toneClass, toneOf } from "@/lib/format";
import { useLive } from "./LiveProvider";
import { fmtArrowPct, fmtLive } from "./format";
import type { QuotesPayload } from "./types";
import styles from "./live.module.css";

/** Direction of the last change of quote `k` (derived during render from the current and previous payloads). */
export function flashOf(data: QuotesPayload | null, prev: QuotesPayload | null, k: string): "up" | "down" | null {
  const a = prev?.q[k]?.p;
  const b = data?.q[k]?.p;
  if (!isNum(a) || !isNum(b) || a === b) return null;
  return b > a ? "up" : "down";
}

/**
 * A live number. Renders `fallback` (e.g. the server-formatted value) until the first /api/quotes response,
 * then the live value; flashes red/blue for ~1.4 s when it changes. Not an aria-live region on purpose
 * (the ticker bar announces updates, throttled).
 *
 * <LiveValue k="coin:bitcoin" fallback={fmtKrw(btc.upbitKrw)} />  ·  <LiveValue k="fx:usd" field="c" />
 */
export function LiveValue({
  k,
  field = "p",
  fallback = "-",
  className = "",
}: {
  /** quote key, e.g. "coin:bitcoin", "fx:usd", "gold", "index:kospi" */
  k: string;
  /** "p" price, "c" change % ("▲1.23%", coloured), "u" USD price */
  field?: "p" | "c" | "u";
  fallback?: ReactNode;
  className?: string;
}) {
  const { data, prev, updatedAt } = useLive();
  const q = data?.q[k];
  if (!q) return <span className={`num ${className}`}>{fallback}</span>;
  if (field === "c") {
    return <span className={`num ${toneClass(toneOf(q.c))} ${className}`}>{fmtArrowPct(q.c) || "-"}</span>;
  }
  const text = field === "u" ? (isNum(q.u) ? fmtLive({ p: q.u, cur: "USD" }) : "-") : fmtLive(q);
  const dir = flashOf(data, prev, k);
  return (
    <span
      key={dir ? `${updatedAt}` : "still"}
      className={`num ${dir === "up" ? styles.flashUp : dir === "down" ? styles.flashDown : ""} ${className}`}
    >
      {text}
    </span>
  );
}
