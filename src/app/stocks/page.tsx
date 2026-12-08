import type { Metadata } from "next";
import { ChartAnalysisEmbed } from "@/components/analysis/ChartAnalysisEmbed";
import Link from "next/link";
import { getLongHistory, getStockData } from "@/lib/data/market";
import { buildIndexProfile, buildStocksContent, indexByKey, seriesWithQuote, vixRegime } from "@/lib/analysis/content/stocks";
import { downsample } from "@/lib/analysis/series";
import { fmtKrw, fmtKrwUnit, fmtKstDay, fmtNum, fmtPct, fmtUsd, fmtUsdUnit, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import type { Point, Quote } from "@/lib/types";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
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
import { PriceHero, type HeroSub } from "@/components/market/PriceHero";
import { SignalCard } from "@/components/market/SignalCard";
import { SortableTable } from "@/components/market/SortableTable";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { WatchButton } from "@/components/retention/WatchButton";
import { ReturnCalculator } from "@/components/tools/ReturnCalculator";
import { IndexProfileCard } from "./IndexProfileCard";
import { MoverList } from "./MoverList";
import { StockLinkGrid } from "./StockLinkGrid";
import { stockHref } from "@/lib/data/stockPages";

const PATH = "/stocks";
const H1 = "오늘 주식 시세";
const TITLE = "주식 시세 오늘 — 코스피·코스닥·나스닥·S&P500 지수와 시총 상위 종목";
const KEYWORDS = ["주식 시세", "코스피", "코스닥", "나스닥", "S&P500", "미국 주식", "오늘 증시", "증시 전망", "시총 상위 종목"];

const pt = (n: number) => fmtNum(n, 2);
/** last ~1 month of daily closes for a sparkline */
const spark = (history: Point[] | undefined) => (history ?? []).slice(-22).map((p) => p[1]);

export async function generateMetadata(): Promise<Metadata> {
  const stocks = await getStockData();
  const kospi = indexByKey(stocks, "kospi");
  const parts = ["kospi", "kosdaq", "spx", "nasdaq"]
    .map((k) => indexByKey(stocks, k))
    .filter((q): q is Quote => Boolean(q))
    .map((q) => `${q.name} ${pt(q.price)}(${fmtPct(q.changePct)})`);
  const description =
    kospi && parts.length
      ? `${fmtKstDay(kospi.time)} ${parts.join(", ")}. 지수 추세 진단과 52주 위치, 변동성, 국내·미국 시가총액 상위 종목, 원화로 본 미국 주식 수익률까지 한눈에 확인하세요.`
      : "코스피·코스닥·나스닥·S&P500 지수 시세와 추세 진단, 52주 위치, 변동성, 국내·미국 시가총액 상위 종목을 한눈에 확인하세요.";
  return pageMetadata({ title: TITLE, description, path: PATH, keywords: KEYWORDS });
}

export default async function StocksPage() {
  const [stocks, kospiLong, spxLong] = await Promise.all([getStockData(), getLongHistory("kospi"), getLongHistory("spx")]);
  const content = buildStocksContent(stocks, { kospiLong: kospiLong?.points, spxLong: spxLong?.points });
  const crumbs = <Breadcrumbs items={[{ name: "주식 시세", href: PATH }]} />;

  if (!stocks) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={H1} kicker="코스피 · 코스닥 · 미국 지수" />
        <Callout tone="warn" title="데이터를 불러오지 못했습니다">
          주식 시세 제공처에 일시적으로 연결하지 못했습니다. 잠시 뒤 새로고침하면 다시 표시됩니다.
        </Callout>
        <Faq items={content.faq} />
        <RelatedLinks current={PATH} />
        <Disclaimer />
      </div>
    );
  }

  const kospi = indexByKey(stocks, "kospi");
  const kosdaq = indexByKey(stocks, "kosdaq");
  const spx = indexByKey(stocks, "spx");
  const nasdaq = indexByKey(stocks, "nasdaq");
  const { usdkrw, us10y, dxy, wti, vix } = stocks.macro;

  // 장기 이력의 마지막 종가가 화면의 현재가와 다를 수 있어, 현재가를 마지막 점으로 반영한 뒤 52주 위치를 계산한다.
  const kospiSeries = seriesWithQuote(kospiLong?.points.length ? kospiLong.points : (kospi?.history ?? []), kospi);
  const spxSeries = seriesWithQuote(spxLong?.points.length ? spxLong.points : (spx?.history ?? []), spx);
  const kospiProfile = buildIndexProfile("코스피", kospiSeries);
  const spxProfile = buildIndexProfile("S&P 500", spxSeries);

  const subs: HeroSub[] = [kosdaq, spx, nasdaq]
    .filter((q): q is Quote => Boolean(q))
    .map((q) => ({ label: q.name, value: pt(q.price), pct: q.changePct }));
  subs.push({ label: "원/달러 환율", value: fmtKrw(usdkrw.price), pct: usdkrw.changePct });

  const topKr = stocks.kr[0];
  const toc = [
    { id: "indices", label: "주요 지수" },
    { id: "chart", label: "코스피 차트" },
    { id: "signal", label: "추세 진단" },
    { id: "profile", label: "52주 위치·변동성" },
    { id: "insights", label: "시장 해설" },
    { id: "impact", label: "내게 미치는 영향" },
    { id: "kr-stocks", label: "국내 시총 상위" },
    { id: "us-stocks", label: "미국 시총 상위" },
    { id: "us-movers", label: "미국 급등·급락" },
    { id: "faq", label: "FAQ" },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title={H1}
        kicker="국내·미국 증시 한눈에"
        priceLabel="코스피 지수"
        price={kospi?.price}
        currency="pt"
        change={kospi?.change}
        changePct={kospi?.changePct}
        subs={subs}
        status={stocks.status}
      >
        <WatchButton item={{ id: "index:kospi", label: "코스피", href: PATH }} className="mt-3" />
      </PriceHero>

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={stocks.status.fetchedAt} />
      <Toc items={toc} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="indices" title="주요 지수" subtitle="등락률은 전일 종가 대비, 작은 차트는 최근 1개월 흐름입니다.">
            {stocks.indices.length > 0 ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {stocks.indices.map((q) => (
                  <MiniQuote key={q.key} name={q.name} price={q.price} currency={q.currency} changePct={q.changePct} spark={spark(q.history)} />
                ))}
              </div>
            ) : (
              <p className="card text-sm text-muted">지수 데이터를 불러오지 못했습니다.</p>
            )}
          </Section>

          <Section id="chart" title="코스피 차트">
            <div className="space-y-4">
              {kospi?.history && kospi.history.length > 1 ? (
                <div className="card">
                  <PriceChart points={kospi.history} currency="pt" title="코스피 최근 1년" ranges={["1M", "3M", "6M", "1Y"]} defaultRange="6M" />
                </div>
              ) : (
                <p className="card text-sm text-muted">코스피 차트 데이터를 불러오지 못했습니다.</p>
              )}
              {kospiLong && kospiLong.points.length > 1 && (
                <div className="card">
                  <PriceChart points={downsample(kospiLong.points, 900)} currency="pt" title="코스피 장기 (최대 10년)" ranges={["1Y", "3Y", "5Y", "ALL"]} defaultRange="5Y" />
                  <DataStatusNote status={kospiLong.status} className="mt-2" />
                </div>
              )}
            </div>
          </Section>

          <ChartAnalysisEmbed id="kospi" />

          <Section id="signal" title="지수 추세 진단" subtitle="현재까지의 흐름을 규칙으로 요약한 진단이며 예측이나 투자 권유가 아닙니다.">
            <div className="grid gap-4 md:grid-cols-2">
              <SignalCard signal={kospiProfile.signal} title="코스피 추세 진단" />
              <SignalCard signal={spxProfile.signal} title="S&P 500 추세 진단" />
            </div>
          </Section>

          <Section id="profile" title="52주 위치와 변동성" subtitle="지수가 최근 1년 범위 어디에 있고, 하루에 얼마나 움직이는 구간인지 보여 줍니다. 모두 무료 정보입니다.">
            <div className="grid gap-4 md:grid-cols-2">
              <IndexProfileCard profile={kospiProfile} />
              <IndexProfileCard profile={spxProfile} />
            </div>
          </Section>

          <InsightList insights={content.insights} />
          <ImpactCards impacts={content.impacts} />

          <Section id="kr-stocks" title="국내 시가총액 상위 (추정)" subtitle="시가총액은 상장주식수(추정) × 현재가로 계산한 추정치입니다.">
            {stocks.kr.length > 0 ? (
              <SortableTable
                caption="국내 시가총액 상위 종목 (추정)"
                headers={[
                  { label: "#", align: "right" },
                  { label: "종목" },
                  { label: "업종", hideOnMobile: true },
                  { label: "현재가", align: "right", sortable: true },
                  { label: "등락률", align: "right", sortable: true },
                  { label: "시가총액(추정)", align: "right", sortable: true },
                ]}
                rows={stocks.kr.map((s, i) => ({
                  key: s.key,
                  href: stockHref(s.key),
                  cells: [
                    { text: String(i + 1), sort: i + 1 },
                    { text: s.name, sub: `${s.key} · ${s.exchange ?? "KRX"}` },
                    { text: s.sector ?? "-" },
                    { text: fmtKrw(s.price), sort: s.price },
                    { text: fmtPct(s.changePct), sort: s.changePct, tone: toneOf(s.changePct) },
                    { text: fmtKrwUnit(s.marketCapKrw), sort: s.marketCapKrw, badge: "추정" },
                  ],
                }))}
                linkCol={1}
                pageSize={15}
              />
            ) : (
              <p className="card text-sm text-muted">국내 종목 데이터를 불러오지 못했습니다.</p>
            )}
          </Section>

          <Section id="us-stocks" title="미국 시가총액 상위" subtitle={`원화 환산은 원/달러 환율 ${fmtKrw(usdkrw.price)} 기준입니다.`}>
            {stocks.us.length > 0 ? (
              <SortableTable
                caption="미국 시가총액 상위 종목"
                headers={[
                  { label: "#", align: "right" },
                  { label: "종목" },
                  { label: "현재가", align: "right", sortable: true },
                  { label: "등락률", align: "right", sortable: true },
                  { label: "시가총액", align: "right", sortable: true },
                ]}
                rows={stocks.us.map((s, i) => ({
                  key: s.key,
                  href: stockHref(s.key),
                  cells: [
                    { text: String(i + 1), sort: i + 1 },
                    { text: s.name, sub: s.symbol },
                    { text: fmtUsd(s.price), sort: s.price },
                    { text: fmtPct(s.changePct), sort: s.changePct, tone: toneOf(s.changePct) },
                    { text: fmtKrwUnit(s.marketCapKrw), sort: s.marketCapKrw, sub: fmtUsdUnit(s.marketCap) },
                  ],
                }))}
                linkCol={1}
                pageSize={15}
              />
            ) : (
              <p className="card text-sm text-muted">미국 종목 데이터를 불러오지 못했습니다.</p>
            )}
          </Section>

          <Section id="us-movers" title="미국 급등 · 급락 · 거래 활발" subtitle="직전 미국 정규장 기준 상위 5개입니다. 순위는 데이터 정렬 결과이며 권유가 아닙니다.">
            <div className="grid gap-3 md:grid-cols-3">
              <MoverList title="등락률 상위" items={stocks.usGainers} />
              <MoverList title="등락률 하위" items={stocks.usLosers} />
              <MoverList title="거래 활발" items={stocks.usActives} />
            </div>
            <p className="mt-2 text-xs text-muted">
              10개 전체와 코인 순위는{" "}
              <Link href="/trending" className="link">
                급등·거래대금 순위
              </Link>
              에서 볼 수 있습니다.
            </p>
          </Section>

          {topKr && (
            <Section id="calculator" title="수익률 계산기" subtitle={`국내 추정 시총 1위 ${topKr.name}의 현재가로 채워 둔 예시입니다. 평균 매수가와 수량을 바꿔 보세요.`}>
              <ReturnCalculator currentPrice={topKr.price} currency="KRW" label={topKr.name} unitLabel="주" quantityDecimals={0} defaultMode="quantity" asOf={topKr.time} />
            </Section>
          )}

          <StockLinkGrid />

          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="함께 보는 지표">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              <MiniQuote name="원/달러 환율" href="/exchange" price={usdkrw.price} currency="KRW" changePct={usdkrw.changePct} spark={spark(usdkrw.history)} />
              {us10y && <MiniQuote name="미 국채 10년물" sub="금리" price={us10y.price} currency="%" changePct={us10y.changePct} spark={spark(us10y.history)} />}
              {dxy && <MiniQuote name="달러인덱스" price={dxy.price} currency="pt" changePct={dxy.changePct} spark={spark(dxy.history)} />}
              {vix && <MiniQuote name="VIX" sub={vixRegime(vix.price).label} price={vix.price} currency="pt" changePct={vix.changePct} spark={spark(vix.history)} />}
              {wti && <MiniQuote name="WTI 원유" sub="배럴당" price={wti.price} currency="USD" changePct={wti.changePct} spark={spark(wti.history)} />}
            </div>
          </Section>
          <AffiliateCard category="stocks" />
          <SubscribeBox source="stocks" />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks
        current={PATH}
        extra={[
          { href: "/market-cap", label: "시가총액 순위", desc: "세계 자산·미국·한국 기업·코인 시총 순위" },
          { href: "/exchange/usd", label: "달러 환율", desc: "미국 주식 원화 수익률에 영향을 주는 원/달러 환율" },
        ]}
      />
      <Disclaimer extra={["국내 기업 시가총액은 상장주식수(추정) × 현재가로 계산한 추정치입니다.", "미국 주식의 원화 환산 수치는 각 시장 종가 기준의 단순 합성(추정)입니다."]} />
    </div>
  );
}
