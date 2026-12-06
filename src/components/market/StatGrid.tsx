import type { ReactNode } from "react";

export interface StatItem {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  /** small "추정" / "프리미엄" marker etc. */
  tag?: ReactNode;
}

/** Compact grid of key numbers (2 columns on mobile, up to 4 on desktop). */
export function StatGrid({ items, cols = 4 }: { items: StatItem[]; cols?: 2 | 3 | 4 }) {
  const grid = cols === 2 ? "sm:grid-cols-2" : cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-4";
  return (
    <dl className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line ${grid}`}>
      {items.map((it, i) => (
        <div key={i} className="bg-surface px-3 py-3">
          <dt className="flex items-center gap-1 text-xs text-muted">
            {it.label}
            {it.tag}
          </dt>
          <dd className="num mt-1 text-[15px] font-semibold text-ink">{it.value}</dd>
          {it.sub && <dd className="num mt-0.5 text-xs text-muted">{it.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}
