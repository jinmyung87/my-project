import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { PriceChart } from "@/components/market/PriceChart";
import { PriceHero } from "@/components/market/PriceHero";
import { StatGrid } from "@/components/market/StatGrid";
import { AdSlot } from "@/components/monetization/AdSlot";
import { ShareButton } from "@/components/retention/ShareButton";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { historyAsset, historyPath, whatIfPath, WHAT_IF_AMOUNT } from "@/lib/analysis/history/assets";
import { buildWhatIfContent, fmtDateKo, PAST_NOT_FUTURE, peerRows, simulateYear } from "@/lib/analysis/history/content";
import { kstDay, lookupDay, thinWeekly } from "@/lib/analysis/history/stats";
import type { Point } from "@/lib/types";
import { getAllHistorySeries, getWhatIfParams } from "@/lib/data/history";
import { fmtKrw, fmtKrwUnit, fmtNum, fmtPct, isNum, toneClass, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { YearLinks } from "../../../history/_components/YearLinks";

export async function generateStaticParams(): Promise<Array<{ asset: string; year: string }>> {
  return getWhatIfParams();
}

async function load(asset: string, yearStr: string) {
  const def = historyAsset(asset);
  if (!def || !/^\d{4}$/.test(yearStr)) return null;
  const year = Number(yearStr);
  const all = await getAllHistorySeries();
  const s = all.find((x) => x.id === def.id);
  if (!s || !s.whatIfYears.includes(year)) return null;
  const sim = simulateYear(s.krw, year);
  if (!sim) return null;
  const peers = peerRows(
    all.filter((x) => x.whatIfYears.includes(year)),
    year,
  );
  const a = lookupDay(s.display, kstDay(sim.start.t));
  const b = lookupDay(s.display, kstDay(sim.end.t));
  const display = a && b ? { start: a.point[1], end: b.point[1] } : undefined;
  const c = buildWhatIfContent(def, year, sim, peers, display);
  return { def, s, sim, peers, c, year };
}

export async function generateMetadata({ params }: PageProps<"/what-if/[asset]/[year]">): Promise<Metadata> {
  const { asset, year } = await params;
  const d = await load(asset, year);
  if (!d) return pageMetadata({ title: "그때 투자했더라면?", description: "요청한 시뮬레이션을 찾을 수 없습니다.", path: "/what-if", noindex: true });
  const path = whatIfPath(d.def.id, d.year);
  return pageMetadata({
    title: d.c.title,
    description: d.c.description,
    path,
    // the colocated opengraph-image.tsx renders the result card (an explicit images key would override it)
    ogImage: false,
    keywords: [`${d.year}년 ${d.def.name} 100만원`, `${d.year}년 ${d.def.name} 투자 수익률`, `${d.def.name} 그때 샀더라면`, `${d.def.name} 수익률 계산`],
  });
}

export default async function WhatIfYearPage({ params }: PageProps<"/what-if/[asset]/[year]">) {
  const { asset, year: yearStr } = await params;
  const d = await load(asset, yearStr);
  if (!d) notFound();
  const { def, s, sim, peers, c, year } = d;
  const path = whatIfPath(def.id, year);
  const units = sim.amount / sim.start.v;
  const valuePath: Point[] = thinWeekly(s.krw.filter((p) => p[0] >= sim.start.t)).map(([t, v]) => [t, Math.round(v * units)] as Point);
  const ranked = [...peers].sort((a, b) => b.sim.finalValue - a.sim.finalValue);
  const vsTitle = `${year}년 ${ranked
    .slice(0, 3)
    .map((r) => r.name)
    .concat(ranked.slice(0, 3).some((r) => r.id === def.id) ? [] : [def.name])
    .join(" vs ")}`;

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs
        items={[
          { name: "그때 투자했더라면?", href: "/what-if" },
          { name: `${year}년 ${def.name}`, href: path },
        ]}
      />
      <PriceHero title={c.h1} kicker={`${fmtDateKo(sim.start.t)} 100만원 → ${fmtDateKo(sim.end.t)} 평가`} status={s.status}>
        <div className="mt-3 space-y-3">
          <StatGrid
            items={[
              { label: "지금 평가액", value: <span className="text-lg">{fmtKrw(Math.round(sim.finalValue))}</span>, sub: `투자금 ${fmtKrwUnit(WHAT_IF_AMOUNT)}` },
              { label: "수익률", value: <span className={toneClass(toneOf(sim.returnPct))}>{fmtPct(sim.returnPct, 1)}</span>, sub: `${fmtNum(sim.years, 1)}년 보유` },
              { label: "연평균(CAGR)", value: <span className={toneClass(toneOf(sim.cagrPct))}>{isNum(sim.cagrPct) ? fmtPct(sim.cagrPct, 1) : "1년 미만"}</span> },
              { label: "최대 낙폭", value: <span className="text-down">{fmtPct(sim.mdd.pct, 1)}</span>, sub: sim.mdd.pct < 0 ? `${fmtDateKo(sim.mdd.trough.t)} 저점` : undefined },
            ]}
          />
          <ShareButton title={c.h1} text={`${c.h1} → ${c.ogLine}`} path={path} label="결과 공유하기" className="btn-primary" />
        </div>
      </PriceHero>
      <SummaryLines lines={c.summary} asOf={s.status.fetchedAt} />
      <AdSlot slot="top" />

      <Section id="path" title={`${year}년부터 100만원 평가액 추이`} subtitle="주간 종가 기준 · 원화 환산">
        <div className="card">
          <PriceChart points={valuePath} currency="KRW" ranges={["1Y", "3Y", "5Y", "ALL"]} defaultRange="ALL" title="평가액" refLines={[{ value: WHAT_IF_AMOUNT, label: "원금" }]} />
          <DataStatusNote status={s.status} className="mt-3" />
        </div>
      </Section>

      <Section id="compare" title={`${vsTitle} — 같은 해 100만원 비교`} subtitle={`${year}년 첫 거래일에 각각 100만원을 넣었을 때`}>
        <div className="card">
          <div className="table-scroll">
            <table className="data-table num">
              <thead>
                <tr>
                  <th>순위</th>
                  <th>자산</th>
                  <th className="text-right">지금 평가액</th>
                  <th className="text-right">수익률</th>
                  <th className="text-right">연평균</th>
                  <th className="text-right">최대 낙폭</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((r, i) => (
                  <tr key={r.id} className={r.id === def.id ? "bg-accent-soft" : undefined}>
                    <td className="text-muted">{i + 1}</td>
                    <td className="font-semibold">
                      {r.id === def.id ? (
                        <span className="text-ink">{r.name}</span>
                      ) : (
                        <Link className="link" href={whatIfPath(r.id, year)}>
                          {r.name}
                        </Link>
                      )}
                    </td>
                    <td className="text-right font-bold text-ink">{fmtKrw(Math.round(r.sim.finalValue))}</td>
                    <td className={`text-right font-semibold ${toneClass(toneOf(r.sim.returnPct))}`}>{fmtPct(r.sim.returnPct, 1)}</td>
                    <td className={`text-right ${toneClass(toneOf(r.sim.cagrPct))}`}>{isNum(r.sim.cagrPct) ? fmtPct(r.sim.cagrPct, 1) : "-"}</td>
                    <td className="text-right text-down">{fmtPct(r.sim.mdd.pct, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            달러 자산은 같은 날 원/달러 환율로 원화 환산했고, 주가지수는 배당을 뺀 가격 지수입니다. 수익률이 높았던 자산일수록 중간 낙폭도 컸는지 함께 보세요.
          </p>
        </div>
      </Section>

      <Section id="detail" title="자세히 보기">
        <ul className="card space-y-2 text-sm leading-6 text-sub">
          {c.facts.map((f) => (
            <li key={f}>· {f}</li>
          ))}
        </ul>
      </Section>

      <Section id="other-years" title={`다른 해에 ${def.name} 100만원을 넣었다면`}>
        <div className="card space-y-3">
          <YearLinks years={s.whatIfYears} href={(y) => whatIfPath(def.id, y)} current={year} label={(y) => `${y}년`} />
          <p className="text-sm">
            {s.years.includes(year) ? (
              <Link className="link" href={historyPath(def.id, year)}>
                {year}년 {def.priceName} 월별 보기
              </Link>
            ) : null}
            {s.years.includes(year) ? " · " : null}
            <Link className="link" href="/what-if">
              시작 월·금액을 바꿔 직접 계산하기
            </Link>
          </p>
        </div>
      </Section>

      <Callout tone="warn" title="꼭 확인하세요">
        {PAST_NOT_FUTURE} 이 결과는 {fmtDateKo(sim.start.t)} 종가에 한 번에 사서 계속 보유했다는 가정의 계산이며 수수료·세금·환전 비용은 빼지 않았습니다. {def.note}
      </Callout>
      <AdSlot slot="middle" />
      <Faq items={c.faq} />
      <RelatedLinks
        current={path}
        extra={[
          { href: "/what-if", label: "투자 수익률 시뮬레이터", desc: "자산·시작 월·금액을 골라 비교" },
          { href: historyPath(def.id), label: `${def.priceName} 과거 시세`, desc: "역대 최고가와 연도별 추이" },
          { href: def.marketHref, label: def.marketLabel, desc: "지금 시세와 추세 진단" },
        ]}
      />
      <Disclaimer extra={`${PAST_NOT_FUTURE} 시뮬레이션 결과는 투자 권유가 아닙니다.`} />
    </div>
  );
}
