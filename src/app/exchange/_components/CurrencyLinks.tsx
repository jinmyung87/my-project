import Link from "next/link";
import { CURRENCIES } from "@/lib/data/universe";
import { currencyProfile } from "@/lib/analysis/content/fx";

/** Chip links to every /exchange/[currency] page (crawlable internal links). `current` slug is skipped. */
export function CurrencyLinks({ current, className = "" }: { current?: string; className?: string }) {
  return (
    <ul className={`flex flex-wrap gap-1.5 ${className}`}>
      {CURRENCIES.filter((c) => c.slug !== current).map((c) => (
        <li key={c.code}>
          <Link href={`/exchange/${c.slug}`} className="chip hover:border-brand-2/40 hover:text-ink">
            <span aria-hidden="true">{c.flag}</span>
            {currencyProfile(c).short} 환율
          </Link>
        </li>
      ))}
    </ul>
  );
}
