import Link from "next/link";
import { HEAT_PERIOD_LABEL, type HeatPeriod, type HeatTile } from "@/lib/analysis/heatmap/tiles";
import { fmtPct, isNum, toneClass, toneOf } from "@/lib/format";

/** Text fallback under each treemap: top gainers / losers for one period (links, readable without the map). */
export function HeatMovers({ tiles, period, n = 5 }: { tiles: HeatTile[]; period: HeatPeriod; n?: number }) {
  const withChange = tiles.filter((t) => isNum(t.changes[period]));
  if (withChange.length < 2) return null;
  const sorted = [...withChange].sort((a, b) => (b.changes[period] as number) - (a.changes[period] as number));
  const k = Math.min(n, Math.floor(sorted.length / 2));
  const up = sorted.slice(0, k);
  const down = sorted.slice(-k).reverse();
  const col = (title: string, list: HeatTile[]) => (
    <div className="min-w-0">
      <h3 className="mb-1 text-sm font-semibold text-sub">{title}</h3>
      <ol className="space-y-1 text-sm">
        {list.map((t) => {
          const v = t.changes[period] as number;
          return (
            <li key={t.key} className="flex items-center justify-between gap-2">
              <Link href={t.href} prefetch={false} className="link min-w-0 truncate">
                {t.name}
                {t.short !== t.name && <span className="ml-1 text-xs text-muted">{t.short}</span>}
              </Link>
              <span className={`num shrink-0 font-semibold ${toneClass(toneOf(v))}`}>{fmtPct(v)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
  return (
    <div className="grid gap-4 rounded-xl border border-line bg-surface p-3 sm:grid-cols-2">
      {col(`${HEAT_PERIOD_LABEL[period]} 등락률 상위`, up)}
      {col(`${HEAT_PERIOD_LABEL[period]} 등락률 하위`, down)}
    </div>
  );
}
