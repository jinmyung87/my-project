import type { Metadata } from "next";
import { ChartAnalysisEmbed } from "@/components/analysis/ChartAnalysisEmbed";
import Link from "next/link";
import { getFxData, getGoldData, getLongHistory, getStockData } from "@/lib/data/market";
import { DON_GRAMS, TROY_OZ_GRAMS } from "@/lib/data/universe";
import { fmtKstDate, fmtNum, fmtPct, fmtUsd, isNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import {
  GOLD_INVEST_AS_OF,
  GOLD_INVEST_METHODS,
  buildGoldContent,
  buildGoldView,
  goldMetaLead,
  thinHistory,
} from "@/lib/analysis/content/gold";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { Toc } from "@/components/ui/Toc";
import { Badge } from "@/components/ui/Badge";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { ImpactCards } from "@/components/market/ImpactCards";
import { InsightList } from "@/components/market/InsightList";
import { MiniQuote } from "@/components/market/MiniQuote";
import { PriceChart } from "@/components/market/PriceChart";
import { PriceHero } from "@/components/market/PriceHero";
import { SignalCard } from "@/components/market/SignalCard";
import { StatGrid } from "@/components/market/StatGrid";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { AnalogsPanel } from "@/components/premium/AnalogsPanel";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { WatchButton } from "@/components/retention/WatchButton";
import { GoldCalculator } from "@/components/tools/GoldCalculator";
import { DecompositionCard } from "../exchange/_components/DecompositionCard";
import { TimingMeter } from "../exchange/_components/TimingMeter";
import { GoldWeightLinks } from "./_components/GoldWeightLinks";
import { OtherMetalsLinks } from "../precious-metals/_components/MetalLinks";

const TITLE = "금시세 오늘 — 금 1돈 가격·국제 금값·살 때/팔 때 시세";
const KEYWORDS = [
  "금시세",
  "오늘 금시세",
  "금 1돈 가격",
  "금 한돈 시세",
  "국제 금값",
  "금값 전망",
  "돌반지 시세",
  "금 팔 때 가격",
  "금 살 때 가격",
  "순금 시세",
  "18k 금시세",
  "14k 금시세",
  "은시세",
];

export async function generateMetadata(): Promise<Metadata> {
  const gold = await getGoldData();
  return pageMetadata({
    title: TITLE,
    description: gold
      ? `${goldMetaLead(gold)} 오늘 변동을 국제 금값과 환율로 나눠 보고, 추세 진단과 내 금 계산기를 제공합니다.`
      : "오늘 금 1돈 가격을 국제 금값과 원/달러 환율로 환산해 보여 주고, 살 때·팔 때 추정 시세와 추세 진단, 내 금 계산기를 제공합니다.",
    path: "/gold",
    keywords: KEYWORDS,
    ogImage: false,
  });
}

const won = (n: number) => `${fmtNum(Math.round(n))}원`;
const wonK = (n: number) => `${fmtNum(Math.round(n / 1000) * 1000)}원`;
const pctOrDash = (n: number | undefined) => (isNum(n) ? fmtPct(n) : "-");

export default async function GoldPage() {
  const [gold, fx, stocks, long] = await Promise.all([getGoldData(), getFxData(), getStockData(), getLongHistory("gold")]);
  const crumbs = <Breadcrumbs items={[{ name: "금시세", href: "/gold" }]} />;

  if (!gold) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title="오늘 금시세" kicker="국제 금시세 환산 · 순금(24K)" />
        <Callout tone="warn" title="금 시세 데이터를 불러오지 못했습니다">
          국제 금값 또는 원/달러 환율 데이터를 가져오지 못해 오늘 시세를 표시할 수 없습니다. 잠시 후 다시 확인해 주세요. 아래 금 투자 방법 비교는 시세와 무관한
          일반 정보입니다.
        </Callout>
        <GoldWeightLinks />
        <InvestCompare />
        <RelatedLinks current="/gold" />
        <Disclaimer />
      </div>
    );
  }

  const dxy = fx?.dxy ?? stocks?.macro.dxy;
  const us10y = fx?.us10y ?? stocks?.macro.us10y;
  const vix = stocks?.macro.vix;
  const input = { gold, dxy, us10y, vix, long: long?.points };
  const view = buildGoldView(input);
  const content = buildGoldContent(input, view);
  const d = view.decomposition;
  const longPoints = long ? thinHistory(long.points) : [];
  const us10yText = view.drivers.find((row) => row.key === "us10y")?.changeText;
  const silverDon = gold.silver ? ((gold.silver.price * gold.usdkrw.price) / TROY_OZ_GRAMS) * DON_GRAMS : undefined;

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title="오늘 금시세"
        kicker="국제 금시세 환산 · 순금(24K)"
        priceLabel={`순금 1돈(${DON_GRAMS}g) 국제시세 환산가`}
        price={Math.round(gold.krwPerDon)}
        change={Math.abs(d.totalKrw) >= 100 ? Math.round(d.totalKrw) : undefined}
        changePct={gold.donChangePct}
        priceSuffix="/ 1돈"
        subs={[
          { label: "국제 금 (온스)", value: fmtUsd(gold.intl.price), pct: gold.intl.changePct },
          { label: "원/달러 환율", value: `${fmtNum(gold.usdkrw.price, 2)}원`, pct: gold.usdkrw.changePct },
          { label: "순금 1g 환산", value: won(gold.krwPerGram), pct: gold.donChangePct },
          gold.silver
            ? { label: "국제 은 (온스)", value: fmtUsd(gold.silver.price), pct: gold.silver.changePct }
            : { label: "팔 때 예상 (추정)", value: `${wonK(gold.retail.sellLow)}~` },
        ]}
        status={gold.status}
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <WatchButton item={{ id: "gold", label: "금시세", href: "/gold" }} />
          <span className="text-xs text-muted">부가세·공임·수수료를 뺀 환산가입니다. 살 때·팔 때 가격은 아래 추정 범위를 참고하세요.</span>
        </div>
      </PriceHero>

      <Toc
        items={[
          { id: "chart", label: "차트" },
          { id: "why", label: "왜 움직였나" },
          { id: "retail", label: "살 때·팔 때" },
          { id: "impact", label: "내게 미치는 영향" },
          { id: "calculator", label: "내 금 계산기" },
          { id: "invest-compare", label: "투자 방법 비교" },
          { id: "faq", label: "FAQ" },
        ]}
      />

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={gold.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="chart" title="금 1돈 가격 차트" subtitle="국제 금값(달러)에 원/달러 환율을 곱해 환산한 순금 1돈 가격">
            <div className="card">
              <PriceChart points={gold.donHistory} currency="KRW" title="금 1돈 환산가" valueSuffix="/돈" defaultRange="3M" />
            </div>
            <div className="mt-3">
              <StatGrid
                items={[
                  { label: "1주 전 대비", value: pctOrDash(view.periods.d7) },
                  { label: "1개월 전 대비", value: pctOrDash(view.periods.d30) },
                  { label: "3개월 전 대비", value: pctOrDash(view.periods.d90) },
                  { label: "1년 전 대비", value: pctOrDash(view.periods.d365) },
                  { label: "순금 1g", value: won(gold.krwPerGram), sub: "국제시세 환산" },
                  { label: "반 돈 (1.875g)", value: won(gold.krwPerDon / 2), sub: "국제시세 환산" },
                  { label: "10돈 (37.5g)", value: won(gold.krwPerDon * 10), sub: "국제시세 환산" },
                  silverDon !== undefined
                    ? { label: "은 1돈", value: won(silverDon), sub: "국제시세 환산" }
                    : { label: "1년 최고", value: view.meter ? won(view.meter.high) : "-" },
                ]}
              />
            </div>
          </Section>

          <ChartAnalysisEmbed id="gold" />

          <Section id="trend" title="금값 추세 진단" subtitle="이동평균·모멘텀으로 본 현재 흐름 (예측·권유 아님)">
            <div className="space-y-3">
              <SignalCard signal={view.signal} />
              <TimingMeter
                title="1년 범위 내 위치"
                meter={view.meter}
                subject="금 1돈 환산가"
                current={won(gold.krwPerDon)}
                low={view.meter ? won(view.meter.low) : undefined}
                high={view.meter ? won(view.meter.high) : undefined}
                trendLabel={view.signal.enoughData ? view.signal.label : undefined}
                note="최근 1년 범위 안에서의 위치와 현재 추세를 설명한 것으로, 지금 사거나 팔라는 권유가 아닙니다. 과거 범위가 앞으로도 유지된다는 보장은 없습니다."
              />
            </div>
          </Section>

          <Section id="why" title="왜 움직였나" subtitle="오늘 1돈 가격 변동 = 국제 금값 효과 + 환율 효과">
            <div className="space-y-3">
              <DecompositionCard
                title="오늘 변동 분해"
                headline={d.headline}
                totalLabel="금 1돈 환산가"
                total={d.total}
                totalSub={`${d.totalKrw >= 0.5 ? "+" : d.totalKrw <= -0.5 ? "-" : ""}${won(Math.abs(d.totalKrw))}`}
                parts={[
                  { label: "국제 금값 효과", value: d.asset, sub: `온스당 ${fmtUsd(gold.intl.price)}` },
                  { label: "환율 효과", value: d.fx, sub: `원/달러 ${fmtNum(gold.usdkrw.price, 2)}원` },
                  ...(Math.abs(d.cross) >= 0.005 ? [{ label: "교차효과", value: d.cross }] : []),
                ]}
                body={d.body}
                footnote="국제 금값은 COMEX 금 선물 최근월물, 환율은 시장 환율 기준입니다. 두 시장의 마감 시각이 달라 실제 국내 시세 변동과는 차이가 날 수 있습니다."
              />
              {view.drivers.length > 0 && (
                <StatGrid
                  cols={2}
                  items={view.drivers.map((row) => ({
                    label: row.label,
                    value: row.changeText ? `${row.value} (${row.changeText})` : row.value,
                    sub: row.key === "corr" ? "−1 ~ +1, 일간 수익률 기준" : "전일 대비",
                  }))}
                />
              )}
            </div>
          </Section>

          <InsightList insights={content.insights.filter((i) => i.kind !== "why")} title="금값을 움직이는 요인" subtitle="달러·금리·시장 불안 지표의 현재 값" />

          <Section id="retail" title="순도별 금 1돈 시세" subtitle="24K·18K·14K — 국제시세 환산가와 살 때·팔 때 예상 범위" action={<Badge variant="warn">추정</Badge>}>
            <div className="card">
              <div className="table-scroll">
                <table className="data-table">
                  <caption className="sr-only">순도별 금 1돈 국제시세 환산가와 살 때·팔 때 예상 범위(추정)</caption>
                  <thead>
                    <tr>
                      <th scope="col">순도</th>
                      <th scope="col" className="text-right">
                        국제시세 환산 (1돈)
                      </th>
                      <th scope="col" className="text-right">
                        팔 때 예상 (추정)
                      </th>
                      <th scope="col" className="text-right">
                        살 때 예상 (추정)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.purity.map((row) => (
                      <tr key={row.purity}>
                        <th scope="row" className="border-line/70! py-2.5! text-sm! text-ink!">
                          {row.label}
                          <span className="ml-1 text-xs font-normal text-muted">{row.fineness}</span>
                        </th>
                        <td className="num text-right font-semibold text-ink">{won(row.intl)}</td>
                        <td className="num text-right text-sub">
                          {wonK(row.sellLow)}~{wonK(row.sellHigh)}
                        </td>
                        <td className="num text-right text-sub">
                          {wonK(row.buyLow)}~{wonK(row.buyHigh)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <DataStatusNote status={gold.status} className="mt-3" />
            </div>
            <Callout tone="estimate" className="mt-3" title="추정 범위는 이렇게 계산합니다">
              살 때는 국제시세 환산가에 부가가치세 10%와 판매 마진을 더하고(환산가의 약 113~119%), 팔 때는 매입 업체의 정제·감정 비용과 매입 수수료를 뺀 값(약
              92~99%)을 범위로 잡았습니다. 18K·14K는 금 함량(75%·58.5%)만 반영했으며, 살 때 붙는 공임과 팔 때의 추가 공제는 포함하지 않았습니다. 실제 가격은 업체
              고시가와 제품 상태에 따라 다르니 거래 전 매장 가격을 확인하세요.
            </Callout>
          </Section>

          <ImpactCards impacts={content.impacts} />

          <Section id="calculator" title="내 금 계산기" subtitle="무게와 순도를 넣으면 팔 때·살 때 예상 금액을 계산합니다">
            <GoldCalculator krwPerDon={gold.krwPerDon} retail={gold.retail} asOf={gold.status.fetchedAt} />
          </Section>

          <GoldWeightLinks />
          <OtherMetalsLinks current="/gold" />

          {longPoints.length > 1 && long && (
            <Section id="long" title="국제 금값 10년 차트" subtitle="COMEX 금 선물, 달러/트로이온스">
              <div className="card">
                <PriceChart points={longPoints} currency="USD" title="국제 금 (USD/oz)" ranges={["1Y", "3Y", "5Y", "ALL"]} defaultRange="5Y" />
                {view.long && (
                  <p className="mt-3 text-sm leading-6 text-sub">
                    최근 약 {fmtNum(view.long.years, 0)}년 최고가는 온스당 <span className="num font-semibold text-ink">{fmtUsd(view.long.high)}</span>(
                    {fmtKstDate(view.long.highAt)})이며, 현재가 {fmtUsd(gold.intl.price)}는{" "}
                    {view.long.fromHigh > -0.5 ? (
                      "그 부근입니다."
                    ) : (
                      <>
                        그보다 <span className="num font-semibold text-ink">{fmtPct(Math.abs(view.long.fromHigh), 1, false)}</span> 낮습니다.
                      </>
                    )}{" "}
                    과거 수익률은 앞으로의 수익을 뜻하지 않습니다.
                  </p>
                )}
                <DataStatusNote status={long.status} className="mt-3" />
              </div>
            </Section>
          )}

          <InvestCompare />

          <AnalogsPanel asset="gold" assetName="금" />
          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="함께 보는 지표">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              <MiniQuote
                name="원/달러 환율"
                href="/exchange"
                price={gold.usdkrw.price}
                currency="KRW"
                changePct={gold.usdkrw.changePct}
                spark={gold.usdkrw.history?.slice(-30).map((p) => p[1])}
              />
              {dxy && <MiniQuote name="달러인덱스" href="/exchange" price={dxy.price} currency="pt" changePct={dxy.changePct} spark={dxy.history?.slice(-30).map((p) => p[1])} />}
              {us10y && <MiniQuote name="미 국채 10년물" sub={us10yText ? `금리 · 전일 대비 ${us10yText}` : "금리"} href="/stocks" price={us10y.price} currency="%" spark={us10y.history?.slice(-30).map((p) => p[1])} />}
              {vix && <MiniQuote name="VIX 공포지수" href="/stocks" price={vix.price} currency="pt" changePct={vix.changePct} spark={vix.history?.slice(-30).map((p) => p[1])} />}
              {gold.silver && (
                <MiniQuote name="국제 은" sub="온스당" price={gold.silver.price} currency="USD" changePct={gold.silver.changePct} spark={gold.silver.history?.slice(-30).map((p) => p[1])} />
              )}
            </div>
          </Section>
          <AffiliateCard category="gold" />
          <SubscribeBox source="gold" />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks current="/gold" extra={[{ href: "/exchange/usd", label: "달러 환전·환산표", desc: "달러 금액별 원화 환산과 우대율별 환전 금액, 평가손익 계산" }]} />
      <Disclaimer
        extra={[
          "이 페이지의 금 가격은 국제 금 선물 가격과 시장 환율로 환산한 값이며, KRX 금시장·한국금거래소 등의 국내 고시가와 다릅니다.",
          "살 때·팔 때 가격은 통상적인 부가세·마진·매입 공제를 가정한 추정치입니다.",
        ]}
      />
    </div>
  );
}

/** 금 투자 방법 비교 — 시세와 무관한 일반 정보 (기준일 표기, 상품 권유 아님). */
function InvestCompare() {
  return (
    <Section id="invest-compare" title="금 투자 방법 비교" subtitle={`KRX 금시장 · 골드바 · 금 ETF · 골드뱅킹 — ${GOLD_INVEST_AS_OF} 기준 일반 정보`}>
      <div className="card">
        <div className="table-scroll">
          <table className="data-table min-w-[720px]">
            <caption className="sr-only">금 투자 방법별 거래 단위, 비용 구조, 부가세, 매매차익 과세 비교</caption>
            <thead>
              <tr>
                <th scope="col">방법</th>
                <th scope="col">거래 단위</th>
                <th scope="col">비용 구조</th>
                <th scope="col">부가세</th>
                <th scope="col">매매차익 과세</th>
              </tr>
            </thead>
            <tbody>
              {GOLD_INVEST_METHODS.map((m) => (
                <tr key={m.key} className="align-top">
                  <th scope="row" className="border-line/70! py-2.5! text-sm! text-ink!">
                    {m.name}
                  </th>
                  <td className="whitespace-normal! text-sub">{m.unit}</td>
                  <td className="whitespace-normal! text-sub">{m.cost}</td>
                  <td className="whitespace-normal! text-sub">{m.vat}</td>
                  <td className="whitespace-normal! text-sub">{m.tax}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 space-y-1 text-xs leading-5 text-muted">
          {GOLD_INVEST_METHODS.map((m) => (
            <li key={m.key}>
              <span className="font-semibold text-sub">{m.name}</span> — {m.note}
            </li>
          ))}
        </ul>
      </div>
      <Callout tone="info" className="mt-3" title="세법·수수료는 바뀔 수 있으니 거래 전 확인하세요">
        {GOLD_INVEST_AS_OF} 기준으로 정리한 일반 정보이며 특정 상품이나 방법을 권유하지 않습니다. 수수료·보수·스프레드는 금융회사마다 다르고 세법은 개정될 수
        있으므로, 거래 전에 해당 금융회사와 국세청 안내를 확인하세요. 금 가격과 환율 변동에 따라 원금 손실이 발생할 수 있습니다. 금값에 영향을 주는 환율은{" "}
        <Link href="/exchange" className="link">
          달러 환율
        </Link>
        에서 볼 수 있습니다.
      </Callout>
    </Section>
  );
}
