import type { Metadata } from "next";
import Link from "next/link";
import { ChartAnalysisShow } from "@/components/analysis/ChartAnalysisShow";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { WatchlistBar } from "@/components/retention/WatchlistBar";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { Toc } from "@/components/ui/Toc";
import { ANALYSIS_NOTES } from "@/components/analysis/notes";
import type { ChartAnalysis } from "@/lib/analysis/chart/contracts";
import { monthDay } from "@/lib/analysis/chart/engine";
import { BIAS_SIDE_LABEL, groupByBias, HUB_FAQ, READING_GUIDE, scoreText } from "@/lib/analysis/chart/page-content";
import { CHART_ASSETS, getAllChartAnalyses, getPreviousChartAnalysis } from "@/lib/data/chart-analysis";
import { fmtKstDateTime } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { AnalysisCard, BiasChip } from "./_components/BiasPill";

const H1 = "오늘의 차트 분석 — 지지선·저항선·ICT 구조";

function latestAsOf(list: ChartAnalysis[]): number {
  const ts = list.filter((a) => !a.insufficient && a.asOf > 0).map((a) => a.asOf);
  return ts.length ? Math.max(...ts) : 0;
}

function counts(list: ChartAnalysis[]) {
  const ok = list.filter((a) => !a.insufficient);
  return {
    up: ok.filter((a) => a.bias.side === "up").length,
    neutral: ok.filter((a) => a.bias.side === "neutral").length,
    down: ok.filter((a) => a.bias.side === "down").length,
    total: ok.length,
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const list = await getAllChartAnalyses();
  const asOf = latestAsOf(list);
  const c = counts(list);
  const btc = list.find((a) => a.meta.id === "bitcoin" && !a.insufficient);
  const description = c.total
    ? `${asOf ? `${monthDay(asOf)} 일봉 종가 기준 ` : ""}비트코인·금·환율·코스피·나스닥과 솔라나·도지코인 등 코인 TOP 20까지 ${c.total}개 자산의 지지선·저항선과 ICT 구조(BOS·CHoCH·유동성·프리미엄/디스카운트)를 자동으로 그렸습니다. 상승 우위 ${c.up}개, 중립 ${c.neutral}개, 하락 우위 ${c.down}개${btc ? `, 비트코인 ${btc.bias.label}(${scoreText(btc.bias.score)})` : ""}.`
    : "비트코인·금·환율·코스피 등 주요 자산의 지지선·저항선과 ICT 시장 구조를 일봉 종가로 자동 분석하는 차트 구조 진단.";
  return pageMetadata({
    title: "오늘의 차트 분석 — 비트코인·코인 TOP 20·금·환율·코스피 지지선·저항선과 ICT 구조 진단",
    description,
    path: "/analysis",
    keywords: [
      "차트 분석",
      "지지선 저항선",
      "ICT 이론",
      "BOS CHoCH",
      "비트코인 차트 분석",
      "코인 차트 분석",
      "알트코인 지지선",
      ...list.filter((a) => a.meta.group === "coin" && !a.insufficient).slice(0, 8).map((a) => `${a.meta.name} 차트 분석`),
      "코스피 차트 분석",
      "환율 차트 분석",
      "금 차트 분석",
      "기술적 분석",
    ],
  });
}

export default async function AnalysisHubPage() {
  const list = await getAllChartAnalyses();
  const prevs = await Promise.all(list.map((a) => getPreviousChartAnalysis(a.meta.id)));
  const prevLabel = new Map(prevs.filter((p): p is ChartAnalysis => Boolean(p && !p.insufficient)).map((p) => [p.meta.id, p.bias.label]));
  const featured = list.find((a) => a.meta.id === "bitcoin") ?? list[0];
  const asOf = latestAsOf(list);
  const c = counts(list);
  const ready = list.filter((a) => !a.insufficient);
  const coreList = CHART_ASSETS.map((m) => list.find((a) => a.meta.id === m.id)).filter((a): a is ChartAnalysis => Boolean(a));
  const coinList = ready.filter((a) => a.meta.group === "coin");
  const byBias = groupByBias(list);
  const changedCount = list.filter((a) => !a.insufficient && prevLabel.has(a.meta.id) && prevLabel.get(a.meta.id) !== a.bias.label).length;

  const quotes: Record<string, { price: string }> = {};
  for (const a of list) if (!a.insufficient) quotes[`analysis:${a.meta.id}`] = { price: `${a.bias.label} ${scoreText(a.bias.score)}` };

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "차트 분석", href: "/analysis" }]} />

      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{H1}</h1>
        {c.total > 0 ? (
          <p className="mt-1.5 max-w-3xl text-[15px] leading-6 text-sub">
            {asOf ? `${monthDay(asOf)} 일봉 종가 기준 ` : ""}
            {c.total}개 자산의 차트를 자동으로 그려 보면 상승 우위 {c.up}개, 중립 {c.neutral}개, 하락 우위 {c.down}개입니다.
            {changedCount > 0 ? ` 직전 일봉보다 우위가 바뀐 자산은 ${changedCount}개입니다.` : ""} 지지선·저항선, 시장 구조(BOS·CHoCH), 유동성, 프리미엄/디스카운트를 한
            화면에서 확인하세요.
          </p>
        ) : (
          <p className="mt-1.5 max-w-3xl text-[15px] leading-6 text-sub">주요 자산의 지지선·저항선과 ICT 시장 구조를 일봉 종가로 자동 분석합니다.</p>
        )}
        <p className="mt-2 text-xs text-muted">
          {ANALYSIS_NOTES[0]} · {asOf ? `최근 일봉 ${fmtKstDateTime(asOf)} (KST)` : "기준 시각 확인 불가"} · 다음 갱신: 매일 새 일봉이 확정되면
        </p>
      </header>

      <Toc
        items={[
          { id: "featured", label: "비트코인 분석 과정" },
          { id: "by-bias", label: "우위별 보기" },
          { id: "assets", label: "주요 자산" },
          { id: "coins", label: "코인 TOP 20" },
          { id: "guide", label: "읽는 법" },
          { id: "faq", label: "자주 묻는 질문" },
        ]}
      />

      {featured ? (
        <Section id="featured" title={`${featured.meta.name} 차트 분석 — 커서 10개가 그리는 구조`} subtitle="스윙, 지지·저항, BOS·CHoCH, 유동성, 균형가, OTE를 차례로 그린 뒤 결론을 보여 줍니다">
          <ChartAnalysisShow
            analysis={featured}
            footer={
              <Link href={`/analysis/${featured.meta.id}`} className="link inline-flex min-h-11 items-center text-sm font-semibold">
                {featured.meta.name} 지지선·저항선 상세 분석 보기 →
              </Link>
            }
          />
        </Section>
      ) : (
        <Callout tone="warn" title="차트 데이터를 불러오지 못했습니다">
          가격 데이터 공급원의 응답이 늦어지고 있습니다. 잠시 후 새로 고침해 주세요. 아래 읽는 법은 그대로 볼 수 있습니다.
        </Callout>
      )}

      {ready.length > 0 && (
        <Section id="by-bias" title="우위별로 보기 — 상승 우위 · 중립 · 하락 우위" subtitle="구조 점수 순으로 정렬 · 이름을 누르면 지지선·저항선 상세 분석으로 이동합니다">
          <div className="grid gap-3 md:grid-cols-3">
            {(["up", "neutral", "down"] as const).map((side) => (
              <div key={side} className="card">
                <h3 className={`text-sm font-bold ${side === "up" ? "text-up" : side === "down" ? "text-down" : "text-muted"}`}>
                  {BIAS_SIDE_LABEL[side]} <span className="num font-semibold text-muted">{byBias[side].length}개</span>
                </h3>
                {byBias[side].length ? (
                  <ul className="mt-2 space-y-1.5">
                    {byBias[side].map((a) => (
                      <li key={a.meta.id}>
                        <BiasChip analysis={a} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted">오늘은 해당하는 자산이 없습니다.</p>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section id="assets" title="주요 자산 차트 분석" subtitle="비트코인·이더리움·리플·금·환율·주가지수 · 구조 점수(-100~+100)와 가장 가까운 지지·저항 구간">
        {coreList.length ? (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {coreList.map((a) => (
              <AnalysisCard key={a.meta.id} analysis={a} prevLabel={prevLabel.get(a.meta.id)} />
            ))}
          </ul>
        ) : (
          <p className="card text-sm text-muted">자산별 분석 데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</p>
        )}
      </Section>

      <Section id="coins" title="코인 TOP 20 차트 분석" subtitle="업비트 원화마켓에 상장된 시가총액 상위 코인(스테이블코인 제외) · 업비트 일봉 종가 기준">
        {coinList.length ? (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {coinList.map((a) => (
              <AnalysisCard key={a.meta.id} analysis={a} prevLabel={prevLabel.get(a.meta.id)} />
            ))}
          </ul>
        ) : (
          <p className="card text-sm text-muted">코인 일봉 데이터를 아직 불러오지 못했습니다. 데이터가 쌓이면 코인별 지지선·저항선 분석이 자동으로 채워집니다.</p>
        )}
        <p className="mt-2 px-1 text-xs leading-5 text-muted">
          구조 점수는 과거 가격 패턴을 요약한 값이며 예측이 아닙니다. 지지·저항은 과거에 가격이 돌아섰던 구간으로, 같은 결과를 보장하지 않습니다. 자동 생성된
          해설에는 오류가 있을 수 있습니다.
        </p>
      </Section>

      <WatchlistBar
        title="내 관심 차트 분석"
        quotes={quotes}
        suggestions={CHART_ASSETS.slice(0, 4).map((m) => ({ id: `analysis:${m.id}`, label: `${m.name} 차트 분석`, href: `/analysis/${m.id}` }))}
      />

      <AdSlot slot="middle" />

      <Section id="guide" title="차트 분석 읽는 법" subtitle="지지·저항과 ICT 이론의 핵심 개념을 쉬운 말로">
        <div className="grid gap-3 md:grid-cols-2">
          {READING_GUIDE.map((g) => (
            <article key={g.id} id={`guide-${g.id}`} className="card scroll-mt-20">
              <h3 className="text-base font-bold text-ink">{g.term}</h3>
              <div className="mt-2 space-y-2 text-sm leading-6 text-sub">
                {g.body.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </article>
          ))}
          <article className="card">
            <h3 className="text-base font-bold text-ink">이 페이지의 계산 방식</h3>
            <div className="mt-2 space-y-2 text-sm leading-6 text-sub">
              <p>
                고가·저가가 아닌 일봉 종가만으로 계산하는 근사 분석입니다. 최근 최대 250개 일봉에서 스윙을 찾고, 구조·모멘텀·범위 위치·지지/저항까지의 거리·남은 유동성을
                정해진 가중치로 합쳐 구조 점수를 만듭니다.
              </p>
              <p>사람의 주관이나 생성형 AI 없이 같은 규칙을 모든 자산에 똑같이 적용합니다. 그래서 자산끼리 비교할 수 있지만, 뉴스나 이벤트는 반영하지 않습니다.</p>
            </div>
          </article>
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Faq items={HUB_FAQ} />
        </div>
        <div className="space-y-6">
          <SubscribeBox
            source="analysis"
            title="매일 아침 차트 분석 요약 받기"
            description="주요 자산과 코인 TOP 20의 상승·하락 우위와 가까운 지지·저항 구간을 한 번에 정리해 보내 드립니다. 정보성 안내이며 투자 권유가 아닙니다."
          />
        </div>
      </div>

      <RelatedLinks
        current="/analysis"
        extra={[...CHART_ASSETS.slice(0, 4), ...coinList.slice(0, 4).map((a) => a.meta)].map((m) => ({
          href: `/analysis/${m.id}`,
          label: `${m.name} 차트 분석`,
          desc: `${m.name} 지지선·저항선과 구조 진단`,
        }))}
      />

      <Disclaimer extra="차트 분석은 일봉 종가로 계산한 규칙 기반 구조 진단입니다. 매매 권유가 아니며, 자동 생성된 해설에는 오류가 있을 수 있습니다." />
    </div>
  );
}
