import Link from "next/link";
import { STOCK_PAGE_LINKS } from "@/lib/data/stockPages";
import { Section } from "@/components/ui/Section";

/** "종목별 시세" — static, crawlable links to every /stocks/<ticker> page (no prices, so it never goes stale). */
export function StockLinkGrid() {
  const groups = [
    { key: "KR", title: "국내 종목", items: STOCK_PAGE_LINKS.filter((l) => l.market === "KR") },
    { key: "US", title: "미국 종목", items: STOCK_PAGE_LINKS.filter((l) => l.market === "US") },
  ];
  return (
    <Section id="stock-pages" title="종목별 시세" subtitle="종목을 누르면 현재가, 52주 범위, 기간별 수익률과 추세 진단을 볼 수 있습니다.">
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.key}>
            <h3 className="mb-2 text-sm font-bold text-ink">{g.title}</h3>
            <ul className="flex flex-wrap gap-1.5">
              {g.items.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="inline-block rounded-full border border-line bg-surface px-3 py-1 text-sm text-sub hover:border-brand hover:text-ink" title={l.label}>
                    {l.name}
                    {l.ticker !== l.name && l.market === "US" && <span className="ml-1 text-xs text-muted">{l.ticker}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  );
}
