import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { CALCULATORS, CALCULATOR_HUB_PATH, calculatorBySlug, calculatorPath, type CalculatorLink } from "@/lib/analysis/calculators";
import { buildCalculatorContent, recoveryTable } from "@/lib/analysis/calculators/content";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { CalculatorCards } from "../_components/CalculatorCards";
import { CalculatorWidget } from "../_components/CalculatorWidget";

export function generateStaticParams() {
  return CALCULATORS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/calculators/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const def = calculatorBySlug(slug);
  if (!def) return pageMetadata({ title: "투자 계산기", description: "요청한 계산기를 찾을 수 없습니다.", path: CALCULATOR_HUB_PATH, noindex: true });
  return pageMetadata({ title: def.title, description: def.description, path: calculatorPath(def.slug), keywords: def.keywords });
}

const RECOVERY_RATE = 7;

export default async function CalculatorPage({ params }: PageProps<"/calculators/[slug]">) {
  const { slug } = await params;
  const def = calculatorBySlug(slug);
  if (!def) notFound();

  const path = calculatorPath(def.slug);
  const content = buildCalculatorContent(def.slug);
  const related: CalculatorLink[] = def.related
    .map((s) => calculatorBySlug(s))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map((c) => ({ href: calculatorPath(c.slug), label: c.name, desc: c.desc }));
  const others: CalculatorLink[] = CALCULATORS.filter((c) => c.slug !== def.slug && !def.related.includes(c.slug)).map((c) => ({
    href: calculatorPath(c.slug),
    label: c.name,
    desc: c.desc,
  }));

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs
        items={[
          { name: "투자 계산기", href: CALCULATOR_HUB_PATH },
          { name: def.name, href: path },
        ]}
      />
      <header>
        <p className="text-xs font-semibold text-brand-2">투자 계산기</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{def.h1}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-sub sm:text-[15px]">{def.description}</p>
      </header>

      <AdSlot slot="top" />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <section id="calculator" className="scroll-mt-20">
            <CalculatorWidget slug={def.slug} title={def.name} />
          </section>

          <Section id="about" title={`${def.name}, 이렇게 계산합니다`}>
            <div className="card space-y-3 text-[15px] leading-7 text-sub">
              {content.intro.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </Section>

          <Section id="formula" title="계산식">
            <div className="card">
              <dl className="divide-y divide-line">
                {content.formulas.map((f) => (
                  <div key={f.label} className="py-3 first:pt-0 last:pb-0">
                    <dt className="text-sm font-bold text-ink">{f.label}</dt>
                    <dd className="num mt-1 rounded-lg bg-bg px-3 py-2 text-sm text-sub">{f.expr}</dd>
                    {f.note && <dd className="mt-1 text-xs text-muted">{f.note}</dd>}
                  </div>
                ))}
              </dl>
            </div>
          </Section>

          {def.slug === "loss-recovery" && (
            <Section id="table" title="손실률별 원금 회복에 필요한 수익률" subtitle={`회복 기간은 연 ${RECOVERY_RATE}% 수익률이 매년 유지된다고 가정한 추정입니다`}>
              <div className="card">
                <div className="table-scroll">
                  <table className="data-table">
                    <caption className="sr-only">손실률별 필요한 수익률과 회복 기간</caption>
                    <thead>
                      <tr>
                        <th scope="col">손실률</th>
                        <th scope="col" className="text-right">
                          필요한 수익률
                        </th>
                        <th scope="col" className="text-right">
                          회복 기간 (연 {RECOVERY_RATE}% 가정)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recoveryTable(RECOVERY_RATE).map((r) => (
                        <tr key={r.loss}>
                          <td className="num text-down">−{r.loss}%</td>
                          <td className="num text-right font-semibold text-up">+{fmtNum(r.need, 2)}%</td>
                          <td className="num text-right text-sub">{r.years === null ? "-" : `약 ${fmtNum(r.years, 1)}년`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Section>
          )}

          <Section id="examples" title="계산 예시" subtitle="이해를 돕기 위한 가상의 숫자입니다" action={<Badge variant="neutral">예시</Badge>}>
            <div className="grid gap-3">
              {content.examples.map((ex) => (
                <article key={ex.title} className="card">
                  <h3 className="text-[15px] font-bold text-ink">{ex.title}</h3>
                  <ul className="num mt-2 space-y-0.5 text-sm text-muted">
                    {ex.given.map((g) => (
                      <li key={g}>· {g}</li>
                    ))}
                  </ul>
                  <ul className="num mt-2 space-y-1 text-sm text-sub">
                    {ex.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                  <p className="num mt-2 rounded-lg bg-bg px-3 py-2 text-sm font-semibold text-ink">{ex.result}</p>
                </article>
              ))}
            </div>
          </Section>

          <Callout tone="info" title="입력값은 저장되지 않습니다">
            계산은 브라우저 안에서만 이루어집니다. 입력한 숫자는 주소 뒤에만 붙으므로 &lsquo;계산 결과 공유&rsquo;로 같은 계산을 보낼 수 있습니다.
          </Callout>

          <AdSlot slot="middle" />
          <Faq items={content.faq} />

          <Section id="related-calculators" title="함께 쓰면 좋은 계산기">
            <CalculatorCards links={related} />
          </Section>
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="다른 투자 계산기">
            <ul className="card divide-y divide-line p-0 sm:p-0">
              {others.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="block px-4 py-3 hover:bg-bg">
                    <span className="block text-sm font-semibold text-ink">{l.label}</span>
                    <span className="block text-xs text-muted">{l.desc}</span>
                  </Link>
                </li>
              ))}
              <li>
                <Link href={CALCULATOR_HUB_PATH} className="block px-4 py-3 text-sm font-semibold text-brand-2 hover:bg-bg">
                  계산기 전체 보기 →
                </Link>
              </li>
            </ul>
          </Section>
          <SubscribeBox source={`calc-${def.slug}`} />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks current={path} title="함께 보면 좋은 시세" />
      <Disclaimer extra={content.disclaimer} />
    </div>
  );
}
