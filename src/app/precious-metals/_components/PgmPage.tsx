import type { Metadata } from "next";
import Link from "next/link";
import { getMetalsData } from "@/lib/data/market";
import { DON_GRAMS, PGM_RETAIL, TROY_OZ_GRAMS } from "@/lib/data/universe";
import { fmtNum, fmtPct, fmtUsd, isNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { fmtRate } from "@/lib/analysis/content/fx";
import { METAL_DEFS, buildMetalView, buildPgmContent, metalWeightRows, pgmMetaLead, won, type PgmKey } from "@/lib/analysis/content/metals";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks, type RelatedLink } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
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
import { TimingMeter } from "../../exchange/_components/TimingMeter";
import { OtherMetalsLinks } from "./MetalLinks";
import { WeightTable } from "./WeightTable";

interface PgmCopy {
  h1: string;
  title: string;
  keywords: string[];
  fallbackDesc: string;
}

const COPY: Record<PgmKey, PgmCopy> = {
  platinum: {
    h1: "오늘 백금 시세",
    title: "오늘 백금 시세 — 백금 1g·1돈 가격, 국제 백금값",
    keywords: ["백금 시세", "오늘 백금 시세", "백금 1돈 가격", "백금 1g 가격", "플래티넘 시세", "국제 백금 가격", "백금 반지 시세", "Pt950 시세"],
    fallbackDesc: "오늘 백금 1g·1돈 가격을 국제 백금값과 원/달러 환율로 환산하고, 살 때·팔 때 추정 범위와 추세 진단을 제공합니다.",
  },
  palladium: {
    h1: "팔라듐 시세",
    title: "팔라듐 시세 오늘 — 팔라듐 1g·1돈 가격, 국제 팔라듐값",
    keywords: ["팔라듐 시세", "오늘 팔라듐 시세", "팔라듐 가격", "팔라듐 1g 가격", "팔라듐 1돈 가격", "국제 팔라듐 가격"],
    fallbackDesc: "오늘 팔라듐 1g·1돈 가격을 국제 팔라듐값과 원/달러 환율로 환산하고, 살 때·팔 때 추정 범위와 추세 진단을 제공합니다.",
  },
};

export async function pgmMetadata(key: PgmKey): Promise<Metadata> {
  const d = await getMetalsData();
  const lead = d ? pgmMetaLead(d, key) : null;
  const c = COPY[key];
  return pageMetadata({
    title: c.title,
    description: lead ? `${lead} 살 때·팔 때 추정 범위, 금 대비 가격, 1년 차트와 추세 진단을 제공합니다.` : c.fallbackDesc,
    path: METAL_DEFS[key].path,
    keywords: c.keywords,
  });
}

const pctOrDash = (n: number | undefined) => (isNum(n) ? fmtPct(n) : "-");

