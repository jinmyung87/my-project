import type { Metadata } from "next";
import Link from "next/link";
import { getMetalsData } from "@/lib/data/market";
import { DON_GRAMS, SILVER_RETAIL } from "@/lib/data/universe";
import { fmtKstDate, fmtNum, fmtPct, fmtUsd, isNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { fmtRate } from "@/lib/analysis/content/fx";
import {
  SILVER_TABLE_WEIGHTS,
  buildMetalView,
  buildSilverContent,
  metalWeightRows,
  ratioStats,
  silverMetaLead,
  won,
} from "@/lib/analysis/content/metals";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks, type RelatedLink } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { Toc } from "@/components/ui/Toc";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { ImpactCards } from "@/components/market/ImpactCards";
import { InsightList } from "@/components/market/InsightList";
import { MiniQuote } from "@/components/market/MiniQuote";
import { PriceChart } from "@/components/market/PriceChart";
import { PriceHero } from "@/components/market/PriceHero";
import { SignalCard } from "@/components/market/SignalCard";
import { StatGrid } from "@/components/market/StatGrid";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { WatchButton } from "@/components/retention/WatchButton";
import { TimingMeter } from "../exchange/_components/TimingMeter";
import { OtherMetalsLinks, SilverWeightLinks } from "../precious-metals/_components/MetalLinks";
import { WeightTable } from "../precious-metals/_components/WeightTable";

const TITLE = "오늘 은시세 — 은 1돈·1g·1kg 가격, 실버바 살 때·팔 때";
const KEYWORDS = ["은시세", "오늘 은시세", "은 1돈 가격", "은 한돈 시세", "은 1g 가격", "실버바 가격", "실버바 1kg 가격", "국제 은값", "금은비", "은값 전망"];

export async function generateMetadata(): Promise<Metadata> {
  const d = await getMetalsData();
  const lead = d ? silverMetaLead(d) : null;
  return pageMetadata({
    title: TITLE,
    description: lead
      ? `${lead} 실버바 살 때·팔 때 추정 범위, 금은비, 1년 차트와 추세 진단을 제공합니다.`
      : "오늘 은 1돈·1g·1kg 가격을 국제 은값과 원/달러 환율로 환산하고, 실버바 살 때·팔 때 추정 범위와 금은비, 추세 진단을 제공합니다.",
    path: "/silver",
    keywords: KEYWORDS,
  });
}

const RELATED: RelatedLink[] = [
  { href: "/precious-metals", label: "귀금속 시세 한눈에", desc: "금·은·백금·팔라듐 시세와 1년 수익률 비교" },
  { href: "/gold", label: "오늘 금시세", desc: "금 1돈 가격·살 때/팔 때·추세 진단" },
  { href: "/gold/don-1", label: "금 1돈 가격", desc: "순금 1돈 국제시세 환산과 금은방 추정 시세" },
];

const pctOrDash = (n: number | undefined) => (isNum(n) ? fmtPct(n) : "-");

