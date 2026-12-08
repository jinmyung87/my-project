import type { Metadata } from "next";
import Link from "next/link";
import { getCryptoData, getMarketCapData, getStockData } from "@/lib/data/market";
import { HEAT_SCALE } from "@/lib/analysis/heatmap/color";
import { computeAltSeason, altSeasonLabel } from "@/lib/analysis/heatmap/altseason";
import { stockHref } from "@/lib/data/stockPages";
import { HEAT_BOX, coinTiles, krStockTiles, placeTiles, usStockTiles, worldTiles, type HeatPeriod } from "@/lib/analysis/heatmap/tiles";
import { ALTSEASON_PATH, HEATMAP_PATH, breadthText, buildHeatmapContent } from "@/lib/analysis/content/heatmap";
import { fmtKstDay, fmtNum, isNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import type { DataStatus } from "@/lib/types";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { Tabs } from "@/components/ui/Tabs";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { HeatmapTreemap } from "@/components/market/HeatmapTreemap";
import { InsightList } from "@/components/market/InsightList";
import { PriceHero, type HeroSub } from "@/components/market/PriceHero";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { SubscribeBox } from "@/components/retention/SubscribeBox";

/** Stock tiles open the individual stock pages when one exists. */
const linkStock = ({ symbol }: { market: "KR" | "US"; symbol: string }) => stockHref(symbol);
import { HeatMovers } from "./HeatMovers";

const H1 = "코인·주식 시장 히트맵";
const COIN_PERIODS: HeatPeriod[] = ["24h", "7d", "30d"];
const DAY: HeatPeriod[] = ["1d"];

async function load() {
  const [crypto, stocks, caps] = await Promise.all([getCryptoData(), getStockData(), getMarketCapData()]);
  const usdkrw = crypto?.usdkrw ?? caps?.usdkrw ?? stocks?.macro.usdkrw.price ?? NaN;
  const coins = crypto ? coinTiles(crypto.coins, crypto.usdkrw, 50) : [];
  const kr = stocks ? krStockTiles(stocks.kr, 30, linkStock) : [];
  const us = stocks ? usStockTiles(stocks.us, usdkrw, 30, linkStock) : [];
  const world = caps ? worldTiles(caps.world, 40, linkStock) : [];
  return { crypto, stocks, caps, coins, kr, us, world };
}

export async function generateMetadata(): Promise<Metadata> {
  const { crypto, coins, kr, us } = await load();
  const bits: string[] = [];
  if (coins.length) bits.push(`코인 TOP ${coins.length} 24시간 ${breadthText(coins, "24h")}`);
  if (kr.length) bits.push(`국내 시총 상위 ${breadthText(kr, "1d")}`);
  if (us.length) bits.push(`미국 시총 상위 ${breadthText(us, "1d")}`);
  const when = crypto ? `${fmtKstDay(crypto.status.fetchedAt)} 기준 ` : "";
  return pageMetadata({
    title: "코인·주식 시장 히트맵 — 시가총액·등락률 한눈에 (코인 히트맵·주식 히트맵)",
    description: bits.length
      ? `${when}${bits.join(", ")}. 시가총액 크기와 등락률 색으로 코인·국내 주식·미국 주식·세계 자산 시장을 한 화면에 보여 줍니다.`
      : "시가총액 크기와 등락률 색으로 코인·국내 주식·미국 주식·세계 자산 시장을 한 화면에 보여 주는 히트맵입니다.",
    path: HEATMAP_PATH,
    keywords: ["코인 히트맵", "주식 히트맵", "시장 히트맵", "암호화폐 히트맵", "코스피 히트맵", "미국 주식 히트맵", "시가총액 지도", "비트코인 히트맵"],
  });
}

function mergeStatus(list: Array<DataStatus | undefined>): DataStatus | undefined {
  const s = list.filter(Boolean) as DataStatus[];
  if (!s.length) return undefined;
  return {
    source: Array.from(new Set(s.flatMap((x) => x.source.split(" · ")))).join(" · "),
    fetchedAt: Math.max(...s.map((x) => x.fetchedAt)),
    stale: s.some((x) => x.stale),
  };
}

export default async function HeatmapPage() {
  const { crypto, stocks, caps, coins, kr, us, world } = await load();
  const status = mergeStatus([crypto?.status, stocks?.status, caps?.status]);
  const dom = crypto?.global.btcDominance;
  const content = buildHeatmapContent({ coins, kr, us, world }, dom);
  const alt = crypto ? computeAltSeason(crypto.coins) : null;
  const box = { mobile: HEAT_BOX.mobile, desktop: HEAT_BOX.desktop };

  const panel = (tiles: typeof coins, periods: HeatPeriod[], label: string, note: string) =>
    tiles.length ? (
      <div className="space-y-3 pt-3">
        <HeatmapTreemap tiles={placeTiles(tiles, periods)} periods={periods} defaultPeriod={periods[0]} scale={HEAT_SCALE} box={box} ariaLabel={label} />
        <p className="text-xs text-muted">{note}</p>
        <HeatMovers tiles={tiles} period={periods[0]} />
      </div>
    ) : (
      <p className="card mt-3 text-sm text-muted">데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</p>
    );

  const subs: HeroSub[] = [];
  if (coins.length) subs.push({ label: `코인 TOP ${coins.length} (24시간)`, value: breadthText(coins, "24h") });
  if (isNum(dom)) subs.push({ label: "비트코인 도미넌스", value: `${fmtNum(dom, 1)}%` });
  if (kr.length) subs.push({ label: "국내 시총 상위 (전일 대비)", value: breadthText(kr, "1d") });
  if (us.length) subs.push({ label: "미국 시총 상위 (전일 대비)", value: breadthText(us, "1d") });

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "시장 히트맵", href: HEATMAP_PATH }]} />
      <PriceHero title={H1} kicker="크기 = 시가총액 · 색 = 등락률 (상승 빨강 · 하락 파랑) · 타일을 누르면 해당 시세로 이동" subs={subs} status={status} />
      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={status?.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="heatmap" title="시장 히트맵" subtitle="탭을 눌러 코인·국내·미국·세계 자산을 바꿔 볼 수 있습니다">
            <Tabs
              ariaLabel="히트맵 종류"
              items={[
                {
                  key: "coin",
                  label: "코인 TOP 50",
                  badge: coins.length ? String(coins.length) : undefined,
                  content: panel(coins, COIN_PERIODS, "코인 시가총액 상위 히트맵", "스테이블코인·달러 연동 토큰·금 연동 토큰·래핑 토큰은 제외했습니다. 등락률은 달러 가격 기준이며 기간 버튼으로 7일·30일 색을 볼 수 있습니다."),
                },
                {
                  key: "kr",
                  label: "한국 시총 상위",
                  content: panel(kr, DAY, "국내 시가총액 상위 종목 히트맵", "국내 종목 시가총액은 추정 상장주식수 × 현재가로 계산한 추정치입니다. 등락률은 전일 종가 대비입니다."),
                },
                {
                  key: "us",
                  label: "미국 시총 상위",
                  content: panel(us, DAY, "미국 시가총액 상위 종목 히트맵", "미국 증시에 상장된 시가총액 상위 종목입니다(해외 기업의 미국 상장 주식 포함). 등락률은 전일 종가 대비입니다."),
                },
                {
                  key: "world",
                  label: "세계 자산",
                  content: panel(world, DAY, "세계 자산 시가총액 히트맵", "금·은 시가총액은 지상 재고 추정치 × 가격, 일부 해외 기업은 추정 주식수 기준의 추정치입니다."),
                },
              ]}
            />
            <DataStatusNote status={status} className="mt-3" />
          </Section>

          <InsightList insights={content.insights} title="오늘 히트맵에서 보이는 것" />
          <AdSlot slot="middle" />
          <Faq items={content.faq} title="시장 히트맵 자주 묻는 질문" />
        </div>

        <aside className="min-w-0 space-y-6">
          <Section title="알트코인 시즌 지수">
            <Link href={ALTSEASON_PATH} className="card block hover:border-brand-2">
              {alt ? (
                <>
                  <p className="text-sm text-sub">30일 기준 · 자체 계산</p>
                  <p className="num mt-1 text-3xl font-extrabold text-ink">
                    {alt.index}
                    <span className="ml-1 text-base font-semibold text-sub">/ 100</span>
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink">{altSeasonLabel(alt.phase)}</p>
                </>
              ) : (
                <p className="text-sm text-sub">비트코인 도미넌스와 알트코인 성과 비교</p>
              )}
              <p className="mt-2 text-sm text-brand-2">알트코인 시즌 지수 · 비트코인 도미넌스 보기 →</p>
            </Link>
          </Section>
          <AffiliateCard category="crypto" />
          <SubscribeBox source="heatmap" />
          <AdSlot slot="side" />
        </aside>
      </div>

      {!crypto && !stocks && (
        <Callout tone="warn" title="시세 데이터를 불러오지 못했습니다">
          공급원 응답이 지연되고 있습니다. 잠시 후 새로 고침해 주세요.
        </Callout>
      )}

      <RelatedLinks
        current={HEATMAP_PATH}
        extra={[
          { href: ALTSEASON_PATH, label: "알트코인 시즌 지수", desc: "비트코인 도미넌스와 30일 기준 알트코인 성과" },
          { href: "/market-cap", label: "시가총액 순위", desc: "세계 자산·미국·한국 기업·코인 시총 표" },
          { href: "/crypto", label: "코인 시세 순위", desc: "시가총액 상위 100개 코인과 김프" },
          { href: "/stocks", label: "주식 시세", desc: "코스피·코스닥·미국 지수와 시총 상위 종목" },
        ]}
      />
      <Disclaimer extra={["히트맵은 지난 가격 변화를 보여 주는 정보이며 투자 권유가 아닙니다.", "국내 종목과 금·은 등의 시가총액은 추정치입니다."]} />
    </div>
  );
}
