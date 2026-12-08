import type { Metadata } from "next";
import Link from "next/link";
import { PriceHero } from "@/components/market/PriceHero";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import type { FaqItem } from "@/lib/analysis/contracts";
import { HISTORY_LINKS, historyAsset, whatIfPath } from "@/lib/analysis/history/assets";
import { fmtDateKo, PAST_NOT_FUTURE, simulateYear } from "@/lib/analysis/history/content";
import { kstYmd, type Simulation } from "@/lib/analysis/history/stats";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { getAllHistorySeries } from "@/lib/data/history";
import { fmtKoUnit, fmtKrwUnit, fmtPct, toneClass, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { WhatIfSimulator, type WhatIfOption } from "./_components/WhatIfSimulator";

const TITLE = "그때 투자했더라면? 투자 수익률 시뮬레이터";

export const metadata: Metadata = pageMetadata({
  title: "그때 투자했더라면? 금·비트코인·코스피 투자 수익률 계산기",
  description:
    "과거 어느 달에 금·비트코인·달러·코스피·S&P 500·나스닥에 돈을 넣었다면 지금 얼마일까요? 평가액, 수익률, 연평균 수익률(CAGR), 최대 낙폭을 원화 기준으로 계산하고 자산끼리 비교합니다.",
  path: "/what-if",
  keywords: ["투자 수익률 계산기", "그때 샀더라면", "비트코인 100만원 지금", "금 투자 수익률", "코스피 수익률 계산", "CAGR 계산"],
});

export default async function WhatIfHubPage() {
  const all = await getAllHistorySeries();
  const status = all[0]?.status;
  const options: WhatIfOption[] = all.map((s) => {
    const { y, m } = kstYmd(s.krw[0][0]);
    return { id: s.id, label: historyAsset(s.id)!.name, min: `${y}-${String(m).padStart(2, "0")}`, years: s.whatIfYears };
  });
  const lastT = Math.max(...all.map((s) => s.krw.at(-1)?.[0] ?? 0));
  const latest = lastT > 0 ? kstYmd(lastT) : null;
  const latestYm = latest ? `${latest.y}-${String(latest.m).padStart(2, "0")}` : "";
  const defaultIds = ["bitcoin", "gold", "kospi"].filter((id) => options.some((o) => o.id === id));
  const defaultStart = latest ? `${latest.y - 5}-01` : "";

  const years = Array.from(new Set(all.flatMap((s) => s.whatIfYears))).sort((a, b) => a - b);
  const matrix = all.map((s) => ({
    id: s.id,
    name: historyAsset(s.id)!.name,
    cells: new Map(years.map((y) => [y, s.whatIfYears.includes(y) ? simulateYear(s.krw, y) : null] as const)),
  }));

  const firstYear = years[0];
  const fromFirst = firstYear
    ? matrix
        .map((r) => ({ name: r.name, sim: r.cells.get(firstYear) }))
        .filter((r): r is { name: string; sim: Simulation } => Boolean(r.sim))
        .sort((a, b) => b.sim.finalValue - a.sim.finalValue)
    : [];
  const lossCells = matrix.flatMap((r) => [...r.cells.entries()].filter(([, sim]) => sim && sim.finalValue < sim.amount).map(([y]) => `${r.name} ${y}년`));

  const summary: [string, string, string] = fromFirst.length
    ? [
        `${firstYear}년 첫 거래일에 100만원씩 넣었다면 ${fmtDateKo(fromFirst[0].sim.end.t)} 기준 1위는 ${fromFirst[0].name}(${fmtKrwUnit(fromFirst[0].sim.finalValue)}), 마지막은 ${fromFirst[fromFirst.length - 1].name}(${fmtKrwUnit(fromFirst[fromFirst.length - 1].sim.finalValue)})입니다.`,
        lossCells.length
          ? `시작 연도에 따라 결과가 크게 달라, 아래 표의 ${lossCells.length}개 조합은 아직 원금보다 적습니다.`
          : "아래 표의 모든 조합이 최근 종가 기준 원금보다 많지만, 중간에 큰 하락을 거친 경우가 많습니다.",
        `원화 기준 계산이며 달러 자산은 그날그날의 환율을 반영했습니다. ${PAST_NOT_FUTURE}`,
      ]
    : ["자산과 시작 연월, 금액을 고르면 지금 평가액을 계산합니다.", "달러 자산은 그날그날의 원/달러 환율로 원화 평가액을 계산합니다.", PAST_NOT_FUTURE];

  const faq: FaqItem[] = [
    {
      q: "수익률은 어떻게 계산하나요?",
      a: "시작 월의 첫 거래일 종가에 정한 금액만큼 한 번에 사서 최근 종가까지 들고 있었다고 가정합니다. 평가액 = 투자금 × (최근 종가 ÷ 매수일 종가)이고, 수수료·세금·환전 비용은 빼지 않았습니다.",
    },
    {
      q: "연평균 수익률(CAGR)은 무엇인가요?",
      a: "기간 전체 수익을 매년 같은 비율로 불어났다고 보고 환산한 값입니다. (평가액 ÷ 투자금)^(1 ÷ 보유 연수) − 1로 계산하며, 보유 기간이 1년 미만이면 표시하지 않습니다.",
    },
    {
      q: "최대 낙폭(MDD)은 왜 보여 주나요?",
      a: "보유하는 동안 직전 최고 평가액에서 가장 많이 떨어졌던 비율입니다. 최종 수익률이 같아도 중간에 얼마나 큰 손실 구간을 견뎌야 했는지가 자산마다 크게 다르기 때문입니다.",
    },
    {
      q: "달러 자산과 주가지수는 어떻게 원화로 바꾸나요?",
      a: "금·은·비트코인·이더리움·S&P 500·나스닥은 매일의 원/달러 환율 종가를 곱해 원화 가치로 계산합니다. 주가지수는 배당을 뺀 가격 지수라 배당을 재투자한 실제 수익률보다 낮게 나옵니다.",
    },
    { q: "이 결과로 앞으로의 수익을 예상할 수 있나요?", a: `아닙니다. ${PAST_NOT_FUTURE} 이 계산은 과거 데이터를 보여 주는 참고 정보이며 투자 권유가 아닙니다.` },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "그때 투자했더라면?", href: "/what-if" }]} />
      <PriceHero title={TITLE} kicker="원화 기준 · 평가액 · 수익률 · 연평균(CAGR) · 최대 낙폭" status={status} />
      <SummaryLines lines={summary} asOf={status?.fetchedAt} />
      <AdSlot slot="top" />

      <Section id="simulator" title="수익률 시뮬레이터" subtitle="자산을 여러 개 골라 같은 시점·같은 금액으로 비교합니다">
        {options.length && latestYm ? (
          <WhatIfSimulator options={options} latest={latestYm} defaultIds={defaultIds.length ? defaultIds : [options[0].id]} defaultStart={defaultStart} />
        ) : (
          <div className="card text-sm text-sub">데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</div>
        )}
      </Section>

      {years.length ? (
        <Section id="matrix" title="연도별 100만원, 지금 얼마?" subtitle="그해 첫 거래일에 100만원을 넣고 최근 종가까지 보유했을 때의 평가액 · 칸을 누르면 상세 결과">
          <div className="card">
            <div className="table-scroll">
              <table className="data-table num min-w-[760px]">
                <thead>
                  <tr>
                    <th>자산</th>
                    {[...years].reverse().map((y) => (
                      <th key={y} className="text-right">
                        {y}년
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrix.map((r) => (
                    <tr key={r.id}>
                      <td className="font-semibold text-ink">{r.name}</td>
                      {[...years].reverse().map((y) => {
                        const sim = r.cells.get(y);
                        return (
                          <td key={y} className="text-right">
                            {sim ? (
                              <Link href={whatIfPath(r.id, y)} className={`hover:underline ${toneClass(toneOf(sim.returnPct))}`} title={`${y}년 ${r.name} 100만원 → ${fmtKrwUnit(sim.finalValue)}`}>
                                {fmtKoUnit(sim.finalValue)}
                                <span className="block text-[11px]">{fmtPct(sim.returnPct, 0)}</span>
                              </Link>
                            ) : (
                              <span className="text-muted">-</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DataStatusNote status={status} className="mt-3" extra="단위: 원(만·억)" />
          </div>
        </Section>
      ) : null}

      <Callout tone="warn" title="계산 기준">
        시작 월 첫 거래일 종가에 한 번에 사서 최근 종가까지 보유한다고 가정했습니다. 달러 자산은 같은 날 원/달러 환율로 원화 환산했고, 주가지수는 배당을 뺀 가격 지수입니다. 수수료·세금은
        반영하지 않았습니다. {PAST_NOT_FUTURE}
      </Callout>

      <AdSlot slot="middle" />
      <Faq items={faq} />
      <SubscribeBox source="what-if" />
      <RelatedLinks current="/what-if" extra={HISTORY_LINKS.filter((l) => l.href !== "/what-if")} />
      <Disclaimer extra={`${PAST_NOT_FUTURE} 시뮬레이션 결과는 투자 권유가 아닙니다.`} />
    </div>
  );
}
