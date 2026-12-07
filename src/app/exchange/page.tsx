import type { Metadata } from "next";
import { ChartAnalysisEmbed } from "@/components/analysis/ChartAnalysisEmbed";
import { getFxData } from "@/lib/data/market";
import { fmtNum, fmtPct, isNum, toneOf } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { pageMetadata } from "@/lib/seo";
import { FX_PROFILE_AS_OF, buildFxContent, buildFxHubView, currencyProfile, fmtRate, fxMetaLead } from "@/lib/analysis/content/fx";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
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
import { SortableTable } from "@/components/market/SortableTable";
import { StatGrid } from "@/components/market/StatGrid";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { AnalogsPanel } from "@/components/premium/AnalogsPanel";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { WatchButton } from "@/components/retention/WatchButton";
import { ExchangeCalculator } from "@/components/tools/ExchangeCalculator";
import { toExchangeRates } from "@/components/tools/calc";
import { ConvertLinks } from "./_components/ConvertLinks";
import { CurrencyLinks } from "./_components/CurrencyLinks";
import { DecompositionCard } from "./_components/DecompositionCard";
import { TimingMeter } from "./_components/TimingMeter";

const TITLE = "달러 환율 오늘 — 원달러 환율·현찰 살 때/팔 때·환전 계산기";
const KEYWORDS = ["달러 환율", "달러시세", "원달러 환율", "환율 조회", "환율 전망", "달러 환전", "엔화 환율", "유로 환율"];
/** currencies shown as quote cards above the full table */
const FEATURED = ["JPY", "EUR", "CNY", "GBP", "AUD", "CAD", "HKD", "THB"];

export async function generateMetadata(): Promise<Metadata> {
  const fx = await getFxData();
  return pageMetadata({
    title: TITLE,
    description: fx
      ? `${fxMetaLead(fx.usd, fx.usd.time || fx.status.fetchedAt)} 엔·유로 등 ${fx.rates.length}개 통화 환율, 변동 요인 분해, 1년 범위 내 위치와 환전 계산기.`
      : "오늘 원/달러 환율과 엔·유로 등 주요 통화 환율, 현찰 살 때·팔 때 추정 환율, 변동 요인 분해와 환전 계산기를 제공합니다.",
    path: "/exchange",
    keywords: KEYWORDS,
    ogImage: false,
  });
}

const pctOrDash = (n: number | undefined) => (isNum(n) ? fmtPct(n) : "-");
const spark = (history: [number, number][] | undefined) => history?.slice(-30).map((p) => p[1]);
/** 금리는 수준(%)의 변동을 %p로 적는다 — 금리 자체의 등락률(%)과 혼동하지 않도록. */
const yieldSub = (q: Quote) => (isNum(q.change) ? `금리 · 전일 대비 ${q.change > 0.005 ? "+" : q.change < -0.005 ? "-" : ""}${fmtNum(Math.abs(q.change), 2)}%p` : "금리");

