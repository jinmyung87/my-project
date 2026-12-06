import type { DataStatus } from "@/lib/types";
import { fmtKstDateTime, isoOf } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";

/** "데이터: Yahoo Finance · 12월 7일(월) 02:46 기준" + stale badge when the snapshot was used. */
export function DataStatusNote({ status, className = "", extra }: { status?: DataStatus | null; className?: string; extra?: string }) {
  if (!status) return null;
  return (
    <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted ${className}`}>
      <span>데이터: {status.source}</span>
      {status.fetchedAt > 0 && (
        <span>
          · <time dateTime={isoOf(status.fetchedAt)}>{fmtKstDateTime(status.fetchedAt)}</time> 기준 (KST)
        </span>
      )}
      {extra && <span>· {extra}</span>}
      {status.stale && <Badge variant="warn">지연 데이터</Badge>}
    </p>
  );
}
