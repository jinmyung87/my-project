import type { Metadata } from "next";
import Link from "next/link";
import { PriceHero } from "@/components/market/PriceHero";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { HISTORY_LINKS, historyAsset, historyPath } from "@/lib/analysis/history/assets";
import { fmtDateKo, fmtValue, josa } from "@/lib/analysis/history/content";
import { dayKeyOf, highLow, kstDay, lookupDay, parseDayKey } from "@/lib/analysis/history/stats";
import type { FaqItem } from "@/lib/analysis/contracts";
import { getAllHistorySeries, type HistorySeries } from "@/lib/data/history";
import { fmtPct, toneClass, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { HistoryLookup, type LookupOption } from "./_components/HistoryLookup";
import { YearLinks } from "./_components/YearLinks";

const TITLE = "과거 시세 조회 — 날짜별 금값·환율·비트코인·코스피";

export const metadata: Metadata = pageMetadata({
  title: "과거 시세 조회 · 날짜별 금값·환율·비트코인·코스피 종가",
  description:
    "특정 날짜의 금시세·달러 환율·엔화 환율·비트코인·코스피·S&P 500 종가를 찾아보고 지금과 비교합니다. 자산별 역대 최고가·최저가와 연도별 평균·고가·저가 표도 제공합니다.",
  path: "/history",
  keywords: ["과거 시세", "과거 금시세", "과거 환율 조회", "날짜별 환율", "비트코인 과거 가격", "코스피 과거 지수", "역대 최고가"],
});

interface Row {
  s: HistorySeries;
  name: string;
  latest: [number, number];
  high: { t: number; v: number };
  tenAgo?: { t: number; v: number; pct: number };
}

function rowsOf(all: HistorySeries[]): Row[] {
  return all.flatMap((s) => {
    const def = historyAsset(s.id);
    const hl = highLow(s.display);
    const latest = s.display.at(-1);
    if (!def || !hl || !latest) return [];
    const back = lookupDay(s.display, kstDay(latest[0]) - 3652);
    const tenAgo = back && back.point[0] < latest[0] ? { t: back.point[0], v: back.point[1], pct: (latest[1] / back.point[1] - 1) * 100 } : undefined;
    return [{ s, name: def.priceName, latest, high: hl.high, tenAgo }];
  });
}

export default async function HistoryHubPage() {
  const all = await getAllHistorySeries();
  const rows = rowsOf(all);
  const status = all[0]?.status;

  const options: LookupOption[] = all.map((s) => ({
    id: s.id,
    label: historyAsset(s.id)!.priceName,
    min: dayKeyOf(kstDay(s.display[0][0])),
    max: dayKeyOf(kstDay(s.display[s.display.length - 1][0])),
    years: s.years,
  }));
  const gold = options.find((o) => o.id === "gold") ?? options[0];
  const defaultDate = gold ? dayKeyOf(Math.max(parseDayKey(gold.min) ?? 0, (parseDayKey(gold.max) ?? 0) - 1826)) : "";

  const byId = (id: string) => rows.find((r) => r.s.id === id);
  const g = byId("gold");
  const b = byId("bitcoin");
  const u = byId("usd");
  const summary: [string, string, string] = [
    g?.tenAgo
      ? `금 1돈 환산가는 ${fmtDateKo(g.tenAgo.t)} ${fmtValue(historyAsset("gold")!, g.tenAgo.v)}에서 지금 ${josa(fmtValue(historyAsset("gold")!, g.latest[1]), "으로/로")} ${fmtPct(g.tenAgo.pct, 1)} 달라졌습니다.`
      : "날짜를 고르면 그날의 종가와 지금 시세를 바로 비교합니다.",
    b
      ? `비트코인 원화 환산가의 데이터 기간 최고가는 ${fmtDateKo(b.high.t)} ${fmtValue(historyAsset("bitcoin")!, b.high.v)}입니다.`
      : "자산별 역대 최고가와 최저가를 날짜와 함께 정리했습니다.",
    u
      ? `원/달러 환율의 데이터 기간 최고치는 ${fmtDateKo(u.high.t)} ${fmtValue(historyAsset("usd")!, u.high.v)}이고, 최근 종가는 ${fmtValue(historyAsset("usd")!, u.latest[1])}입니다.`
      : "연도별 페이지에서 월별 평균·고가·저가를 볼 수 있습니다.",
  ];

  const byStart = [...rows].sort((a, b) => a.s.display[0][0] - b.s.display[0][0]);
  const earliest = byStart[0];
  const latestStart = byStart[byStart.length - 1];
  const faq: FaqItem[] = [
    {
      q: "과거 특정 날짜의 시세는 어떻게 조회하나요?",
      a: "위 조회 도구에서 자산과 날짜를 고르면 그날의 종가를 보여 줍니다. 주말·공휴일처럼 거래가 없던 날은 직전 거래일 종가를 씁니다.",
    },
    {
      q: "얼마나 오래전 시세까지 볼 수 있나요?",
      a: rows.length
        ? `대부분의 자산은 ${fmtDateKo(earliest!.s.display[0][0])}부터 조회할 수 있습니다.${latestStart && latestStart !== earliest ? ` 가장 늦게 시작하는 ${josa(latestStart.name, "은/는")} ${fmtDateKo(latestStart.s.display[0][0])}부터 데이터가 있습니다.` : ""}`
        : "약 10년 전부터 조회할 수 있습니다.",
    },
    {
      q: "금시세와 비트코인 가격은 어떤 기준인가요?",
      a: "금·은 1돈 가격은 국제 선물 종가(달러/온스)에 같은 날 원/달러 환율을 곱해 3.75g으로 환산한 추정치이고, 비트코인·이더리움 원화 가격은 달러 가격에 같은 날 환율을 곱한 값입니다. 국내 매장·거래소 가격과는 차이가 있습니다.",
    },
    {
      q: "과거에 투자했다면 지금 얼마인지도 계산할 수 있나요?",
      a: "그때 투자했더라면? 시뮬레이터에서 자산·시작 연월·금액을 고르면 지금 평가액, 수익률, 연평균 수익률, 최대 낙폭을 계산합니다. 과거 수익률은 미래 수익을 보장하지 않습니다.",
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "과거 시세", href: "/history" }]} />
      <PriceHero title={TITLE} kicker="날짜별 종가 · 역대 최고가 · 연도별 추이" status={status} />
      <SummaryLines lines={summary} asOf={status?.fetchedAt} />
      <AdSlot slot="top" />

      <Section id="lookup" title="날짜로 과거 시세 찾기" subtitle="자산과 날짜를 고르면 그날 종가와 지금 대비 변동률을 보여 줍니다">
        {options.length && gold ? (
          <HistoryLookup options={options} defaultId={gold.id} defaultDate={defaultDate} />
        ) : (
          <div className="card text-sm text-sub">데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</div>
        )}
      </Section>

      <Section id="assets" title="자산별 역대 최고가와 10년 변화" subtitle="일별 종가 기준 · 자산 이름을 누르면 연도별 표로 이동합니다">
        <div className="card">
          <div className="table-scroll">
            <table className="data-table num">
              <thead>
                <tr>
                  <th>자산</th>
                  <th className="text-right">최근 종가</th>
                  <th className="text-right">역대 최고가</th>
                  <th>최고가 날짜</th>
                  <th className="text-right">약 10년 전 대비</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const def = historyAsset(r.s.id)!;
                  return (
                    <tr key={r.s.id}>
                      <td>
                        <Link className="link font-semibold" href={historyPath(r.s.id)}>
                          {r.name}
                        </Link>
                      </td>
                      <td className="text-right font-semibold text-ink">{fmtValue(def, r.latest[1])}</td>
                      <td className="text-right">{fmtValue(def, r.high.v)}</td>
                      <td className="text-xs text-muted">{fmtDateKo(r.high.t)}</td>
                      <td className={`text-right font-semibold ${toneClass(toneOf(r.tenAgo?.pct))}`}>{r.tenAgo ? fmtPct(r.tenAgo.pct, 1) : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <DataStatusNote status={status} className="mt-3" />
        </div>
      </Section>

      <Section id="years" title="연도별 시세 바로가기">
        <div className="grid gap-3 sm:grid-cols-2">
          {all.map((s) => {
            const def = historyAsset(s.id)!;
            return (
              <div key={s.id} className="card">
                <h3 className="mb-2 text-sm font-bold text-ink">{def.priceName}</h3>
                <YearLinks years={s.years} href={(y) => historyPath(s.id, y)} />
              </div>
            );
          })}
        </div>
      </Section>

      <Callout tone="info" title="그때 투자했더라면?">
        과거 어느 달에 금·비트코인·코스피 등에 돈을 넣었다면 지금 얼마인지 계산해 보세요.{" "}
        <Link className="link" href="/what-if">
          투자 수익률 시뮬레이터 열기
        </Link>
      </Callout>

      <AdSlot slot="middle" />
      <Faq items={faq} />
      <SubscribeBox source="history" />
      <RelatedLinks current="/history" extra={HISTORY_LINKS.filter((l) => l.href !== "/history")} />
      <Disclaimer extra="과거 시세는 국제 시장 종가와 환율로 계산한 참고 자료이며, 금·은·코인 원화 가격은 추정치입니다." />
    </div>
  );
}