export default async function ExchangePage() {
  const fx = await getFxData();
  const crumbs = <Breadcrumbs items={[{ name: "환율", href: "/exchange" }]} />;

  if (!fx) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title="오늘 달러 환율" kicker="원/달러 환율 · 매매기준율" />
        <Callout tone="warn" title="환율 데이터를 불러오지 못했습니다">
          환율 데이터를 가져오지 못해 오늘 시세를 표시할 수 없습니다. 잠시 후 다시 확인해 주세요. 통화별 페이지는 아래에서 이동할 수 있습니다.
        </Callout>
        <CurrencyLinks />
        <ConvertLinks />
        <RelatedLinks current="/exchange" />
        <Disclaimer />
      </div>
    );
  }

  const usd = fx.usd;
  const view = buildFxHubView(fx);
  const content = buildFxContent(fx, view);
  const split = view.usdSplit;
  const featured = FEATURED.map((code) => fx.rates.find((r) => r.code === code)).filter((r) => r !== undefined);

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title="오늘 달러 환율"
        kicker="원/달러 환율 (USD/KRW) · 시장 환율 기준 매매기준율"
        priceLabel="미국 달러 1달러"
        price={usd.price}
        currency=""
        change={usd.change}
        changePct={usd.changePct}
        priceSuffix="원"
        subs={[
          { label: "현찰 살 때 (추정)", value: fmtRate(usd.cashBuy) },
          { label: "현찰 팔 때 (추정)", value: fmtRate(usd.cashSell) },
          { label: "송금 보낼 때 (추정)", value: fmtRate(usd.wireSend) },
          fx.dxy ? { label: "달러인덱스", value: fmtNum(fx.dxy.price, 2), pct: fx.dxy.changePct } : { label: "송금 받을 때 (추정)", value: fmtRate(usd.wireReceive) },
        ]}
        status={fx.status}
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <WatchButton item={{ id: "fx:usd", label: "달러 환율", href: "/exchange" }} />
          <span className="text-xs text-muted">현찰·송금 환율은 통상적인 은행 스프레드를 적용한 추정치입니다.</span>
        </div>
      </PriceHero>

      <Toc
        items={[
          { id: "chart", label: "차트" },
          { id: "timing", label: "환전 타이밍 미터" },
          { id: "why", label: "왜 움직였나" },
          { id: "rates", label: "통화별 환율" },
          { id: "impact", label: "내게 미치는 영향" },
          { id: "calculator", label: "환전 계산기" },
          { id: "faq", label: "FAQ" },
        ]}
      />

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={fx.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="chart" title="원/달러 환율 차트" subtitle="일별 종가 기준 (최근 1년)">
            <div className="card">
              <PriceChart points={usd.history ?? []} currency="" valueSuffix="원" title="원/달러 환율" defaultRange="3M" />
            </div>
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

          <ChartAnalysisEmbed id="usdkrw" />

          <Section id="timing" title="환전 타이밍 미터" subtitle="오늘 환율이 최근 1년 범위에서 어디쯤인지 (위치 설명, 권유 아님)">
            <div className="space-y-3">
              <TimingMeter
                meter={view.meter}
                subject="원/달러 환율"
                current={fmtRate(usd.price)}
                low={view.meter ? fmtRate(view.meter.low) : undefined}
                high={view.meter ? fmtRate(view.meter.high) : undefined}
                trendLabel={view.signal.enoughData ? view.signal.label : undefined}
              />
              <SignalCard signal={view.signal} />
            </div>
          </Section>

          {split && (
            <Section id="why" title="왜 움직였나" subtitle="오늘 원/달러 변동 = 달러 자체 요인 + 원화 고유 요인">
              <DecompositionCard
                title="오늘 변동 분해"
                headline={split.headline}
                totalLabel="원/달러 환율"
                total={split.total}
                totalSub={fmtRate(usd.price)}
                parts={[
                  { label: "달러 자체 강세·약세", value: split.dollar, sub: fx.dxy ? `달러인덱스 ${fmtNum(fx.dxy.price, 2)}` : undefined },
                  { label: "원화 고유 요인", value: split.won, sub: "원/달러 − 달러인덱스" },
                ]}
                body={split.body}
              />
            </Section>
          )}

          <InsightList insights={split ? content.insights.filter((i) => i.kind !== "why") : content.insights} title="환율을 움직이는 요인" subtitle="달러인덱스·미국 금리와 원화의 위치" />

          <Section id="rates" title="통화별 환율" subtitle={`${fx.rates.length}개 통화 — 통화를 누르면 상세 페이지로 이동합니다`} action={<Badge variant="warn">현찰 환율은 추정</Badge>}>
            {featured.length > 0 && (
              <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {featured.map((r) => {
                  const p = currencyProfile(r.def);
                  return (
                    <MiniQuote
                      key={r.code}
                      name={`${p.short} 환율`}
                      sub={`${p.unitLabel} · ${r.code}`}
                      href={`/exchange/${r.def.slug}`}
                      price={r.price}
                      currency=""
                      priceSuffix="원"
                      changePct={r.history ? r.changePct : undefined}
                      spark={spark(r.history)}
                    />
                  );
                })}
              </div>
            )}
            <div className="card">
              <SortableTable
                caption="통화별 매매기준율과 현찰 살 때·팔 때 추정 환율"
                headers={[
                  { label: "통화" },
                  { label: "매매기준율", align: "right", sortable: true },
                  { label: "전일 대비", align: "right", sortable: true },
                  { label: "현찰 살 때(추정)", align: "right", sortable: true },
                  { label: "현찰 팔 때(추정)", align: "right", sortable: true },
                  { label: "송금 보낼 때(추정)", align: "right", sortable: true, hideOnMobile: true },
                ]}
                rows={fx.rates.map((r) => {
                  const p = currencyProfile(r.def);
                  return {
                    key: r.code,
                    href: `/exchange/${r.def.slug}`,
                    cells: [
                      { text: `${r.def.flag} ${r.def.name}`, sub: `${r.code} · ${p.unitLabel}` },
                      { text: fmtNum(r.price, 2), sort: r.price },
                      r.history ? { text: fmtPct(r.changePct), sort: r.changePct, tone: toneOf(r.changePct) } : { text: "-" },
                      { text: fmtNum(r.cashBuy, 2), sort: r.cashBuy },
                      { text: fmtNum(r.cashSell, 2), sort: r.cashSell },
                      { text: fmtNum(r.wireSend, 2), sort: r.wireSend },
                    ],
                  };
                })}
              />
              <DataStatusNote status={fx.status} className="mt-3" />
            </div>
            <Callout tone="estimate" className="mt-3" title="현찰·송금 환율은 추정치입니다">
              매매기준율(시장 환율)에 통화별 통상 스프레드(달러·엔 현찰 1.75%, 송금 1% 등, {FX_PROFILE_AS_OF} 기준 가정)를 적용해 계산했습니다. 은행마다 고시 환율과 스프레드, 우대율이 다르므로
              실제 환전 전에 이용할 은행·앱의 고시 환율을 확인하세요. 엔화·베트남 동은 100단위 기준입니다.
            </Callout>
          </Section>

          <ImpactCards impacts={content.impacts} />

          <Section id="calculator" title="환전 계산기" subtitle="금액과 환율 우대율을 넣으면 받는 외화와 아끼는 금액을 계산합니다">
            <ExchangeCalculator rates={toExchangeRates(fx.rates)} defaultCode="USD" asOf={fx.status.fetchedAt} />
          </Section>

          <ConvertLinks />

          <AnalogsPanel asset="usdkrw" assetName="원/달러 환율" />
          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="함께 보는 지표">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              {fx.dxy && <MiniQuote name="달러인덱스" sub="주요 6개 통화 대비" price={fx.dxy.price} currency="pt" changePct={fx.dxy.changePct} spark={spark(fx.dxy.history)} />}
              {fx.us10y && <MiniQuote name="미 국채 10년물" sub={yieldSub(fx.us10y)} href="/stocks" price={fx.us10y.price} currency="%" spark={spark(fx.us10y.history)} />}
            </div>
          </Section>
          <Section title="통화별 환율 페이지">
            <CurrencyLinks />
          </Section>
          <AffiliateCard category="fx" />
          <SubscribeBox source="exchange" />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks
        current="/exchange"
        extra={[
          { href: "/exchange/usd", label: "달러 환전·환산표", desc: "100달러·1,000달러 원화 환산, 우대율별 환전 금액과 평가손익 계산" },
          { href: "/exchange/jpy", label: "엔화 환율", desc: "100엔 기준 엔화 시세와 여행 환전 계산" },
        ]}
      />
      <Disclaimer extra="환율은 시장 환율 기준이며 은행 고시 매매기준율과 다를 수 있습니다. 현찰·송금 환율은 통상 스프레드를 가정한 추정치입니다." />
    </div>
  );
}
