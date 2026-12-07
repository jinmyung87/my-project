import Link from "next/link";
import { goldWeightLinks } from "@/lib/analysis/content/convert";
import { Section } from "@/components/ui/Section";

/** "무게별 금 시세" link grid → every /gold/<weight> page (crawlable internal links). */
export function GoldWeightLinks({ current, id = "weights", title = "무게별 금 시세" }: { current?: string; id?: string; title?: string }) {
  return (
    <Section id={id} title={title} subtitle="반 돈·1돈·3돈·10돈(1냥)·골드바·18K/14K — 오늘 국제시세 환산과 살 때·팔 때 추정">
      <div className="card">
        <ul className="flex flex-wrap gap-1.5">
          {goldWeightLinks().map((l) => (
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
      </div>
    </Section>
  );
}
