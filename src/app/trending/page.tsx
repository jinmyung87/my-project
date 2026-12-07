import type { Metadata } from "next";
import { getCryptoData, getTrendingData } from "@/lib/data/market";
import { buildTrendingContent, fearGreedContext, mcapKrwBySymbol, stockReason, trendingCoinReason, upbitReason } from "@/lib/analysis/content/trending";
import { fmtKoUnit, fmtKrw, fmtKrwUnit, fmtKstDay, fmtMoney, fmtPct, fmtUsd } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import type { StockQuote, UpbitTicker } from "@/lib/types";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { Tabs } from "@/components/ui/Tabs";
import { Toc } from "@/components/ui/Toc";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { ImpactCards } from "@/components/market/ImpactCards";
import { InsightList } from "@/components/market/InsightList";
import { PriceHero, type HeroSub } from "@/components/market/PriceHero";
import { Sparkline } from "@/components/market/Sparkline";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { MoverTable, type MoverRow } from "./MoverTable";

const PATH = "/trending";
const H1 = "지금 뜨는 급등 코인·주식";
const TITLE = "급등 코인·주식 TOP — 실시간 거래대금·검색 급상승 종목";
const KEYWORDS = ["급등 코인", "급등주", "거래량 상위", "업비트 거래대금 순위", "인기 코인", "미국 급등주", "핫한 종목"];

export async function generateMetadata(): Promise<Metadata> {
  const data = await getTrendingData();
  const bits: string[] = [];
  const v = data?.upbitTopVolume[0];
  const g = data?.upbitGainers[0];
  const u = data?.usGainers[0];
  if (v) bits.push(`업비트 거래대금 1위 ${v.nameKo} ${fmtKrwUnit(v.volumeKrw24h)}`);
  if (g) bits.push(`등락률 1위 ${g.nameKo} ${fmtPct(g.changePct)}`);
  if (u) bits.push(`미국 등락률 1위 ${u.name} ${fmtPct(u.changePct)}`);
  const description =
    data && bits.length
      ? `${fmtKstDay(data.status.fetchedAt)} 기준 ${bits.join(", ")}. 업비트 거래대금·등락률 순위, 코인 검색 급상승, 미국·국내 주식 등락 상위를 숫자 근거와 함께 보여 줍니다. 순위는 투자 권유가 아닙니다.`
      : "업비트 거래대금·등락률 순위, 코인 검색 급상승, 미국·국내 주식 등락 상위를 숫자 근거와 함께 보여 줍니다. 순위는 투자 권유가 아닙니다.";
  return pageMetadata({ title: TITLE, description, path: PATH, keywords: KEYWORDS });
}

function RiskBox() {
  return (
    <Callout tone="warn" title="급등 종목을 볼 때 꼭 알아 둘 점">
      <ul className="list-disc space-y-1 pl-4">
        <li>하루에 크게 오른 종목은 같은 폭으로 내릴 수 있습니다. 거래가 적은 종목은 원하는 가격에 팔지 못할 수 있습니다.</li>
        <li>
          리딩방·SNS·메신저에서 특정 종목 매수를 유도하는 정보는 시세조종 같은 불공정거래나 허위 정보일 수 있습니다. 출처가 확인되지 않은 정보만으로 거래하지 마세요.
        </li>
        <li>
          가상자산이용자보호법(2024년 7월 19일 시행)은 미공개 중요정보 이용, 시세조종, 부정거래를 금지하고 처벌 대상으로 정하고 있습니다. 의심되는 사례는 금융감독원에 신고할 수 있습니다.
        </li>
        <li>이 페이지의 순위와 설명은 시세 데이터를 규칙에 따라 정렬·요약한 것으로, 어떤 종목의 매수·매도도 권유하지 않습니다.</li>
      </ul>
    </Callout>
  );
}

