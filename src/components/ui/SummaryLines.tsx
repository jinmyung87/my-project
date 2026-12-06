import { fmtKstDateTime, isoOf, isNum } from "@/lib/format";

/**
 * "3줄 요약" card: numbered lines (무슨 일 / 왜 / 내게 의미).
 * Lines must be generated from data (never hard-coded market text).
 */
export function SummaryLines({
  lines,
  title = "3줄 요약",
  asOf,
  id,
  className = "",
}: {
  /** exactly 3 lines recommended — PageContent.summary */
  lines: readonly string[];
  title?: string;
  /** unix seconds of the data used — shows "12월 7일(월) 09:00 기준" */
  asOf?: number;
  /** anchor id */
  id?: string;
  className?: string;
}) {
  const list = lines.filter((l) => l && l.trim());
  if (!list.length) return null;
  return (
    <section id={id} aria-label={title || "요약"} className={`card scroll-mt-20 border-brand/10 bg-gradient-to-br from-surface to-accent-soft/40 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        {title && <h2 className="text-base font-bold tracking-tight text-ink">{title}</h2>}
        {isNum(asOf) && asOf > 0 && (
          <p className="text-[11px] text-muted">
            <time dateTime={isoOf(asOf)}>{fmtKstDateTime(asOf)}</time> 기준
          </p>
        )}
      </div>
      <ol className="mt-3 space-y-2.5">
        {list.map((line, i) => (
          <li key={i} className="flex gap-3 text-[15px] leading-6 text-ink">
            <span
              aria-hidden="true"
              className="num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white"
            >
              {i + 1}
            </span>
            <span>{line}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
