import Link from "next/link";
import type { CurrencyDef } from "@/lib/types";
import { currencyConvertLinks, popularConvertLinks, type ConvertLink } from "@/lib/analysis/content/convert";
import { currencyProfile } from "@/lib/analysis/content/fx";
import { Section } from "@/components/ui/Section";

function Chips({ links, current }: { links: ConvertLink[]; current?: string }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {links.map((l) => (
        <li key={l.href}>
          {l.href === current ? (
            <span aria-current="page" className="chip border-brand-2/40 text-ink">
              {l.label}
            </span>
          ) : (
            <Link href={l.href} className="chip hover:border-brand-2/40 hover:text-ink">
              {l.label}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * "자주 찾는 환산" link grid (crawlable internal links to the /exchange/<slug>/<amount> pages).
 * With `def`: every amount page of that currency (both directions). Without: curated popular pages.
 */
export function ConvertLinks({ def, current, id = "convert", title }: { def?: CurrencyDef; current?: string; id?: string; title?: string }) {
  if (!def) {
    return (
      <Section id={id} title={title ?? "자주 찾는 환산"} subtitle="금액별 원화 환산 페이지 — 오늘 환율로 계산한 매매기준율·현찰 추정 금액">
        <div className="card">
          <Chips links={popularConvertLinks()} current={current} />
        </div>
      </Section>
    );
  }
  const p = currencyProfile(def);
  const { fx, krw } = currencyConvertLinks(def);
  if (!fx.length && !krw.length) return null;
  return (
    <Section id={id} title={title ?? `자주 찾는 ${p.short} 환산`} subtitle={`금액을 누르면 오늘 환율로 계산한 ${p.short}·원화 환산 페이지로 이동합니다`}>
      <div className="card space-y-4">
        {fx.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">{p.short} → 원화</h3>
            <Chips links={fx} current={current} />
          </div>
        )}
        {krw.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">원화 → {p.short}</h3>
            <Chips links={krw} current={current} />
          </div>
        )}
      </div>
    </Section>
  );
}