export default async function TrendingPage() {
  const [data, crypto] = await Promise.all([getTrendingData(), getCryptoData()]);
  const content = buildTrendingContent(data, { coins: crypto?.coins });
  const crumbs = <Breadcrumbs items={[{ name: "급등·인기 종목", href: PATH }]} />;

  if (!data) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={H1} kicker="코인 · 미국 주식 · 국내 대형주" />
        <Callout tone="warn" title="데이터를 불러오지 못했습니다">
          시세 제공처에 일시적으로 연결하지 못해 순위를 만들 수 없습니다. 잠시 뒤 새로고침하면 다시 표시됩니다.
        </Callout>
        <RiskBox />
        <Faq items={content.faq} />
        <RelatedLinks current={PATH} />
        <Disclaimer />
      </div>
    );
  }

  const coinIds = new Set((crypto?.coins ?? []).map((c) => c.id));
  const mcaps = mcapKrwBySymbol(crypto?.coins);
  const volumeRank = new Map(data.upbitTopVolume.map((t, i) => [t.market, i + 1]));
  const fg = fearGreedContext(data.fearGreed);

  const upbitRows = (list: UpbitTicker[]): MoverRow[] =>
    list.map((t) => ({
      key: t.market,
      name: t.nameKo,
      sub: t.symbol,
      href: t.coinId && coinIds.has(t.coinId) ? `/crypto/${t.coinId}` : undefined,
      price: fmtKrw(t.price),
      pct: t.changePct,
      volume: fmtKrwUnit(t.volumeKrw24h),
      reason: upbitReason(t, { volumeRank: volumeRank.get(t.market), mcapKrw: mcaps.get(t.symbol) }),
      badge: t.warning ? "유의" : undefined,
    }));

  const stockRows = (list: StockQuote[]): MoverRow[] =>
    list.map((s) => ({
      key: s.key,
      name: s.name,
      sub: s.market === "KR" ? `${s.key}${s.exchange ? ` · ${s.exchange}` : ""}` : s.symbol,
      price: fmtMoney(s.price, s.currency),
      pct: s.changePct,
      volume: s.volume ? `${fmtKoUnit(s.volume)}주` : undefined,
      reason: stockReason(s),
    }));

  const searchRows: MoverRow[] = data.cryptoTrending.map((c, i) => ({
    key: c.id,
    name: c.nameKo ?? c.name,
    sub: c.symbol.toUpperCase(),
    href: coinIds.has(c.id) ? `/crypto/${c.id}` : undefined,
    price: fmtUsd(c.priceUsd),
    pct: c.change24h,
    reason: trendingCoinReason(c, i),
  }));

  const subs: HeroSub[] = [];
  if (data.fearGreed) subs.push({ label: "코인 공포·탐욕 지수", value: `${data.fearGreed.value} · ${data.fearGreed.labelKo}` });
  const v0 = data.upbitTopVolume[0];
  const g0 = data.upbitGainers[0];
  const u0 = data.usGainers[0];
  if (v0) subs.push({ label: `업비트 거래대금 1위 · ${v0.nameKo}`, value: fmtKrwUnit(v0.volumeKrw24h), pct: v0.changePct });
  if (g0) subs.push({ label: `업비트 등락률 1위 · ${g0.nameKo}`, value: fmtKrw(g0.price), pct: g0.changePct });
  if (u0) subs.push({ label: `미국 등락률 1위 · ${u0.name}`, value: fmtMoney(u0.price, u0.currency), pct: u0.changePct });

  const toc = [
    { id: "search", label: "코인 검색 급상승" },
    { id: "upbit-volume", label: "업비트 거래대금" },
    { id: "upbit-movers", label: "업비트 급등·급락" },
    { id: "us-movers", label: "미국 주식" },
    { id: "kr-movers", label: "국내 대형주" },
    { id: "sentiment", label: "공포·탐욕" },
    { id: "insights", label: "순위 해설" },
    { id: "faq", label: "FAQ" },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero title={H1} kicker="등락률 · 거래대금 · 검색 순위 — 숫자로만 보는 인기 종목" subs={subs} status={data.status} />

      <SummaryLines lines={content.summary} asOf={data.status.fetchedAt} />
      <RiskBox />
      <Toc items={toc} />
      <AdSlot slot="top" />

      <Section id="search" title="코인 검색 급상승" subtitle="CoinGecko 최근 24시간 검색 급상승 순위입니다(전 세계 이용자 기준). 가격은 달러 기준입니다.">
        <MoverTable caption="코인 검색 급상승 순위" rows={searchRows} pctLabel="24시간" />
      </Section>

      <Section id="upbit-volume" title={`업비트 거래대금 TOP ${data.upbitTopVolume.length || 15}`} subtitle="업비트 원화마켓 24시간 거래대금 순위입니다. 등락률은 전일 종가(오전 9시) 대비입니다.">
        <MoverTable caption="업비트 24시간 거래대금 순위" rows={upbitRows(data.upbitTopVolume)} pctLabel="전일 대비" volumeLabel="거래대금(24h)" />
      </Section>

      <Section id="upbit-movers" title="업비트 급등 · 급락 TOP 10" subtitle="24시간 거래대금 10억원 이상인 종목만 집계합니다. 거래가 적은 종목은 등락률이 왜곡되기 쉬워 제외했습니다.">
        <Tabs
          ariaLabel="업비트 급등·급락"
          items={[
            {
              key: "gainers",
              label: "등락률 상위",
              badge: String(data.upbitGainers.length),
              content: <MoverTable caption="업비트 등락률 상위 (거래대금 10억원 이상)" rows={upbitRows(data.upbitGainers)} pctLabel="전일 대비" volumeLabel="거래대금(24h)" />,
            },
            {
              key: "losers",
              label: "등락률 하위",
              badge: String(data.upbitLosers.length),
              content: <MoverTable caption="업비트 등락률 하위 (거래대금 10억원 이상)" rows={upbitRows(data.upbitLosers)} pctLabel="전일 대비" volumeLabel="거래대금(24h)" />,
            },
          ]}
        />
      </Section>

      <AdSlot slot="middle" />

      <Section id="us-movers" title="미국 주식 급등 · 급락 · 거래 활발" subtitle="직전 미국 정규장 기준 상위 10개입니다. 시가총액 원화 환산은 원/달러 환율 기준입니다.">
        <Tabs
          ariaLabel="미국 주식 순위"
          items={[
            { key: "gainers", label: "등락률 상위", content: <MoverTable caption="미국 주식 등락률 상위" rows={stockRows(data.usGainers)} volumeLabel="거래량" /> },
            { key: "losers", label: "등락률 하위", content: <MoverTable caption="미국 주식 등락률 하위" rows={stockRows(data.usLosers)} volumeLabel="거래량" /> },
            { key: "actives", label: "거래량 상위", content: <MoverTable caption="미국 주식 거래량 상위" rows={stockRows(data.usActives)} volumeLabel="거래량" /> },
          ]}
        />
      </Section>

      <Section id="kr-movers" title="국내 대형주 등락 상위" subtitle="시가총액 상위 대형주 가운데 하루 변동 폭(상승·하락 모두)이 큰 순서입니다. 시가총액은 추정치입니다.">
        <MoverTable caption="국내 대형주 등락 상위" rows={stockRows(data.krMovers)} />
      </Section>

      <Section id="sentiment" title="코인 공포·탐욕 지수" subtitle="급등 순위를 볼 때 함께 참고하는 시장 심리 지표입니다.">
        {fg && data.fearGreed ? (
          <div className="card">
            <div className="flex items-center justify-between gap-4">
              <p className="num text-3xl font-extrabold tracking-tight text-ink">
                {fg.value}
                <span className="ml-2 text-base font-semibold text-sub">{fg.labelKo}</span>
              </p>
              {data.fearGreed.history.length > 1 && (
                <Sparkline values={data.fearGreed.history.slice(-30).map((p) => p[1])} width={120} height={36} tone="flat" label="공포·탐욕 지수 최근 30일" />
              )}
            </div>
            <div className="mt-3" aria-hidden="true">
              <div className="relative h-2 rounded-full bg-line">
                <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-ink shadow" style={{ left: `${Math.min(100, Math.max(0, fg.value))}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-muted">
                <span>0 극단적 공포</span>
                <span>50 중립</span>
                <span>100 극단적 탐욕</span>
              </div>
            </div>
            <p className="mt-3 text-sm leading-6 text-sub">{fg.text}</p>
          </div>
        ) : (
          <p className="card text-sm text-muted">공포·탐욕 지수를 불러오지 못했습니다.</p>
        )}
      </Section>

      <InsightList insights={content.insights} title="순위 해설" subtitle="위 순위의 숫자만으로 만든 요약입니다. 뉴스·공시·소문은 반영하지 않습니다." />
      <ImpactCards impacts={content.impacts} title="변동 폭을 내 기준으로 보면" note="등락률과 거래대금으로 계산한 설명이며 매수·매도 권유가 아닙니다." />
      <Faq items={content.faq} />
      <DataStatusNote status={data.status} extra="업비트 등락률은 전일 종가(오전 9시 KST) 대비" />
      <SubscribeBox source="trending" />

      <RelatedLinks
        current={PATH}
        extra={[
          { href: "/crypto", label: "코인 시세", desc: "시가총액 상위 코인의 원화 시세와 김치 프리미엄" },
          { href: "/stocks", label: "주식 시세", desc: "코스피·코스닥·미국 지수와 국내외 시총 상위 종목" },
        ]}
      />
      <Disclaimer
        extra={[
          "순위와 ‘왜 핫한가’ 설명은 시세 데이터를 규칙에 따라 자동 정렬·요약한 것으로 오류가 있을 수 있습니다.",
          "국내 기업 시가총액은 상장주식수(추정) × 현재가로 계산한 추정치입니다.",
        ]}
      />
    </div>
  );
}
