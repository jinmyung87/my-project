import type { StockQuote } from "@/lib/types";
import { fmtMoney } from "@/lib/format";
import { PctText } from "@/components/market/ChangeText";
import { stockHref } from "@/lib/data/stockPages";
import Link from "next/link";

/** Compact top-N list of US movers (name, symbol, price, daily change). Data only — no commentary. */
export function MoverList({ title, items, limit = 5 }: { title: string; items: StockQuote[]; limit?: number }) {
  const list = items.slice(0, limit);
  return (
    <div className="card">
      <h3 className="text-sm font-bold text-ink">{title}</h3>
      {list.length === 0 ? (
        <p className="mt-2 text-sm text-muted">데이터를 불러오지 못했습니다.</p>
      ) : (
        <ol className="mt-2 divide-y divide-line/70">
          {list.map((s, i) => (
            <li key={s.key} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="num w-4 shrink-0 text-xs text-muted">{i + 1}</span>
                <span className="min-w-0">
                  {stockHref(s.symbol) ? (
                    <Link href={stockHref(s.symbol) as string} className="block truncate font-medium text-ink hover:underline">
                      {s.name}
                    </Link>
                  ) : (
                    <span className="block truncate font-medium text-ink">{s.name}</span>
                  )}
                  <span className="block truncate text-[11px] text-muted">{s.symbol}</span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="num block text-ink">{fmtMoney(s.price, s.currency)}</span>
                <PctText pct={s.changePct} className="text-xs" />
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
