import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { PriceChart } from "@/components/market/PriceChart";
import { PriceHero } from "@/components/market/PriceHero";
import { StatGrid } from "@/components/market/StatGrid";
import { AdSlot } from "@/components/monetization/AdSlot";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { HISTORY_LINKS, historyAsset, historyPath, whatIfPath } from "@/lib/analysis/history/assets";
import { buildAssetHistoryContent, josa, fmtDateKo, fmtMonthDayKo, fmtValue, fmtValueShort, unitCaption } from "@/lib/analysis/history/content";
import { thinWeekly } from "@/lib/analysis/history/stats";
import { getHistoryAssetIds, getHistorySeries } from "@/lib/data/history";
import { fmtPct, isNum, toneClass, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { YearLinks } from "../_components/YearLinks";

export async function generateStaticParams(): Promise<Array<{ asset: string }>> {
  return (await getHistoryAssetIds()).map((asset) => ({ asset }));
}

async function load(asset: string) {
  const def = historyAsset(asset);
  if (!def) return null;
  const s = await getHistorySeries(def.id);
  if (!s) return null;
  const c = buildAssetHistoryContent(def, s.display, s.years);
  return c ? { def, s, c } : null;
}

export async function generateMetadata({ params }: PageProps<"/history/[asset]">): Promise<Metadata> {
  const { asset } = await params;
  const d = await load(asset);
  if (!d) return pageMetadata({ title: "과거 시세", description: "요청한 과거 시세를 찾을 수 없습니다.", path: "/history", noindex: true });
  return pageMetadata({ title: d.c.title, description: d.c.description, path: historyPath(d.def.id), keywords: d.def.keywords });
}

export default async function HistoryAssetPage({ params }: PageProps<"/history/[asset]">) {
  const { asset } = await params;
  const d = await load(asset);
  if (!d) notFound();
  const { def, s, c } = d;
  const chartCurrency = def.currency === "pt" ? "pt" : "KRW";

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs
        items={[
          { name: "과거 시세", href: "/history" },
          { name: def.priceName, href: historyPath(def.id) },
        ]}
      />
      <PriceHero title={c.h1} kicker={`${def.priceName}${def.unitName ? ` · ${def.unitName} 기준` : ""} · 일별 종가`} status={s.status}>
        <div className="mt-3">
          <StatGrid
            items={[
              { label: "최근 종가", value: fmtValue(def, c.latest.v), sub: fmtDateKo(c.latest.t) },
              { label: "역대 최고가", value: fmtValue(def, c.high.v), sub: fmtDateKo(c.high.t) },
              { label: "역대 최저가", value: fmtValue(def, c.low.v), sub: fmtDateKo(c.low.t) },
              {
                label: "최고가 대비",
                value: <span className={toneClass(toneOf(c.fromHighPct))}>{fmtPct(c.fromHighPct, 1)}</span>,
                sub: isNum(c.cagrPct) ? `연평균 ${fmtPct(c.cagrPct, 1)}` : undefined,
              },
            ]}
          />
        </div>
      </PriceHero>
      <SummaryLines lines={c.summary} asOf={s.status.fetchedAt} />
      <AdSlot slot="top" />

      <Section id="chart" title={`${def.priceName} 장기 차트`} subtitle="주간 종가로 줄여 그린 차트입니다">
        <div className="card">
          <PriceChart points={thinWeekly(s.display)} currency={chartCurrency} valueSuffix={def.suffix} ranges={["1Y", "3Y", "5Y", "ALL"]} defaultRange="ALL" title={`${def.priceName} 추이`} />
          <DataStatusNote status={s.status} className="mt-3" />
        </div>
      </Section>

      <Section id="yearly" title={`연도별 ${def.priceName}`} subtitle={`평균·고가·저가·연간 등락률 (단위 ${unitCaption(def)})`}>
        <div className="card">
          <div className="table-scroll">
            <table className="data-table num">
              <thead>
                <tr>
                  <th>연도</th>
                  <th className="text-right">평균</th>
                  <th className="text-right">고가</th>
                  <th className="text-right">저가</th>
                  <th className="text-right">마지막 종가</th>
                  <th className="text-right">연간 등락률</th>
                </tr>
              </thead>
              <tbody>
                {[...c.years].reverse().map((y) => (
                  <tr key={y.key}>
                    <td>
                      <Link className="link font-semibold" href={historyPath(def.id, y.key)}>
                        {y.key}년
                      </Link>
                    </td>
                    <td className="text-right">{fmtValueShort(def, y.avg)}</td>
                    <td className="text-right">
                      {fmtValueShort(def, y.high.v)}
                      <span className="block text-[11px] text-muted">{fmtMonthDayKo(y.high.t)}</span>
                    </td>
                    <td className="text-right">
                      {fmtValueShort(def, y.low.v)}
                      <span className="block text-[11px] text-muted">{fmtMonthDayKo(y.low.t)}</span>
                    </td>
                    <td className="text-right">{fmtValueShort(def, y.last.v)}</td>
                    <td className={`text-right font-semibold ${toneClass(toneOf(y.periodChangePct ?? y.changePct))}`}>
                      {fmtPct(y.periodChangePct ?? y.changePct, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            연간 등락률은 전년 마지막 종가 대비입니다(첫 해는 그해 첫 종가 대비). 올해는 최근 종가까지의 값입니다.
          </p>
        </div>
      </Section>

      <Section id="facts" title="데이터로 본 특징">
        <ul className="card space-y-2 text-sm leading-6 text-sub">
          {c.facts.map((f) => (
            <li key={f}>· {f}</li>
          ))}
        </ul>
      </Section>

      {s.whatIfYears.length ? (
        <Section id="what-if" title={`${def.name}에 100만원 넣었다면?`} subtitle="연도를 고르면 그해 첫 거래일부터 지금까지의 결과를 봅니다">
          <div className="card">
            <YearLinks years={s.whatIfYears} href={(y) => whatIfPath(def.id, y)} label={(y) => `${y}년부터`} />
          </div>
        </Section>
      ) : null}

      <Callout tone="estimate">{def.note}</Callout>
      <AdSlot slot="middle" />
      <Faq items={c.faq} />
      <RelatedLinks
        current={historyPath(def.id)}
        extra={[{ href: def.marketHref, label: def.marketLabel, desc: `지금 ${josa(def.priceName, "과/와")} 추세 진단` }, ...HISTORY_LINKS.filter((l) => l.href !== historyPath(def.id))]}
      />
      <Disclaimer extra="과거 시세는 참고 자료이며 미래 가격을 뜻하지 않습니다." />
    </div>
  );
}
