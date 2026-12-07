import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFxData } from "@/lib/data/market";
import { CURRENCIES, currencyBySlug } from "@/lib/data/universe";
import { fmtKstDate, fmtNum, fmtPct, isNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import type { FxRate, Quote } from "@/lib/types";
import {
  buildCurrencyContent,
  buildCurrencyView,
  currencyH1,
  currencyProfile,
  fmtFx,
  fmtRate,
  fxMetaLead,
  josa,
  type CurrencyProfile,
} from "@/lib/analysis/content/fx";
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
import { StatGrid } from "@/components/market/StatGrid";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { AnalogsPanel } from "@/components/premium/AnalogsPanel";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { WatchButton } from "@/components/retention/WatchButton";
import { ExchangeCalculator } from "@/components/tools/ExchangeCalculator";
import { ReturnCalculator } from "@/components/tools/ReturnCalculator";
import { toExchangeRates } from "@/components/tools/calc";
import { ConvertLinks } from "../_components/ConvertLinks";
import { CurrencyLinks } from "../_components/CurrencyLinks";
import { DecompositionCard } from "../_components/DecompositionCard";
import { TimingMeter } from "../_components/TimingMeter";

const pctOrDash = (n: number | undefined) => (isNum(n) ? fmtPct(n) : "-");
const spark = (history: [number, number][] | undefined) => history?.slice(-30).map((p) => p[1]);
const won = (n: number) => `${fmtNum(Math.round(n))}원`;
/** 금리는 수준(%)의 변동을 %p로 적는다 — 금리 자체의 등락률(%)과 혼동하지 않도록. */
const yieldSub = (q: Quote) => (isNum(q.change) ? `금리 · 전일 대비 ${q.change > 0.005 ? "+" : q.change < -0.005 ? "-" : ""}${fmtNum(Math.abs(q.change), 2)}%p` : "금리");
/** /exchange 가 "달러 환율" 검색어를 맡으므로 달러 상세 페이지는 환전·환산 검색어를 쓴다. */
const USD_KEYWORDS = ["달러 환전", "달러 환전 계산기", "달러 환산", "100달러 한국돈", "1달러 원화", "달러 환차익 계산", "미국 달러 환율", "USD KRW"];

export function generateStaticParams() {
  return CURRENCIES.map((c) => ({ currency: c.slug }));
}

function titleOf(p: CurrencyProfile): string {
  // "달러 환율" itself belongs to /exchange; this page targets the 환전·환산 intent.
  if (p.code === "USD") return "달러 환전 계산기·환산표 — 100달러·1,000달러 원화 금액과 평가손익 (USD/KRW)";
  return `${p.short} 환율 오늘 — ${p.unitLabel} 원화 시세·현찰 살 때/팔 때·환전 계산기`;
}

export async function generateMetadata({ params }: PageProps<"/exchange/[currency]">): Promise<Metadata> {
  const { currency } = await params;
  const def = currencyBySlug(currency);
  if (!def) return pageMetadata({ title: "환율", description: "요청한 통화를 찾을 수 없습니다.", path: "/exchange", noindex: true });
  const p = currencyProfile(def);
  const fx = await getFxData();
  const rate = fx?.rates.find((r) => r.code === def.code);
  const asOf = rate?.time || fx?.status.fetchedAt;
  const isUsd = def.code === "USD";
  return pageMetadata({
    title: titleOf(p),
    description:
      rate && asOf
        ? isUsd
          ? `${fmtKstDate(asOf)} 기준 100달러는 약 ${won(100 * rate.price)}(매매기준율 ${fmtRate(rate.price)}), 현찰로 살 때 약 ${won(100 * rate.cashBuy)}(추정). 달러 금액별 원화 환산표, 우대율별 환전 금액, 평가손익 계산기.`
          : `${fxMetaLead(rate, asOf)} ${p.place} 여행·송금 시 받는 금액, 최근 1년 범위 내 위치와 추세 진단.`
        : `${def.name}(${def.code}) 원화 환율과 현찰 살 때·팔 때 추정 환율, 최근 1년 범위 내 위치, 환전 계산기를 제공합니다.`,
    path: `/exchange/${def.slug}`,
    keywords: isUsd ? USD_KEYWORDS : def.keywords,
  });
}


/** Smallest row of the conversion table: a round foreign amount worth roughly 1,000–10,000원. */
function tableBase(rate: FxRate): number {
  const perOne = rate.price / rate.unit;
  if (!(perOne > 0)) return rate.unit;
  return Math.max(1, 10 ** Math.round(Math.log10(1000 / perOne)));
}

export default async function CurrencyPage({ params }: PageProps<"/exchange/[currency]">) {
  const { currency } = await params;
  const def = currencyBySlug(currency);
  if (!def) notFound();

  const p = currencyProfile(def);
  const isUsd = def.code === "USD";
  const path = `/exchange/${def.slug}`;
  const h1 = currencyH1(def);
  const crumbs = (
    <Breadcrumbs
      items={[
        { name: "환율", href: "/exchange" },
        { name: isUsd ? "달러 환전·환산표" : `${p.short} 환율`, href: path },
      ]}
    />
  );
  const fx = await getFxData();
  const rate = fx?.rates.find((r) => r.code === def.code);

  if (!fx || !rate) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={h1} kicker={`${def.name} (${def.code}) · 매매기준율`} />
        <Callout tone="warn" title={`${p.short} 환율 데이터를 불러오지 못했습니다`}>
          {def.name}({def.code}) 환율 데이터를 가져오지 못해 오늘 시세를 표시할 수 없습니다. 잠시 후 다시 확인해 주세요.{" "}
          <Link href="/exchange" className="link">
            전체 환율 보기
          </Link>
        </Callout>
        <CurrencyLinks current={def.slug} />
        <ConvertLinks def={def} />
        <RelatedLinks current={path} />
        <Disclaimer />
      </div>
    );
  }

  const view = buildCurrencyView(fx, rate);
  const content = buildCurrencyContent(fx, rate, view);
  const hasHistory = (rate.history?.length ?? 0) > 1;
  const decomp = isUsd ? view.usdSplit : view.cross;
  const base = tableBase(rate);
  const foreignRows = [1, 5, 10, 50, 100].map((k) => base * k);
  const krwRows = [100_000, 300_000, 500_000, 1_000_000, 3_000_000];

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title={h1}
        kicker={`${def.name} (${def.code}) · 시장 환율 기준 매매기준율`}
        priceLabel={`${def.name} ${p.unitLabel}`}
        price={rate.price}
        currency=""
        change={hasHistory && Math.abs(rate.change) >= 1 ? rate.change : undefined}
        changePct={hasHistory ? rate.changePct : undefined}
        priceSuffix="원"
        subs={[
          { label: "현찰 살 때 (추정)", value: fmtRate(rate.cashBuy) },
          { label: "현찰 팔 때 (추정)", value: fmtRate(rate.cashSell) },
          { label: "송금 보낼 때 (추정)", value: fmtRate(rate.wireSend) },
          isUsd
            ? fx.dxy
              ? { label: "달러인덱스", value: fmtNum(fx.dxy.price, 2), pct: fx.dxy.changePct }
              : { label: "송금 받을 때 (추정)", value: fmtRate(rate.wireReceive) }
            : { label: "원/달러 환율", value: fmtRate(fx.usd.price), pct: fx.usd.changePct },
        ]}
        status={fx.status}
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <WatchButton item={{ id: `fx:${def.slug}`, label: `${p.short} 환율`, href: isUsd ? "/exchange" : path }} />
          <span className="text-xs text-muted">
            {def.unit !== 1 ? `${p.unitLabel} 기준입니다. ` : ""}현찰·송금 환율은 통상적인 은행 스프레드를 적용한 추정치입니다.
          </span>
        </div>
      </PriceHero>

      <Toc
        items={[
          ...(hasHistory ? [{ id: "chart", label: "차트" }] : []),
          { id: "timing", label: "환전 타이밍 미터" },
          ...(decomp ? [{ id: "why", label: "왜 움직였나" }] : []),
          { id: "table", label: "환산표" },
          { id: "impact", label: "내게 미치는 영향" },
          { id: "calculator", label: "환전 계산기" },
          { id: "faq", label: "FAQ" },
        ]}
      />

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={fx.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          {hasHistory ? (
            <Section id="chart" title={`${p.short} 환율 차트`} subtitle={`${p.unitLabel}당 원화 가격, 일별 종가 기준`}>
              <div className="card">
                <PriceChart points={rate.history ?? []} currency="" valueSuffix="원" title={`${p.short}/원 (${p.unitLabel})`} defaultRange="3M" />
              </div>
              <div className="mt-3">
                <StatGrid
                  items={[
                    { label: "1주 전 대비", value: pctOrDash(view.periods.d7) },
                    { label: "1개월 전 대비", value: pctOrDash(view.periods.d30) },
                    { label: "3개월 전 대비", value: pctOrDash(view.periods.d90) },
                    { label: "1년 전 대비", value: pctOrDash(view.periods.d365) },
                    { label: "1년 최고", value: view.meter ? fmtRate(view.meter.high) : "-" },
                    { label: "1년 최저", value: view.meter ? fmtRate(view.meter.low) : "-" },
                    { label: "변동성 (연환산)", value: isNum(view.vol) ? fmtPct(view.vol, 1, false) : "-", sub: "최근 60거래일" },
                    isUsd || !isNum(view.perUsd)
                      ? { label: "현찰 스프레드", value: fmtPct(def.cashSpread * 100, 2, false), sub: "통상 수준 가정" }
                      : { label: `1달러당 ${p.noun}`, value: fmtNum(view.perUsd, view.perUsd >= 100 ? 1 : 3), sub: "재정환율 계산" },
                  ]}
                />
              </div>
            </Section>
          ) : (
            <Callout tone="info" title="차트와 전일 대비 변동을 제공하지 못하고 있습니다">
              {p.short}의 일별 가격 이력을 불러오지 못해 하루 단위로 갱신되는 보조 환율만 표시합니다. 매매기준율과 추정 현찰·송금 환율, 환전 계산기는 이용할 수
              있습니다.
            </Callout>
          )}

          <Section id="timing" title="환전 타이밍 미터" subtitle={`오늘 ${p.short} 환율이 최근 1년 범위에서 어디쯤인지 (위치 설명, 권유 아님)`}>
            <div className="space-y-3">
              <TimingMeter
                meter={view.meter}
                subject={`${p.short} 환율(${p.unitLabel})`}
                current={fmtRate(rate.price)}
                low={view.meter ? fmtRate(view.meter.low) : undefined}
                high={view.meter ? fmtRate(view.meter.high) : undefined}
                trendLabel={view.signal.enoughData ? view.signal.label : undefined}
              />
              <SignalCard signal={view.signal} />
            </div>
          </Section>

          {decomp && (
            <Section
              id="why"
              title="왜 움직였나"
              subtitle={isUsd ? "오늘 원/달러 변동 = 달러 자체 요인 + 원화 고유 요인" : `오늘 ${p.short}/원 변동 = ${p.short}의 달러 대비 변동 + 원/달러 변동`}
            >
              {isUsd && view.usdSplit ? (
                <DecompositionCard
                  title="오늘 변동 분해"
                  headline={view.usdSplit.headline}
                  totalLabel="원/달러 환율"
                  total={view.usdSplit.total}
                  totalSub={fmtRate(rate.price)}
                  parts={[
                    { label: "달러 자체 강세·약세", value: view.usdSplit.dollar, sub: fx.dxy ? `달러인덱스 ${fmtNum(fx.dxy.price, 2)}` : undefined },
                    { label: "원화 고유 요인", value: view.usdSplit.won, sub: "원/달러 − 달러인덱스" },
                  ]}
                  body={view.usdSplit.body}
                />
              ) : view.cross ? (
                <DecompositionCard
                  title="오늘 변동 분해"
                  headline={view.cross.headline}
                  totalLabel={`${p.short}/원 (${p.unitLabel})`}
                  total={view.cross.total}
                  totalSub={fmtRate(rate.price)}
                  parts={[
                    {
                      label: `${p.short}의 달러 대비 변동`,
                      value: view.cross.cross,
                      sub: isNum(view.perUsd) ? `1달러 = ${fmtNum(view.perUsd, view.perUsd >= 100 ? 1 : 3)}${p.noun}` : undefined,
                    },
                    { label: "원/달러 환율 변동", value: view.cross.usd, sub: fmtRate(fx.usd.price) },
                    ...(Math.abs(view.cross.inter) >= 0.005 ? [{ label: "교차효과", value: view.cross.inter }] : []),
                  ]}
                  body={view.cross.body}
                  footnote="각 환율의 집계 시각이 달라 합계가 표시된 전일 대비 변동률과 소폭 다를 수 있습니다."
                />
              ) : null}
            </Section>
          )}

          <InsightList
            insights={decomp ? content.insights.filter((i) => i.kind !== "why") : content.insights}
            title={`${p.short} 환율 해설`}
            subtitle="달러와의 관계, 1년 범위 내 위치, 기간별 변화"
          />

          <Section id="table" title={`${p.short} 환율표·환산표`} subtitle={`${p.unitLabel} 기준 환율과 금액별 원화 환산`} action={<Badge variant="warn">현찰·송금은 추정</Badge>}>
            <div className="card space-y-5">
              <StatGrid
                cols={3}
                items={[
                  { label: "매매기준율", value: fmtRate(rate.price), sub: `${p.unitLabel}당` },
                  { label: "현찰 살 때", value: fmtRate(rate.cashBuy), sub: `스프레드 +${fmtPct(def.cashSpread * 100, 2, false)}`, tag: <Badge variant="warn">추정</Badge> },
                  { label: "현찰 팔 때", value: fmtRate(rate.cashSell), sub: `스프레드 -${fmtPct(def.cashSpread * 100, 2, false)}`, tag: <Badge variant="warn">추정</Badge> },
                  { label: "송금 보낼 때", value: fmtRate(rate.wireSend), sub: `스프레드 +${fmtPct(def.wireSpread * 100, 2, false)}`, tag: <Badge variant="warn">추정</Badge> },
                  { label: "송금 받을 때", value: fmtRate(rate.wireReceive), sub: `스프레드 -${fmtPct(def.wireSpread * 100, 2, false)}`, tag: <Badge variant="warn">추정</Badge> },
                  { label: "살 때·팔 때 차이", value: fmtRate(rate.cashBuy - rate.cashSell), sub: `${p.unitLabel}당 (현찰)` },
                ]}
              />
              <div className="table-scroll">
                <table className="data-table">
                  <caption className="mb-2 text-left text-sm font-semibold text-ink">{josa(p.short, "을/를")} 원화로 환산하면</caption>
                  <thead>
                    <tr>
                      <th scope="col">{p.short} 금액</th>
                      <th scope="col" className="text-right">
                        매매기준율 환산
                      </th>
                      <th scope="col" className="text-right">
                        현찰 살 때 (추정)
                      </th>
                      <th scope="col" className="text-right">
                        현찰 팔 때 (추정)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {foreignRows.map((amount) => (
                      <tr key={amount}>
                        <th scope="row" className="num border-line/70! py-2.5! text-sm! text-ink!">
                          {fmtFx(amount, def)}
                        </th>
                        <td className="num text-right font-semibold text-ink">{won((amount / rate.unit) * rate.price)}</td>
                        <td className="num text-right text-sub">{won((amount / rate.unit) * rate.cashBuy)}</td>
                        <td className="num text-right text-sub">{won((amount / rate.unit) * rate.cashSell)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <caption className="mb-2 text-left text-sm font-semibold text-ink">원화를 {josa(p.short, "으로/로")} 바꾸면 (현찰 살 때)</caption>
                  <thead>
                    <tr>
                      <th scope="col">원화 금액</th>
                      <th scope="col" className="text-right">
                        우대 없음 (추정)
                      </th>
                      <th scope="col" className="text-right">
                        우대 50% (추정)
                      </th>
                      <th scope="col" className="text-right">
                        우대 90% (추정)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {krwRows.map((krw) => (
                      <tr key={krw}>
                        <th scope="row" className="num border-line/70! py-2.5! text-sm! text-ink!">
                          {fmtNum(krw / 10_000)}만원
                        </th>
                        {[0, 50, 90].map((pref) => (
                          <td key={pref} className={`num text-right ${pref === 0 ? "font-semibold text-ink" : "text-sub"}`}>
                            {fmtFx((krw / (rate.price * (1 + def.cashSpread * (1 - pref / 100)))) * rate.unit, def)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <DataStatusNote status={fx.status} />
            </div>
            <Callout tone="estimate" className="mt-3">
              현찰·송금 환율은 매매기준율(시장 환율)에 {p.short}의 통상 스프레드(현찰 {fmtPct(def.cashSpread * 100, 2, false)}, 송금 {fmtPct(def.wireSpread * 100, 2, false)})를
              적용한 값입니다. 환율 우대 50%는 이 스프레드의 절반만 낸다는 뜻입니다. 은행·환전 방법마다 실제 환율이 다르므로 환전 전에 고시 환율을 확인하세요.
            </Callout>
          </Section>

          <ImpactCards impacts={content.impacts} />

          <Section id="calculator" title={`${p.short} 환전 계산기`} subtitle="금액과 환율 우대율을 넣으면 받는 외화와 아끼는 금액을 계산합니다">
            <ExchangeCalculator rates={toExchangeRates(fx.rates)} defaultCode={def.code} defaultKrw={p.travelKrw} asOf={fx.status.fetchedAt} />
          </Section>

          <ConvertLinks def={def} />

          {isUsd && (
            <>
              <Section id="return" title="달러 평가손익 계산기" subtitle="평균 매입 환율과 보유 달러를 넣으면 현재 환율 기준 원화 손익을 계산합니다">
                <ReturnCalculator
                  currentPrice={rate.price}
                  currency="KRW"
                  label="미국 달러"
                  unitLabel="달러"
                  quantityDecimals={2}
                  defaultMode="quantity"
                  defaultQuantity={1000}
                  asOf={fx.status.fetchedAt}
                />
              </Section>
              <AnalogsPanel asset="usdkrw" assetName="원/달러 환율" />
            </>
          )}

          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="함께 보는 지표">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              {!isUsd && (
                <MiniQuote
                  name="달러 환율"
                  sub="1달러 · USD"
                  href="/exchange"
                  price={fx.usd.price}
                  currency=""
                  priceSuffix="원"
                  changePct={fx.usd.changePct}
                  spark={spark(fx.usd.history)}
                />
              )}
              {fx.dxy && <MiniQuote name="달러인덱스" sub="주요 6개 통화 대비" href="/exchange" price={fx.dxy.price} currency="pt" changePct={fx.dxy.changePct} spark={spark(fx.dxy.history)} />}
              {isUsd && fx.us10y && (
                <MiniQuote name="미 국채 10년물" sub={yieldSub(fx.us10y)} href="/stocks" price={fx.us10y.price} currency="%" spark={spark(fx.us10y.history)} />
              )}
            </div>
          </Section>
          <Section title="다른 통화 환율">
            <CurrencyLinks current={def.slug} />
          </Section>
          <AffiliateCard category="fx" />
          <SubscribeBox source={`exchange-${def.slug}`} />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks
        current={path}
        extra={[
          { href: "/exchange", label: "오늘 달러 환율·전체 환율", desc: "모든 통화의 매매기준율과 현찰 살 때·팔 때 추정 환율" },
          ...(isUsd ? [{ href: "/gold", label: "오늘 금시세", desc: "환율과 국제 금값으로 나눠 보는 금 1돈 가격" }] : []),
        ]}
      />
      <Disclaimer extra="환율은 시장 환율 기준이며 은행 고시 매매기준율과 다를 수 있습니다. 현찰·송금 환율은 통상 스프레드를 가정한 추정치입니다." />
    </div>
  );
}
