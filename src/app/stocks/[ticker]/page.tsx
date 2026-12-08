import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { STOCK_PAGES, parseStockSlug, sectorPeers, stockPagePath, type StockPageDef } from "@/lib/data/stockPages";
import { getStockPageData, getStockPageList, type StockPageData, type StockPageListItem } from "@/lib/data/stockPagesData";
import { buildStockPageContent, stockMetaDescription, type StockPageInput } from "@/lib/analysis/content/stockPage";
import { fmtKrw, fmtKrwUnit, fmtMoney, fmtPct, fmtUsdUnit, isNum, toneClass, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { Badge } from "@/components/ui/Badge";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { ImpactCards } from "@/components/market/ImpactCards";
import { InsightList } from "@/components/market/InsightList";
import { MiniQuote } from "@/components/market/MiniQuote";
import { PriceChart } from "@/components/market/PriceChart";
import { PriceHero, type HeroSub } from "@/components/market/PriceHero";
import { SignalCard } from "@/components/market/SignalCard";
import { StatGrid, type StatItem } from "@/components/market/StatGrid";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { WatchButton } from "@/components/retention/WatchButton";

export async function generateStaticParams(): Promise<Array<{ ticker: string }>> {
  return STOCK_PAGES.map((d) => ({ ticker: d.slug }));
}

function toInput(data: StockPageData, peers: StockPageListItem[]): StockPageInput {
  const { def, quote } = data;
  return {
    name: def.name,
    ticker: def.ticker,
    market: def.market,
    sector: def.sector,
    currency: def.currency,
    price: quote?.price,
    change: quote?.change,
    changePct: quote?.changePct,
    time: quote?.time,
    history: data.history,
    high52: data.high52,
    low52: data.low52,
    marketCapKrw: data.marketCapKrw,
    marketCapUsd: data.marketCapUsd,
    mcapEstimated: data.mcapEstimated,
    usdkrw: data.usdkrw,
    usdkrwChangePct: data.usdkrwChangePct,
    index: data.index ? { name: data.index.name, changePct: data.index.changePct, history: data.index.history } : null,
    peers: peers.filter((p) => p.def.sector === def.sector).map((p) => ({ name: p.def.name, changePct: p.changePct })),
  };
}

/** Same-sector peers first; topped up with other stocks of the same market so the block always has links. */
function peerItems(def: StockPageDef, list: StockPageListItem[]): { sector: StockPageListItem[]; more: StockPageListItem[] } {
  const bySlug = new Map(list.map((it) => [it.def.slug, it]));
  const sector = sectorPeers(def)
    .map((d) => bySlug.get(d.slug) ?? { def: d })
    .slice(0, 8);
  const taken = new Set([def.slug, ...sector.map((s) => s.def.slug)]);
  const more = sector.length >= 4 ? [] : list.filter((it) => it.def.market === def.market && !taken.has(it.def.slug)).slice(0, 6 - sector.length);
  return { sector, more };
}

function titleOf(def: StockPageDef): string {
  return def.market === "KR"
    ? `${def.name} 주가 오늘 — ${def.ticker} 시세·52주 최고·최저·추세 진단`
    : `${def.name} 주가 오늘${def.name === def.ticker ? "" : ` (${def.ticker})`} — 원화 환산·52주 범위·추세 진단`;
}

export async function generateMetadata({ params }: PageProps<"/stocks/[ticker]">): Promise<Metadata> {
  const { ticker } = await params;
  const parsed = parseStockSlug(ticker);
  if (!parsed) return pageMetadata({ title: "종목을 찾을 수 없습니다", description: "요청한 종목 페이지가 없습니다.", path: "/stocks", noindex: true });
  const def = parsed.def;
  const data = await getStockPageData(def.slug);
  const input = data ? toInput(data, []) : null;
  const content = input ? buildStockPageContent(input) : null;
  const path = stockPagePath(def);
  const description = input && content ? stockMetaDescription(input, content) : `${def.name}(${def.ticker}) 주가 현재가와 52주 범위, 추세 진단을 확인하세요.`;
  return pageMetadata({
    title: titleOf(def),
    description,
    path,
    keywords: [`${def.name} 주가`, `${def.name} 주식`, `${def.name} 시세`, `${def.ticker} 주가`, `${def.name} 주가 전망`, `${def.name} 52주 최고가`, `${def.sector} 관련주`],
    noindex: !content?.hasData,
  });
}

function RangeBar({ pos, low, high, currency }: { pos: number; low: string; high: string; currency: string }) {
  return (
    <div aria-label={`52주 범위 내 위치 ${pos.toFixed(0)}%`} data-currency={currency}>
      <div className="relative h-2 rounded-full bg-line">
        <div className="absolute inset-y-0 left-0 rounded-full bg-brand/30" style={{ width: `${pos}%` }} />
        <div className="absolute -top-1 h-4 w-1.5 -translate-x-1/2 rounded bg-ink" style={{ left: `${pos}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted">
        <span className="num">최저 {low}</span>
        <span className="num font-semibold text-ink">{pos.toFixed(0)}%</span>
        <span className="num">최고 {high}</span>
      </div>
    </div>
  );
}

export default async function StockPage({ params }: PageProps<"/stocks/[ticker]">) {
  const { ticker } = await params;
  const parsed = parseStockSlug(ticker);
  if (!parsed) notFound();
  if (!parsed.canonical) permanentRedirect(stockPagePath(parsed.def));
  const def = parsed.def;
  const path = stockPagePath(def);

  const [data, list] = await Promise.all([getStockPageData(def.slug), getStockPageList()]);
  if (!data) notFound();
  const peers = peerItems(def, list);
  const input = toInput(data, peers.sector);
  const content = buildStockPageContent(input);
  const { quote } = data;
  const cur = def.currency;
  const marketLabel = def.market === "KR" ? "국내 주식" : "미국 주식";

  const crumbs = (
    <Breadcrumbs
      items={[
        { name: "주식 시세", href: "/stocks" },
        { name: `${def.name} 주가`, href: path },
      ]}
    />
  );
  const watch = <WatchButton item={{ id: def.watchId, label: def.name, href: path }} className="mt-3" />;
  const kicker = `${marketLabel} · ${def.ticker}${def.exchange ? ` · ${def.exchange}` : ""} · ${def.sector}`;

  const peerGrid = (items: StockPageListItem[]) => (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map((it) =>
        isNum(it.price) ? (
          <MiniQuote key={it.def.slug} name={it.def.name} sub={it.def.ticker === it.def.name ? it.def.sector : it.def.ticker} href={stockPagePath(it.def)} price={it.price} currency={it.def.currency} changePct={it.changePct} />
        ) : (
          <Link key={it.def.slug} href={stockPagePath(it.def)} className="card block text-sm font-medium text-ink hover:border-brand">
            {it.def.name} 주가
            <span className="block text-xs text-muted">{it.def.ticker}</span>
          </Link>
        ),
      )}
    </div>
  );
  const peerSection =
    peers.sector.length + peers.more.length > 0 ? (
      <Section id="peers" title={peers.sector.length ? `같은 업종(${def.sector}) 다른 종목` : `다른 ${marketLabel}`} subtitle="종목명을 누르면 해당 종목의 시세 페이지로 이동합니다.">
        <div className="space-y-3">
          {peers.sector.length > 0 && peerGrid(peers.sector)}
          {peers.more.length > 0 && (
            <>
              {peers.sector.length > 0 && <p className="text-xs text-muted">다른 {marketLabel}</p>}
              {peerGrid(peers.more)}
            </>
          )}
        </div>
      </Section>
    ) : null;

  if (!content.hasData || !quote) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={content.h1} kicker={kicker} status={data.status}>
          {watch}
        </PriceHero>
        <Callout tone="warn" title="데이터를 불러오지 못했습니다">
          {def.name}({def.ticker}) 시세 제공처에 일시적으로 연결하지 못했습니다. 잠시 뒤 새로고침하면 다시 표시됩니다. 다른 종목과 지수는{" "}
          <Link href="/stocks" className="link">
            주식 시세
          </Link>
          에서 확인할 수 있습니다.
        </Callout>
        <SummaryLines lines={content.summary} />
        {peerSection}
        <Faq items={content.faq} />
        <RelatedLinks current={path} extra={[{ href: "/stocks", label: "주식 시세", desc: "코스피·나스닥 지수와 시총 상위 종목" }]} />
        <Disclaimer />
      </div>
    );
  }

  const subs: HeroSub[] = [];
  if (def.market === "US" && isNum(data.usdkrw)) {
    subs.push({ label: "원화 환산(추정)", value: fmtKrw(quote.price * data.usdkrw) });
    subs.push({ label: "원/달러 환율", value: fmtKrw(data.usdkrw), pct: data.usdkrwChangePct });
  }
  if (data.index) subs.push({ label: data.index.name, value: fmtMoney(data.index.price, "pt"), pct: data.index.changePct });
  if (isNum(data.marketCapKrw)) {
    subs.push({
      label: data.mcapEstimated ? "시가총액(추정)" : "시가총액",
      value: data.mcapEstimated ? fmtKrwUnit(data.marketCapKrw) : `${fmtUsdUnit(data.marketCapUsd)}`,
    });
  }

  const stats: StatItem[] = [];
  if (isNum(data.high52)) stats.push({ label: "52주 최고", value: fmtMoney(data.high52, cur) });
  if (isNum(data.low52)) stats.push({ label: "52주 최저", value: fmtMoney(data.low52, cur) });
  if (isNum(content.pos52)) stats.push({ label: "52주 범위 내 위치", value: `${content.pos52.toFixed(0)}%`, sub: "0% = 최저, 100% = 최고" });
  if (isNum(content.signal.stats.volAnnual)) stats.push({ label: "변동성(60일, 연환산)", value: `${content.signal.stats.volAnnual.toFixed(1)}%` });

  const hasChart = data.history.length > 1;
  const spanDays = hasChart ? (data.history[data.history.length - 1][0] - data.history[0][0]) / 86400 : 0;
  const spanNote =
    data.historySpan === "1y" && spanDays < 330
      ? `가격 이력이 약 ${Math.max(1, Math.round(spanDays / 30))}개월뿐이라(상장 후 1년 미만 등) 52주 범위와 1년 수익률은 이력이 있는 기간 기준입니다.`
      : data.historySpan === "3mo" ? "1년 가격 이력을 불러오지 못해 최근 3개월 이력으로 계산했습니다. 1년 수익률과 52주 위치는 제공처 값 또는 빈칸으로 표시됩니다." : data.historySpan === "none" ? "가격 이력을 불러오지 못해 차트와 기간 수익률을 표시하지 못했습니다." : null;

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title={content.h1}
        kicker={kicker}
        priceLabel="현재가"
        price={quote.price}
        currency={cur}
        change={quote.change}
        changePct={quote.changePct}
        subs={subs}
        status={data.status}
      >
        {watch}
      </PriceHero>

      <SummaryLines lines={content.summary} asOf={quote.time || data.status.fetchedAt} />
      <AdSlot slot="top" />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="chart" title={`${def.name} 주가 차트`} subtitle="일별 종가 기준이며 마지막 점은 현재가입니다.">
            {hasChart ? (
              <div className="card">
                <PriceChart
                  points={data.history}
                  currency={cur}
                  title={`${def.name} 최근 ${spanDays >= 330 ? "1년" : `${Math.max(1, Math.round(spanDays / 30))}개월`}`}
                  ranges={["1M", "3M", "6M", "1Y"]}
                  defaultRange={data.historySpan === "1y" ? "1Y" : "3M"}
                  refLines={
                    isNum(data.high52) && isNum(data.low52)
                      ? [
                          { value: data.high52, label: "52주 최고" },
                          { value: data.low52, label: "52주 최저" },
                        ]
                      : []
                  }
                />
                <DataStatusNote status={data.status} className="mt-2" />
              </div>
            ) : (
              <p className="card text-sm text-muted">차트 데이터를 불러오지 못했습니다.</p>
            )}
            {spanNote && (
              <Callout tone="info" className="mt-3">
                {spanNote}
              </Callout>
            )}
          </Section>

          <Section id="range" title="52주 범위 위치" subtitle="최근 1년 최저가와 최고가 사이에서 현재가가 어디쯤인지 보여 줍니다.">
            <div className="card space-y-4">
              {isNum(content.pos52) && isNum(data.low52) && isNum(data.high52) && (
                <RangeBar pos={content.pos52} low={fmtMoney(data.low52, cur)} high={fmtMoney(data.high52, cur)} currency={cur} />
              )}
              <p className="text-sm leading-6 text-sub">{content.rangeSentence}</p>
              {stats.length > 0 && <StatGrid items={stats} cols={stats.length >= 4 ? 4 : 2} />}
            </div>
          </Section>

          <Section id="returns" title="기간별 수익률" subtitle="종가 기준 가격 수익률(배당 미반영)입니다.">
            <div className="card space-y-4">
              <StatGrid
                cols={4}
                items={content.periods.map((p) => ({
                  label: p.label,
                  value: isNum(p.pct) ? <span className={toneClass(toneOf(p.pct))}>{fmtPct(p.pct, 1)}</span> : "-",
                }))}
              />
              <div>
                <h3 className="text-sm font-bold text-ink">{data.index?.name ?? (def.market === "KR" ? "코스피" : "나스닥")} 지수 대비 상대 성과</h3>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[320px] text-sm">
                    <thead>
                      <tr className="text-left text-xs text-muted">
                        <th className="py-1.5 font-medium">기간</th>
                        <th className="py-1.5 text-right font-medium">{def.name}</th>
                        <th className="py-1.5 text-right font-medium">{data.index?.name ?? "지수"}</th>
                        <th className="py-1.5 text-right font-medium">차이</th>
                      </tr>
                    </thead>
                    <tbody className="num divide-y divide-line/70">
                      {content.relative.map((r) => (
                        <tr key={r.key}>
                          <td className="py-1.5 text-sub">{r.label}</td>
                          <td className={`py-1.5 text-right ${toneClass(toneOf(r.stock))}`}>{isNum(r.stock) ? fmtPct(r.stock, 1) : "-"}</td>
                          <td className={`py-1.5 text-right ${toneClass(toneOf(r.index))}`}>{isNum(r.index) ? fmtPct(r.index, 1) : "-"}</td>
                          <td className="py-1.5 text-right font-semibold text-ink">{isNum(r.diff) ? `${r.diff >= 0 ? "+" : "-"}${Math.abs(r.diff).toFixed(1)}%p` : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs leading-5 text-muted">{content.relativeSentence}</p>
              </div>
            </div>
          </Section>

          <Section id="signal" title="추세 진단" subtitle="추세 진단이며 투자 권유가 아닙니다. 지난 가격 흐름을 규칙으로 요약한 설명 정보입니다.">
            <SignalCard signal={content.signal} title={`${def.name} 추세 진단`} />
          </Section>

          {content.insights.length > 0 && <InsightList insights={content.insights} title={`${def.name} 주가 해설`} />}
          {content.impacts.length > 0 && <ImpactCards impacts={content.impacts} />}

          {peerSection}

          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <div className="card space-y-2 text-sm">
            <h2 className="text-base font-bold text-ink">종목 정보</h2>
            <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1.5">
              <dt className="text-muted">종목코드</dt>
              <dd className="num text-right text-ink">{def.ticker}</dd>
              <dt className="text-muted">시장</dt>
              <dd className="text-right text-ink">{def.exchange ?? "미국"}</dd>
              <dt className="text-muted">업종</dt>
              <dd className="text-right text-ink">{def.sector}</dd>
              <dt className="text-muted">통화</dt>
              <dd className="text-right text-ink">{cur === "KRW" ? "원(KRW)" : "달러(USD)"}</dd>
              {isNum(data.marketCapKrw) && (
                <>
                  <dt className="text-muted">시가총액</dt>
                  <dd className="text-right text-ink">
                    {fmtKrwUnit(data.marketCapKrw)} {data.mcapEstimated && <Badge variant="warn">추정</Badge>}
                  </dd>
                </>
              )}
            </dl>
            {data.mcapEstimated && <p className="text-xs leading-5 text-muted">시가총액은 상장주식수 추정치 × 현재가로 계산한 추정치입니다.</p>}
          </div>
          {data.index && (
            <MiniQuote name={data.index.name} sub="비교 지수" href="/stocks" price={data.index.price} currency="pt" changePct={data.index.changePct} spark={data.index.history.slice(-22).map((p) => p[1])} />
          )}
          <AffiliateCard category="stocks" />
          <SubscribeBox source={`stock:${def.slug}`} />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks
        current={path}
        extra={[
          { href: "/stocks", label: "주식 시세", desc: "코스피·나스닥 지수와 시총 상위 종목" },
          { href: "/market-cap", label: "시가총액 순위", desc: "세계 자산·미국·한국 기업 시총 순위" },
          ...(def.market === "US" ? [{ href: "/exchange/usd", label: "달러 환율", desc: "미국 주식 원화 수익률에 영향을 주는 환율" }] : []),
        ]}
      />
      <Disclaimer
        extra={[
          "종목 정보는 무료 설명 정보이며 매수·매도 권유나 목표 가격이 아닙니다.",
          ...(data.mcapEstimated ? ["국내 기업 시가총액은 상장주식수(추정) × 현재가로 계산한 추정치입니다."] : []),
          ...(def.market === "US" ? ["원화 환산 가격은 현재 원/달러 환율을 곱한 단순 추정치입니다."] : []),
        ]}
      />
    </div>
  );
}