export async function PgmPage({ metal }: { metal: PgmKey }) {
  const def = METAL_DEFS[metal];
  const c = COPY[metal];
  const d = await getMetalsData();
  const crumbs = (
    <Breadcrumbs
      items={[
        { name: "귀금속 시세", href: "/precious-metals" },
        { name: c.h1.replace(/^오늘 /, ""), href: def.path },
      ]}
    />
  );
  const other: PgmKey = metal === "platinum" ? "palladium" : "platinum";
  const related: RelatedLink[] = [
    { href: "/precious-metals", label: "귀금속 시세 한눈에", desc: "금·은·백금·팔라듐 시세와 1년 수익률 비교" },
    { href: "/gold", label: "오늘 금시세", desc: "금 1돈 가격·살 때/팔 때·추세 진단" },
    { href: "/silver", label: "오늘 은시세", desc: "은 1돈·실버바 가격과 금은비" },
    { href: METAL_DEFS[other].path, label: COPY[other].h1, desc: `${METAL_DEFS[other].name} 1g·1돈 국제시세 환산` },
  ];
  const view = d ? buildMetalView(d, metal) : null;
  const content = d && view ? buildPgmContent(d, metal, view) : null;

  if (!d || !view || !content) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={c.h1} kicker={`국제 ${def.name} 시세 환산`} />
        <Callout tone="warn" title={`${def.name} 시세 데이터를 불러오지 못했습니다`}>
          {def.intlName}({def.market}) 가격이나 원/달러 환율을 아직 받아 오지 못해 오늘 시세를 표시할 수 없습니다. 데이터가 들어오면 이 페이지에 1g·1돈 환산가와 차트가 표시됩니다.
          그동안{" "}
          <Link href="/gold" className="link">
            오늘 금시세
          </Link>
          와{" "}
          <Link href="/silver" className="link">
            오늘 은시세
          </Link>
          를 참고해 주세요.
        </Callout>
        <OtherMetalsLinks current={def.path} />
        <RelatedLinks current={def.path} extra={related} />
        <Disclaimer />
      </div>
    );
  }

  const m = view.m;
  const gold = d.metals.gold;
  const rows = metalWeightRows(m, PGM_RETAIL, [
    { key: "g1", label: "1g", grams: 1 },
    { key: "don1", label: `1돈 (${DON_GRAMS}g)`, grams: DON_GRAMS },
    { key: "g10", label: "10g", grams: 10 },
    { key: "oz", label: "1트로이온스 (31.1g)", grams: TROY_OZ_GRAMS },
    { key: "g100", label: "100g", grams: 100 },
  ]);
  const dayKrw = m.spotOnly ? undefined : m.krwPerGram - m.krwPerGram / (1 + m.krwChangePct / 100);

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title={c.h1}
        kicker={`국제 ${def.name} 시세 환산 · 순도 99.9% 기준`}
        priceLabel={`${def.name} 1g 국제시세 환산가`}
        price={Math.round(m.krwPerGram)}
        change={isNum(dayKrw) && Math.abs(dayKrw) >= 1 ? Math.round(dayKrw) : undefined}
        changePct={m.spotOnly ? undefined : m.krwChangePct}
        priceSuffix="/ 1g"
        subs={[
          { label: `${def.name} 1돈 환산`, value: won(m.krwPerDon) },
          { label: `${def.intlName} (온스)`, value: fmtUsd(m.usd), pct: m.spotOnly ? undefined : m.usdChangePct },
          { label: "원/달러 환율", value: fmtRate(d.usdkrw.price), pct: d.usdkrw.changePct },
          gold ? { label: "금 대비 가격", value: `${fmtNum((m.usd / gold.usd) * 100, 0)}%`, pct: undefined } : { label: `${def.name} 1kg 환산`, value: won(m.krwPerKg) },
        ]}
        status={d.status}
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <WatchButton item={{ id: `metal:${metal}`, label: `${def.name} 시세`, href: def.path }} />
          <span className="text-xs text-muted">부가세·프리미엄·수수료를 뺀 환산가입니다.</span>
        </div>
      </PriceHero>

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={d.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="chart" title={`${def.name} 1돈 가격 차트`} subtitle={`${def.intlName} 가격(달러)에 원/달러 환율을 곱해 환산한 1돈 가격, 최근 1년`}>
            {view.donHistory.length > 1 ? (
              <div className="card">
                <PriceChart points={view.donHistory} currency="KRW" title={`${def.name} 1돈 환산가`} valueSuffix="/돈" ranges={["1M", "3M", "6M", "1Y"]} defaultRange="1Y" />
              </div>
            ) : (
              <Callout tone="info" title="차트 데이터를 불러오지 못했습니다">
                가격 이력을 불러오지 못해 오늘 환산가만 표시합니다.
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

          <Section id="trend" title={`${def.subject} 추세 진단`} subtitle="이동평균·모멘텀으로 본 현재 흐름 (예측·권유 아님)">
            <div className="space-y-3">
              <SignalCard signal={view.signal} />
              <TimingMeter
                title="1년 범위 내 위치"
                meter={view.meter}
                subject={`${def.name} 1돈 환산가`}
                current={won(m.krwPerDon)}
                low={view.meter ? won(view.meter.low) : undefined}
                high={view.meter ? won(view.meter.high) : undefined}
                trendLabel={view.signal.enoughData ? view.signal.label : undefined}
                note="최근 1년 범위 안에서의 위치와 현재 추세를 설명한 것으로, 지금 사거나 팔라는 권유가 아닙니다."
              />
            </div>
          </Section>

          <InsightList insights={content.insights} title={`${def.name} 시세 해설`} subtitle="오늘 변동의 원인과 쓰임새·변동성" />

          <Section id="retail" title={`무게별 ${def.name} 가격`} subtitle="국제시세 환산가와 살 때·팔 때 예상 범위" action={<Badge variant="warn">추정</Badge>}>
            <div className="card">
              <WeightTable rows={rows} caption={`무게별 ${def.name} 국제시세 환산가와 살 때·팔 때 예상 범위(추정)`} highlight="don1" />
              <DataStatusNote status={d.status} className="mt-3" />
            </div>
            <Callout tone="estimate" className="mt-3" title="추정 범위는 이렇게 계산합니다">
              살 때는 국제시세 환산가에 부가가치세 10%와 통상 프리미엄을 더해 환산가의 약 {fmtNum(PGM_RETAIL.buyLow * 100, 0)}~{fmtNum(PGM_RETAIL.buyHigh * 100, 0)}%로, 팔 때는 매입 공제를
              반영해 약 {fmtNum(PGM_RETAIL.sellLow * 100, 0)}~{fmtNum(PGM_RETAIL.sellHigh * 100, 0)}%로 잡았습니다. 순도 99.9% 기준이며 국내 유통량이 적어 판매처마다 차이가 클 수
              있습니다.
            </Callout>
          </Section>

          <ImpactCards impacts={content.impacts} />
          <OtherMetalsLinks current={def.path} />

          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="함께 보는 시세">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              {gold && (
                <MiniQuote name="금 1돈 환산" sub="순금 · 국제 환산" href="/gold" price={Math.round(gold.krwPerDon)} currency="KRW" changePct={gold.krwChangePct} spark={gold.gramHistory.slice(-30).map((p) => p[1])} />
              )}
              {d.metals.silver && (
                <MiniQuote
                  name="은 1돈 환산"
                  sub="순은 · 국제 환산"
                  href="/silver"
                  price={Math.round(d.metals.silver.krwPerDon)}
                  currency="KRW"
                  changePct={d.metals.silver.spotOnly ? undefined : d.metals.silver.krwChangePct}
                  spark={d.metals.silver.gramHistory.slice(-30).map((p) => p[1])}
                />
              )}
              {d.metals[other] && (
                <MiniQuote
                  name={`${METAL_DEFS[other].name} 1g 환산`}
                  href={METAL_DEFS[other].path}
                  price={Math.round(d.metals[other].krwPerGram)}
                  currency="KRW"
                  changePct={d.metals[other].krwChangePct}
                  spark={d.metals[other].gramHistory.slice(-30).map((p) => p[1])}
                />
              )}
              <MiniQuote name="원/달러 환율" href="/exchange" price={d.usdkrw.price} currency="KRW" changePct={d.usdkrw.changePct} spark={d.usdkrw.history?.slice(-30).map((p) => p[1])} />
            </div>
          </Section>
          <SubscribeBox source={metal} />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks current={def.path} extra={related} />
      <Disclaimer
        extra={[
          `이 페이지의 ${def.name} 가격은 ${def.market} 가격과 시장 환율로 환산한 값이며, 국내 판매처 고시가와 다릅니다.`,
          "살 때·팔 때 가격은 부가세 10%와 통상 프리미엄·매입 공제를 가정한 추정치이며 거래 시점을 권유하지 않습니다.",
        ]}
      />
    </div>
  );
}
