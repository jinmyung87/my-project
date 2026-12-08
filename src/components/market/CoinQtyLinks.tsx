import Link from "next/link";
import { coinQtyLinks, hasCoinQty, qtyCoinDef, qtyCoinName } from "@/lib/analysis/content/coinqty";

/**
 * "수량별 환산" link grid for a coin (Server Component, no data fetching). Renders nothing for coins without
 * curated quantity pages, so it is safe to drop into any coin page:
 *
 *   <CoinQtyLinks coinId="bitcoin" />
 */
export function CoinQtyLinks({ coinId, current, className = "" }: { coinId: string; current?: number; className?: string }) {
  if (!hasCoinQty(coinId)) return null;
  const def = qtyCoinDef(coinId);
  const links = coinQtyLinks(coinId);
  if (!def || !links.length) return null;
  const name = qtyCoinName(def);
  return (
    <section id="qty" aria-label={`${name} 수량별 환산`} className={`card scroll-mt-20 ${className}`}>
      <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">{name} 수량별 환산</h2>
      <p className="mt-0.5 text-xs text-muted">수량을 누르면 오늘 원화 가격과 김프 차이, 지난 가치 비교를 볼 수 있습니다.</p>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {links.map((l) => (
          <li key={l.href}>
            {l.amount === current ? (
              <span aria-current="page" className="block rounded-lg border border-brand bg-accent-soft/50 px-3 py-2 text-sm font-semibold text-ink">
                {l.label}
              </span>
            ) : (
              <Link href={l.href} prefetch={false} className="block rounded-lg border border-line px-3 py-2 text-sm text-sub hover:border-brand-2 hover:text-ink">
                {l.label} 가격
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