export default async function SilverPage() {
  const d = await getMetalsData();
  const crumbs = <Breadcrumbs items={[{ name: "은시세", href: "/silver" }]} />;
  const view = d ? buildMetalView(d, "silver") : null;
  const content = d && view ? buildSilverContent(d, view) : null;

  if (!d || !view || !content) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title="오늘 은시세" kicker="국제 은시세 환산 · 순은" />
        <Callout tone="warn" title="은 시세 데이터를 불러오지 못했습니다">
          국제 은값 또는 원/달러 환율 데이터를 가져오지 못해 오늘 은시세를 표시할 수 없습니다. 잠시 후 다시 확인해 주세요.{" "}
          <Link href="/gold" className="link">
            오늘 금시세 보기
          </Link>
        </Callout>
        <SilverWeightLinks />
        <OtherMetalsLinks current="/silver" />
        <RelatedLinks current="/silver" extra={RELATED} />
        <Disclaimer />
      </div>
    );
  }

  const s = view.m;
  const gold = d.metals.gold;
  const rows = metalWeightRows(s, SILVER_RETAIL, SILVER_TABLE_WEIGHTS);
  const rs = ratioStats(d);
  const dayKrw = s.spotOnly ? undefined : s.krwPerDon - s.krwPerDon / (1 + s.krwChangePct / 100);

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title="오늘 은시세"
        kicker="국제 은시세 환산 · 순은(999)"
        priceLabel={`은 1돈(${DON_GRAMS}g) 국제시세 환산가`}
        price={Math.round(s.krwPerDon)}
        change={isNum(dayKrw) && Math.abs(dayKrw) >= 1 ? Math.round(dayKrw) : undefined}
        changePct={s.spotOnly ? undefined : s.krwChangePct}
        priceSuffix="/ 1돈"
        subs={[
          { label: "국제 은 (온스)", value: fmtUsd(s.usd), pct: s.spotOnly ? undefined : s.usdChangePct },
          { label: "은 1g 환산", value: won(s.krwPerGram) },
          { label: "은 1kg 환산", value: won(s.krwPerKg) },
          { label: "원/달러 환율", value: fmtRate(d.usdkrw.price), pct: d.usdkrw.changePct },
        ]}
        status={d.status}
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <WatchButton item={{ id: "metal:silver", label: "은시세", href: "/silver" }} />
          <span className="text-xs text-muted">부가세·프리미엄·수수료를 뺀 환산가입니다. 실버바 살 때·팔 때 가격은 아래 추정 범위를 참고하세요.</span>
        </div>
      </PriceHero>

      <Toc
        items={[
          { id: "chart", label: "차트" },
          { id: "retail", label: "무게별·실버바" },
          { id: "ratio", label: "금은비" },
          { id: "impact", label: "내게 미치는 영향" },
          { id: "faq", label: "FAQ" },
        ]}
      />

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={d.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="chart" title="은 1돈 가격 차트" subtitle="국제 은값(달러)에 원/달러 환율을 곱해 환산한 순은 1돈 가격, 최근 1년">
            {view.donHistory.length > 1 ? (
              <div className="card">
                <PriceChart points={view.donHistory} currency="KRW" title="은 1돈 환산가" valueSuffix="/돈" ranges={["1M", "3M", "6M", "1Y"]} defaultRange="1Y" />
              </div>
            ) : (
              <Callout tone="info" title="차트 데이터를 불러오지 못했습니다">
                은 가격 이력을 불러오지 못해 오늘 환산가만 표시합니다.
              </Callout>
            )}
            <div className="mt-3">
              <StatGrid
                items={[
                  { label: "1주 전 대비", value: pctOrDash(view.periods.d7) },
                  { label: "1개월 전 대비", value: pctOrDash(view.periods.d30) },
                  { label: "3개월 전 대비", value: pctOrDash(view.periods.d90) },
                  { label: "1년 전 대비", value: pctOrDash(view.periods.d365) },
                ]}
              />
            </div>
          </Section>

          <Section id="trend" title="은값 추세 진단" subtitle="이동평균·모멘텀으로 본 현재 흐름 (예측·권유 아님)">
            <div className="space-y-3">
              <SignalCard signal={view.signal} />
              <TimingMeter
                title="1년 범위 내 위치"
                meter={view.meter}
                subject="은 1돈 환산가"
                current={won(s.krwPerDon)}
                low={view.meter ? won(view.meter.low) : undefined}
                high={view.meter ? won(view.meter.high) : undefined}
                trendLabel={view.signal.enoughData ? view.signal.label : undefined}
                note="최근 1년 범위 안에서의 위치와 현재 추세를 설명한 것으로, 지금 사거나 팔라는 권유가 아닙니다."
              />
            </div>
          </Section>

          <InsightList insights={content.insights} title="은값 해설" subtitle="오늘 변동의 원인과 금은비·변동성" />

          <Section id="retail" title="무게별 은 시세와 실버바 예상 가격" subtitle="1g·1돈·10돈·1온스·100g·1kg — 국제시세 환산가와 살 때·팔 때 예상 범위" action={<Badge variant="warn">추정</Badge>}>
            <div className="card">
              <WeightTable rows={rows} caption="무게별 은 국제시세 환산가와 살 때·팔 때 예상 범위(추정)" highlight="kg1" />
              <DataStatusNote status={d.status} className="mt-3" />
            </div>
            <Callout tone="estimate" className="mt-3" title="추정 범위는 이렇게 계산합니다">
              살 때는 국제시세 환산가에 부가가치세 10%와 통상적인 제조·유통 프리미엄을 더해 환산가의 약 {fmtNum(SILVER_RETAIL.buyLow * 100, 0)}~
              {fmtNum(SILVER_RETAIL.buyHigh * 100, 0)}%로, 팔 때는 매입 공제를 반영해 약 {fmtNum(SILVER_RETAIL.sellLow * 100, 0)}~{fmtNum(SILVER_RETAIL.sellHigh * 100, 0)}%로 잡았습니다.
              순은(999) 기준이며, 925 은제품은 은 함량(92.5%)만큼 가치가 낮고 공임·추가 공제가 붙을 수 있습니다. 실제 가격은 판매처 고시가를 확인하세요.
            </Callout>
          </Section>

          <Section id="ratio" title="금은비 — 금 1온스로 은 몇 온스?" subtitle="국제 금값 ÷ 국제 은값, 최근 1년 추이">
            {isNum(d.goldSilverRatio) ? (
              <div className="card space-y-3">
                <StatGrid
                  items={[
                    { label: "현재 금은비", value: fmtNum(d.goldSilverRatio, 1) },
                    { label: "1년 평균", value: rs ? fmtNum(rs.avg, 1) : "-" },
                    { label: "1년 최고", value: rs ? fmtNum(rs.high, 1) : "-", sub: rs ? fmtKstDate(rs.highAt) : undefined },
                    { label: "1년 최저", value: rs ? fmtNum(rs.low, 1) : "-", sub: rs ? fmtKstDate(rs.lowAt) : undefined },
                  ]}
                />
                {d.ratioHistory.length > 1 && <PriceChart points={d.ratioHistory} currency="pt" title="금은비 (금 ÷ 은)" ranges={["3M", "6M", "1Y"]} defaultRange="1Y" />}
                <p className="text-sm leading-6 text-sub">
                  금은비가 높을수록 금에 비해 은이 상대적으로 싸게, 낮을수록 비싸게 거래되고 있다는 뜻입니다. 비율은 두 금속의 상대 가격을 보여 줄 뿐, 앞으로 어느 쪽이 더 오를지를 알려 주지 않습니다.
                  {gold && (
                    <>
                      {" "}
                      오늘 금 1돈 환산가는{" "}
                      <Link href="/gold" className="link">
                        {won(gold.krwPerDon)}
                      </Link>
                      입니다.
                    </>
                  )}
                </p>
              </div>
            ) : (
              <Callout tone="info" title="금은비를 계산하지 못했습니다">
                국제 금값을 불러오지 못해 금은비를 표시하지 않습니다.
              </Callout>
            )}
          </Section>

          <ImpactCards impacts={content.impacts} />

          <SilverWeightLinks />
          <OtherMetalsLinks current="/silver" />

          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="함께 보는 시세">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              {gold && (
                <MiniQuote name="금 1돈 환산" sub="순금 · 국제 환산" href="/gold" price={Math.round(gold.krwPerDon)} currency="KRW" changePct={gold.krwChangePct} spark={gold.gramHistory.slice(-30).map((p) => p[1])} />
              )}
              <MiniQuote name="원/달러 환율" href="/exchange" price={d.usdkrw.price} currency="KRW" changePct={d.usdkrw.changePct} spark={d.usdkrw.history?.slice(-30).map((p) => p[1])} />
              {d.metals.platinum && (
                <MiniQuote name="백금 1g 환산" href="/platinum" price={Math.round(d.metals.platinum.krwPerGram)} currency="KRW" changePct={d.metals.platinum.krwChangePct} spark={d.metals.platinum.gramHistory.slice(-30).map((p) => p[1])} />
              )}
              {d.metals.palladium && (
                <MiniQuote name="팔라듐 1g 환산" href="/palladium" price={Math.round(d.metals.palladium.krwPerGram)} currency="KRW" changePct={d.metals.palladium.krwChangePct} spark={d.metals.palladium.gramHistory.slice(-30).map((p) => p[1])} />
              )}
            </div>
          </Section>
          <SubscribeBox source="silver" />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks current="/silver" extra={RELATED} />
      <Disclaimer
        extra={[
          "이 페이지의 은 가격은 국제 은 선물(COMEX) 가격과 시장 환율로 환산한 값이며, 국내 판매처 고시가와 다릅니다.",
          "실버바 살 때·팔 때 가격은 부가세 10%와 통상 프리미엄·매입 공제를 가정한 추정치이며 거래 시점을 권유하지 않습니다.",
        ]}
      />
    </div>
  );
}
