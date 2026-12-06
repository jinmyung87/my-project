import Link from "next/link";
import { fmtMoney } from "@/lib/format";
import { ChangeText } from "./ChangeText";
import { Sparkline } from "./Sparkline";

/**
 * Small quote card: name, price, daily change and an optional sparkline. Links to `href` when given.
 * Server-renderable; use in grids: <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">…</div>
 */
export function MiniQuote({
  name,
  href,
  price,
  currency,
  changePct,
  spark,
  sub,
  priceSuffix,
  className = "",
}: {
  name: string;
  href?: string;
  price: number;
  /** 'KRW' | 'USD' | 'pt' | '%' ... (see fmtMoney) */
  currency: string;
  changePct?: number;
  /** recent values oldest→newest (e.g. coin.sparkline7d or last 30 daily closes) */
  spark?: number[];
  /** small gray line under the name, e.g. "1돈 · 국제 환산" or "BTC" */
  sub?: string;
  /** appended after the price, e.g. "/돈" */
  priceSuffix?: string;
  className?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">{name}</p>
          {sub && <p className="truncate text-[11px] text-muted">{sub}</p>}
        </div>
        {spark && spark.length > 1 && <Sparkline values={spark} width={64} height={24} className="mt-0.5 shrink-0" />}
      </div>
      <p className="num mt-2 truncate text-[17px] font-bold tracking-tight text-ink">
        {fmtMoney(price, currency)}
        {priceSuffix && <span className="ml-0.5 text-xs font-medium text-muted">{priceSuffix}</span>}
      </p>
      {changePct !== undefined && <ChangeText pct={changePct} className="text-xs" />}
    </>
  );
  const base = `block rounded-xl border border-line bg-surface px-3 py-2.5 ${className}`;
  if (!href) return <div className={base}>{body}</div>;
  return (
    <Link href={href} className={`${base} transition-colors hover:border-brand-2/40 hover:bg-bg`}>
      {body}
    </Link>
  );
}
