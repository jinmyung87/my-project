import Link from "next/link";
import { METALS_LINKS, silverWeightLinks } from "@/lib/analysis/content/metals";
import { Section } from "@/components/ui/Section";

function Chips({ links, current }: { links: Array<{ href: string; label: string }>; current?: string }) {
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

/** "다른 귀금속" link strip (금·은·백금·팔라듐 + 귀금속 한눈에). Crawlable internal links. */
export function OtherMetalsLinks({ current, id = "other-metals", title = "다른 귀금속 시세" }: { current?: string; id?: string; title?: string }) {
  return (
    <Section id={id} title={title} subtitle="금·은·백금·팔라듐 — 국제시세를 원화 g·돈 단위로 환산">
      <div className="card">
        <Chips links={METALS_LINKS} current={current} />
      </div>
    </Section>
  );
}

/** 무게별 은 시세 link grid → every /silver/<weight> page. */
export function SilverWeightLinks({ current, id = "weights" }: { current?: string; id?: string }) {
  return (
    <Section id={id} title="무게별 은 시세" subtitle="은 1돈·10돈(1냥)·100g·실버바 1kg — 국제시세 환산과 살 때·팔 때 추정">
      <div className="card">
        <Chips links={silverWeightLinks()} current={current} />
      </div>
    </Section>
  );
}
