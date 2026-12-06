import type { ReactNode } from "react";
import type { DataStatus } from "@/lib/types";
import { fmtMoney } from "@/lib/format";
import { ChangeText } from "./ChangeText";
import { DataStatusNote } from "./DataStatusNote";

export interface HeroSub {
  label: string;
  value: ReactNode;
  pct?: number;
}

/**
 * Page hero: H1 with the target keyword, the big number, daily change and secondary quotes.
 */
export function PriceHero({
  title,
  kicker,
  priceLabel,
  price,
  currency = "KRW",
  change,
  changePct,
  priceSuffix,
  subs = [],
  status,
  children,
}: {
  /** H1 text — must contain the page's primary keyword, e.g. "오늘 금시세" */
  title: string;
  kicker?: ReactNode;
  priceLabel?: ReactNode;
  price?: number;
  currency?: string;
  change?: number;
  changePct?: number;
  /** e.g. "/ 1돈" */
  priceSuffix?: string;
  subs?: HeroSub[];
  status?: DataStatus | null;
  children?: ReactNode;
}) {
  return (
    <header className="card">
      {kicker && <p className="text-xs font-semibold text-muted">{kicker}</p>}
      <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{title}</h1>
      {price !== undefined && (
        <div className="mt-3">
          {priceLabel && <p className="text-sm text-sub">{priceLabel}</p>}
          <p className="num mt-0.5 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            {fmtMoney(price, currency)}
            {priceSuffix && <span className="ml-1 text-base font-semibold text-muted">{priceSuffix}</span>}
          </p>
          {(change !== undefined || changePct !== undefined) && (
            <p className="mt-1 text-base">
              <ChangeText value={change} pct={changePct} currency={currency} />
              <span className="ml-1.5 text-xs text-muted">전일 대비</span>
            </p>
          )}
        </div>
      )}
      {subs.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {subs.map((s, i) => (
            <li key={i} className="rounded-xl bg-bg px-3 py-2">
              <p className="text-[11px] text-muted">{s.label}</p>
              <p className="num text-sm font-semibold text-ink">{s.value}</p>
              {s.pct !== undefined && <ChangeText pct={s.pct} className="text-xs" />}
            </li>
          ))}
        </ul>
      )}
      {children}
      <DataStatusNote status={status} className="mt-3" />
    </header>
  );
}
