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
import { historyAsset, historyPath, whatIfPath, yearTitle } from "@/lib/analysis/history/assets";
import { buildYearContent, fmtDateKo, fmtMonthDayKo, fmtValue, fmtValueShort, josa, unitCaption } from "@/lib/analysis/history/content";
import { pointsOfYear } from "@/lib/analysis/history/stats";
import { getHistorySeries, getHistoryYearParams } from "@/lib/data/history";
import { fmtPct, toneClass, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { YearLinks } from "../../_components/YearLinks";

export async function generateStaticParams(): Promise<Array<{ asset: string; year: string }>> {
  return getHistoryYearParams();
}

async function load(asset: string, yearStr: string) {
  const def = historyAsset(asset);
  if (!def || !/^\d{4}$/.test(yearStr)) return null;
  const year = Number(yearStr);
  const s = await getHistorySeries(def.id);
  if (!s || !s.years.includes(year)) return null;
  const c = buildYearContent(def, s.display, year, s.years);
  return c ? { def, s, c, year } : null;
}

export async function generateMetadata({ params }: PageProps<"/history/[asset]/[year]">): Promise<Metadata> {
  const { asset, year } = await params;
  const d = await load(asset, year);
  if (!d) return pageMetadata({ title: "과거 시세", description: "요청한 연도의 시세를 찾을 수 없습니다.", path: "/history", noindex: true });
  const yt = yearTitle(d.def, d.year);
  return pageMetadata({
    title: d.c.title,
    description: d.c.description,
    path: historyPath(d.def.id, d.year),
    keywords: [yt, `${yt} 최고가`, `${yt} 평균`, `${d.year}년 ${d.def.name} 시세`, `${d.year}년 월별 ${d.def.priceName}`],
  });
}

export default async function HistoryYearPage({ params }: PageProps<"/history/[asset]/[year]">) {
  const { asset, year: yearStr } = await params;
  const d = await load(asset, yearStr);
  if (!d) notFound();
  const { def, s, c, year } = d;
  const yt = yearTitle(def, year);
  const st = c.stat;
  const isCurrent = st.last.t === c.latest.t;
  const chartCurrency = def.currency === "pt" ? "pt" : "KRW";

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs
        items={[
          { name: "과거 시세", href: "/history" },
          { name: def.priceName, href: historyPath(def.id) },
          { name: `${year}년`, href: historyPath(def.id, year) },
        ]}
      />
      <PriceHero title={c.h1} kicker={`${yt}${def.unitName ? ` · ${def.unitName} 기준` : ""}${c.partial ? " · 부분 연도" : ""}`} status={s.status}>
        <div className="mt-3">
          <StatGrid
            items={[
              { label: `${fmtMonthDayKo(st.first.t)} 첫 종가`, value: fmtValue(def, st.first.v) },
              {
                label: `${fmtMonthDayKo(st.last.t)} ${isCurrent ? "최근 종가" : "마지막 종가"}`,
                value: fmtValue(def, st.last.v),
                sub: <span className={toneClass(toneOf(st.changePct))}>첫 종가 대비 {fmtPct(st.changePct, 1)}</span>,
              },
              { label: "연중 최고가", value: fmtValue(def, st.high.v), sub: fmtDateKo(st.high.t) },
              { label: "연중 최저가", value: fmtValue(def, st.low.v), sub: fmtDateKo(st.low.t) },
            ]}
          />
        </div>
      </PriceHero>
      <SummaryLines lines={c.summary} asOf={s.status.fetchedAt} />
      <AdSlot slot="top" />

      <Section id="chart" title={`${yt} 일별 추이`}>
        <div className="card">
          <PriceChart
            points={pointsOfYear(s.display, year)}
            currency={chartCurrency}
            valueSuffix={def.suffix}
            ranges={["ALL"]}
            defaultRange="ALL"
            title={`${yt} 일별 종가`}
            refLines={[{ value: st.avg, label: "연평균" }]}
          />
          <DataStatusNote status={s.status} className="mt-3" />
        </div>
      </Section>

      <Section id="monthly" title={`${yt} 월별 평균·고가·저가`} subtitle={`단위 ${unitCaption(def)} · 전월 대비는 전월 마지막 종가 기준`}>
        <div className="card">
          <div className="table-scroll">
            <table className="data-table num">
              <thead>
                <tr>
                  <th>월</th>
                  <th className="text-right">평균</th>
                  <th className="text-right">고가</th>
                  <th className="text-right">저가</th>
                  <th className="text-right">월말 종가</th>
                  <th className="text-right">전월 대비</th>
                </tr>
              </thead>
              <tbody>
                {c.months.map((m) => {
                  const pct = m.periodChangePct ?? m.changePct;
                  return (
                    <tr key={m.key}>
                      <td className="font-semibold text-ink">{m.key}월</td>
                      <td className="text-right">{fmtValueShort(def, m.avg)}</td>
                      <td className="text-right">
                        {fmtValueShort(def, m.high.v)}
                        <span className="block text-[11px] text-muted">{fmtMonthDayKo(m.high.t)}</span>
                      </td>
                      <td className="text-right">
                        {fmtValueShort(def, m.low.v)}
                        <span className="block text-[11px] text-muted">{fmtMonthDayKo(m.low.t)}</span>
                      </td>
                      <td className="text-right">{fmtValueShort(def, m.last.v)}</td>
                      <td className={`text-right font-semibold ${toneClass(toneOf(pct))}`}>{fmtPct(pct, 1)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td className="font-semibold text-ink">{year}년</td>
                  <td className="text-right font-semibold">{fmtValueShort(def, st.avg)}</td>
                  <td className="text-right">{fmtValueShort(def, st.high.v)}</td>
                  <td className="text-right">{fmtValueShort(def, st.low.v)}</td>
                  <td className="text-right">{fmtValueShort(def, st.last.v)}</td>
                  <td className={`text-right font-semibold ${toneClass(toneOf(st.periodChangePct ?? st.changePct))}`}>{fmtPct(st.periodChangePct ?? st.changePct, 1)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </Section>

      <Section id="vs-now" title={`${year}년과 지금 비교`}>
        <div className="card space-y-3">
          <StatGrid
            cols={3}
            items={[
              { label: `${year}년 평균`, value: fmtValue(def, st.avg) },
              { label: `최근 종가 (${fmtDateKo(c.latest.t)})`, value: fmtValue(def, c.latest.v) },
              { label: `${year}년 평균 대비`, value: <span className={toneClass(toneOf(c.vsTodayPct))}>{fmtPct(c.vsTodayPct, 1)}</span> },
            ]}
          />
          <ul className="space-y-2 text-sm leading-6 text-sub">
            {c.facts.map((f) => (
              <li key={f}>· {f}</li>
            ))}
          </ul>
        </div>
      </Section>

      {s.whatIfYears.includes(year) ? (
        <Callout tone="info" title={`${year}년에 ${def.name} 100만원어치를 샀다면?`}>
          그해 첫 거래일부터 지금까지의 평가액·수익률·최대 낙폭을 계산했습니다.{" "}
          <Link className="link" href={whatIfPath(def.id, year)}>
            결과 보기
          </Link>
        </Callout>
      ) : null}

      <Section id="other-years" title={`다른 해 ${def.priceName}`}>
        <div className="card">
          <YearLinks years={s.years} href={(y) => historyPath(def.id, y)} current={year} />
        </div>
      </Section>

      <Callout tone="estimate">{def.note}</Callout>
      <AdSlot slot="middle" />
      <Faq items={c.faq} />
      <RelatedLinks
        current={historyPath(def.id, year)}
        extra={[
          { href: historyPath(def.id), label: `${def.priceName} 역대 최고가`, desc: `${def.priceName} 연도별 표와 장기 차트` },
          { href: def.marketHref, label: def.marketLabel, desc: `오늘 ${josa(def.priceName, "과/와")} 추세 진단` },
          { href: "/history", label: "과거 시세 조회", desc: "날짜를 골라 그날 종가 찾기" },
          { href: "/what-if", label: "그때 투자했더라면?", desc: "과거 투자 수익률 시뮬레이터" },
        ]}
      />
      <Disclaimer extra="과거 시세는 참고 자료이며 미래 가격을 뜻하지 않습니다." />
    </div>
  );
}
