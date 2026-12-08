import Link from "next/link";
import type { CalculatorLink } from "@/lib/analysis/calculators";

/** Grid of calculator link cards (crawlable <Link>s). */
export function CalculatorCards({ links, cols = 2 }: { links: readonly CalculatorLink[]; cols?: 2 | 3 }) {
  return (
    <ul className={`grid gap-2 sm:grid-cols-2 ${cols === 3 ? "lg:grid-cols-3" : ""}`}>
      {links.map((l) => (
        <li key={l.href}>
          <Link href={l.href} className="card block h-full p-4 transition-colors hover:border-brand-2/40 hover:bg-bg sm:p-4">
            <span className="flex items-center justify-between gap-2 text-[15px] font-bold text-ink">
              {l.label}
              <span aria-hidden="true" className="text-muted">
                →
              </span>
            </span>
            <span className="mt-1 block text-sm leading-5 text-muted">{l.desc}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
