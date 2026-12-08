import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChangeText, PctText } from "@/components/market/ChangeText";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { Sparkline } from "@/components/market/Sparkline";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AnalogsPanel } from "@/components/premium/AnalogsPanel";
import { ChartAnalysisShow } from "@/components/analysis/ChartAnalysisShow";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { WatchlistBar } from "@/components/retention/WatchlistBar";
import { Badge } from "@/components/ui/Badge";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { briefingSignals, findBtc, fmtFxRate } from "@/lib/analysis/content/briefing";
import type { FaqItem } from "@/lib/analysis/contracts";
import { decomposeKrwChange } from "@/lib/analysis/drivers";
import type { TrendSignal } from "@/lib/analysis/signal";
import { getMarketCapData, getTrendingData } from "@/lib/data/market";
import { arrowOf, fmtKoUnit, fmtKrw, fmtKrwUnit, fmtKstDateTime, fmtKstDay, fmtNum, fmtPct, fmtUsd, isNum, toneClass, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { SITE } from "@/lib/site";
import type { DataStatus, MarketCapData, Point, TrendingData } from "@/lib/types";
import { monthDay } from "@/lib/analysis/chart/engine";
import { scoreText } from "@/lib/analysis/chart/page-content";
import type { ChartAnalysis } from "@/lib/analysis/chart/contracts";
import { getAllChartAnalyses } from "@/lib/data/chart-analysis";
import { BiasChip } from "./analysis/_components/BiasPill";
import { loadBriefing, type BriefingBundle } from "./briefing/_lib/load";
import { UpcomingEvents } from "@/components/calendar/UpcomingEvents";
import { CALCULATORS, calculatorPath } from "@/lib/analysis/calculators";

/** Home "tools" grid: the new calculators first, then the data tools that bring people back. */
const HOME_TOOLS: { href: string; label: string; desc?: string }[] = [
  ...CALCULATORS.slice(0, 8).map((c) => ({ href: calculatorPath(c.slug), label: c.name, desc: c.desc })),
  { href: "/what-if", label: "그때 투자했더라면?", desc: "과거 투자금의 지금 가치" },
  { href: "/history", label: "과거 시세 조회", desc: "연도별·날짜별 금값·환율" },
  { href: "/heatmap", label: "시장 히트맵", desc: "코인·주식 등락 한눈에" },
  { href: "/calendar", label: "경제 일정", desc: "FOMC·CPI 한국시간" },
];

const HOME_TITLE = `${SITE.name} — 금시세·환율·비트코인·주식 시세와 방향 분석`;

export async function generateMetadata(): Promise<Metadata> {
  const { fx, gold, crypto, stocks, briefing } = await loadBriefing();
  const btc = findBtc(crypto);
  const kospi = stocks?.indices.find((i) => i.key === "kospi");
  const nums = [
    fx ? `원/달러 ${fmtFxRate(fx.usd.price)}` : "",
    gold ? `금 1돈 ${fmtKrw(gold.krwPerDon)}` : "",
    btc ? `비트코인 ${fmtKrw(btc.upbitKrw ?? btc.priceKrw)}` : "",
    kospi ? `코스피 ${fmtNum(kospi.price, 2)}` : "",
  ].filter(Boolean);
  const description = nums.length
    ? `${briefing.date > 0 ? `${fmtKstDay(briefing.date)} 기준 ` : ""}${nums.join(", ")}. 오늘 왜 움직였는지, 지금 추세가 어느 쪽인지, 내 지갑에 어떤 영향인지 한 화면에서 확인하세요.`
    : SITE.description;
  const base = pageMetadata({
    title: HOME_TITLE,
    description,
    path: "/",
    keywords: ["금시세", "달러 환율", "비트코인 시세", "코인 시세", "주식 시세", "시가총액 순위", "오늘 증시", "시장 브리핑"],
    ogImage: false,
  });
  // pageMetadata appends " | 브랜드"; the home title already starts with the brand (8-0 rule 12).
  return {
    ...base,
    title: HOME_TITLE,
    alternates: { ...base.alternates, types: { "application/rss+xml": "/rss.xml" } },
    openGraph: { ...base.openGraph, title: HOME_TITLE },
    twitter: { ...base.twitter, title: HOME_TITLE },
  };
}

/* ───────────────────────────── small pieces ───────────────────────────── */

const last30 = (points: Point[] | undefined | null): number[] | undefined => (points && points.length > 1 ? points.slice(-30).map((p) => p[1]) : undefined);

/** Board cell of the ticker strip: name, level, change — the whole cell is a link. */
function TickerCell({ href, name, value, suffix, children }: { href: string; name: string; value: string; suffix?: string; children?: ReactNode }) {
  return (
    <Link href={href} className="block bg-surface px-3.5 py-3 transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-2">
      <p className="truncate text-xs font-medium text-sub">{name}</p>
      <p className="num mt-1 truncate text-lg font-bold tracking-tight text-ink">
        {value}
        {suffix && <span className="ml-0.5 text-xs font-medium text-muted">{suffix}</span>}
      </p>
      <div className="mt-0.5 text-xs">{children}</div>
    </Link>
  );
}

/**
 * 방향 눈금: where the trend score (−100…+100) sits between 하락 and 상승. Descriptive, not a forecast.
 * The marker color follows the Korean convention (상승 red / 하락 blue / 중립 gray).
 */
function DirectionGauge({ signal }: { signal: TrendSignal }) {
  if (!signal.enoughData) return null;
  const pos = Math.min(100, Math.max(0, (signal.score + 100) / 2));
  const color = signal.tone === "up" ? "bg-up" : signal.tone === "down" ? "bg-down" : "bg-flat";
  const scoreText = `${signal.score > 0 ? "+" : ""}${signal.score}`;
  return (
    <div className="mt-3" role="img" aria-label={`추세 점수 ${scoreText}점 (범위 -100~+100), ${signal.label}`}>
      <div className="relative h-1.5 rounded-full bg-gradient-to-r from-down-soft via-bg to-up-soft">
        <span className="absolute top-1/2 left-1/2 h-2.5 w-px -translate-y-1/2 bg-line" />
        <span className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface ${color}`} style={{ left: `${pos}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted" aria-hidden="true">
        <span>하락</span>
        <span className="num">추세 점수 {scoreText}</span>
        <span>상승</span>
      </div>
    </div>
  );
}

function SignalBadge({ signal }: { signal?: TrendSignal }) {
  if (!signal || !signal.enoughData) return null;
  return <Badge variant={signal.tone === "up" ? "up" : signal.tone === "down" ? "down" : "neutral"}>{signal.label}</Badge>;
}

interface CategoryCardProps {
  href: string;
  /** search keyword shown as the card title */
  title: string;
  /** what the number is */
  label: string;
  value?: string;
  suffix?: string;
  changePct?: number;
  changeNote?: string;
  signal?: TrendSignal;
  /** neutral chip for categories without a trend score */
  chip?: string;
  spark?: number[];
  sparkLabel?: string;
  line?: string;
}

function CategoryCard(p: CategoryCardProps) {
  return (
    <li>
      <Link
        href={p.href}
        className="card flex h-full flex-col transition-colors hover:border-brand-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-2"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold tracking-tight text-ink">{p.title}</h3>
          {p.signal?.enoughData ? <SignalBadge signal={p.signal} /> : p.chip ? <Badge>{p.chip}</Badge> : null}
        </div>
        {p.value ? (
          <>
            <div className="mt-2 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs text-muted">{p.label}</p>
                <p className="num truncate text-2xl font-bold tracking-tight text-ink">
                  {p.value}
                  {p.suffix && <span className="ml-0.5 text-sm font-medium text-muted">{p.suffix}</span>}
                </p>
                {isNum(p.changePct) && (
                  <p className="text-sm">
                    <ChangeText pct={p.changePct} />
                    {p.changeNote && <span className="ml-1.5 text-xs text-muted">{p.changeNote}</span>}
                  </p>
                )}
              </div>
              {p.spark && p.spark.length > 1 && <Sparkline values={p.spark} width={88} height={36} className="shrink-0" label={p.sparkLabel} />}
            </div>
            {p.signal && <DirectionGauge signal={p.signal} />}
            {p.line && <p className="mt-3 text-[13px] leading-5 text-sub">{p.line}</p>}
          </>
        ) : (
          <p className="mt-3 text-sm text-muted">데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</p>
        )}
        <p className="mt-auto pt-3 text-[13px] font-semibold text-brand-2">{p.title} 자세히 보기</p>
      </Link>
    </li>
  );
}

/* ───────────────────────────── data → view models ───────────────────────────── */

function categoryCards(b: BriefingBundle, caps: MarketCapData | null, trending: TrendingData | null): CategoryCardProps[] {
  const { fx, gold, crypto, stocks, btcHistory } = b;
  const sig = briefingSignals({ fx, gold, crypto, stocks, btcHistory });
  const btc = findBtc(crypto);
  const idx = (key: string) => stocks?.indices.find((i) => i.key === key);
  const kospi = idx("kospi");
  const kosdaq = idx("kosdaq");
  const spx = idx("spx");

  const goldDec = gold ? decomposeKrwChange(gold.intl.changePct, gold.usdkrw.changePct) : undefined;
  const nonStable = (crypto?.coins ?? []).filter((c) => !c.isStable && isNum(c.change24h));
  const upCount = nonStable.filter((c) => (c.change24h as number) > 0).length;
  const worldTop = caps?.world[0];
  const btcWorldRank = caps ? caps.world.findIndex((a) => a.key === "coin:bitcoin") + 1 : 0;
  const topGainer = trending?.upbitGainers[0];
  const topVolume = trending?.upbitTopVolume[0];

  return [
    {
      href: "/gold",
      title: "금시세",
      label: "순금 1돈 · 국제시세 환산",
      value: gold ? fmtKrw(gold.krwPerDon) : undefined,
      changePct: gold?.donChangePct,
      changeNote: "전일 대비",
      signal: sig.gold,
      spark: last30(gold?.donHistory),
      sparkLabel: "금 1돈 환산가 최근 30일 추이",
      line: gold && goldDec ? `국제 금 ${fmtUsd(gold.intl.price)}(${fmtPct(goldDec.asset)})에 환율 ${fmtPct(goldDec.fx)}가 더해진 결과입니다.` : undefined,
    },
    {
      href: "/exchange",
      title: "환율",
      label: "원/달러 매매기준율",
      value: fx ? fmtFxRate(fx.usd.price) : undefined,
      changePct: fx?.usd.changePct,
      changeNote: "전일 대비",
      signal: sig.usdkrw,
      spark: last30(fx?.usd.history),
      sparkLabel: "원/달러 환율 최근 30일 추이",
      line: fx ? `현찰 살 때 ${fmtFxRate(fx.usd.cashBuy)}(추정)${fx.dxy ? `, 달러인덱스 ${fmtNum(fx.dxy.price, 2)}(${fmtPct(fx.dxy.changePct)})` : ""}.` : undefined,
    },
    {
      href: "/bitcoin",
      title: "비트코인",
      label: btc?.upbitKrw ? "업비트 원화 가격" : "글로벌 시세 원화 환산",
      value: btc ? fmtKrw(btc.upbitKrw ?? btc.priceKrw) : undefined,
      changePct: btc?.change24h,
      changeNote: "24시간",
      signal: sig.btc,
      spark: btc?.sparkline7d && btc.sparkline7d.length > 1 ? btc.sparkline7d : last30(btcHistory),
      sparkLabel: "비트코인 최근 7일 추이",
      line: btc
        ? [isNum(btc.kimchiPct) ? `김치프리미엄 ${fmtPct(btc.kimchiPct)}` : "", crypto?.fearGreed ? `공포탐욕지수 ${fmtNum(crypto.fearGreed.value)}(${crypto.fearGreed.labelKo})` : ""].filter(Boolean).join(", ") + "."
        : undefined,
    },
    {
      href: "/crypto",
      title: "코인",
      label: "코인 전체 시가총액",
      value: crypto ? fmtKrwUnit(crypto.global.totalMcapUsd * crypto.usdkrw, 0) : undefined,
      changePct: crypto?.global.mcapChange24h,
      changeNote: "24시간",
      chip: nonStable.length ? `상승 ${upCount} / ${nonStable.length}` : undefined,
      spark: last30(crypto?.fearGreed?.history),
      sparkLabel: "공포탐욕지수 최근 30일 추이",
      line: crypto
        ? `시총 상위 ${nonStable.length}개(스테이블코인 제외) 중 ${upCount}개가 24시간 기준 상승, 비트코인 도미넌스 ${fmtNum(crypto.global.btcDominance, 1)}%.`
        : undefined,
    },
    {
      href: "/stocks",
      title: "주식",
      label: "코스피",
      value: kospi ? fmtNum(kospi.price, 2) : undefined,
      changePct: kospi?.changePct,
      changeNote: "전일 대비",
      signal: sig.kospi,
      spark: last30(kospi?.history),
      sparkLabel: "코스피 최근 30일 추이",
      line:
        [kosdaq ? `코스닥 ${fmtNum(kosdaq.price, 2)}(${fmtPct(kosdaq.changePct)})` : "", spx ? `S&P 500 ${fmtNum(spx.price, 2)}(${fmtPct(spx.changePct)})` : ""].filter(Boolean).join(", ") || undefined,
    },
    {
      href: "/market-cap",
      title: "시총순위",
      label: worldTop ? `세계 자산 1위 · ${worldTop.name}${worldTop.estimated ? " (추정)" : ""}` : "세계 자산 1위",
      // 경 단위는 소수 한 자리까지 (0자리면 "4경원"처럼 지나치게 뭉뚱그려진다)
      value: worldTop ? fmtKrwUnit(worldTop.marketCapKrw, worldTop.marketCapKrw >= 1e16 ? 1 : 0) : undefined,
      changePct: worldTop?.changePct,
      changeNote: "가격 등락",
      chip: caps ? `자산 ${caps.world.length}개 비교` : undefined,
      line: caps
        ? [btcWorldRank > 0 ? `비트코인은 세계 자산 ${btcWorldRank}위` : "", caps.kr[0] ? `국내 1위 ${caps.kr[0].name} ${fmtKrwUnit(caps.kr[0].marketCapKrw, 0)}(추정)` : ""].filter(Boolean).join(", ") + "."
        : undefined,
    },
    {
      href: "/trending",
      title: "급등·핫",
      label: topGainer ? `업비트 등락률 1위 · ${topGainer.nameKo}` : "업비트 등락률 1위",
      value: topGainer ? fmtKrw(topGainer.price) : undefined,
      changePct: topGainer?.changePct,
      changeNote: "전일 대비",
      chip: "거래대금 10억원 이상",
      line: topVolume ? `업비트 거래대금 1위는 ${topVolume.nameKo}(24시간 ${fmtKrwUnit(topVolume.volumeKrw24h, 0)})입니다. 순위는 데이터 표시이며 권유가 아닙니다.` : undefined,
    },
  ];
}

interface HotRow {
  key: string;
  href: string;
  name: string;
  sub: string;
  market: string;
  price: string;
  changePct: number;
  reason: string;
  warning?: boolean;
}

/** Up to 3 Upbit gainers + 2 US gainers (fills from the other list when one is short), ordered by change. */
function hotTop5(t: TrendingData | null): HotRow[] {
  if (!t) return [];
  const coins: HotRow[] = t.upbitGainers.map((c) => ({
    key: `upbit:${c.market}`,
    href: c.coinId ? `/crypto/${c.coinId}` : "/trending",
    name: c.nameKo,
    sub: c.symbol,
    market: "업비트",
    price: fmtKrw(c.price),
    changePct: c.changePct,
    reason: `24시간 거래대금 ${fmtKrwUnit(c.volumeKrw24h, 0)}`,
    warning: c.warning,
  }));
  const us: HotRow[] = t.usGainers.map((s) => ({
    key: `us:${s.symbol}`,
    href: "/trending",
    name: s.name,
    sub: s.symbol,
    market: "미국 주식",
    price: fmtUsd(s.price),
    changePct: s.changePct,
    reason: isNum(s.volume) ? `거래량 ${fmtKoUnit(s.volume, 1)}주` : isNum(s.marketCapKrw) ? `시가총액 ${fmtKrwUnit(s.marketCapKrw, 0)}` : "미국 정규장 기준",
  }));
  const nUs = Math.min(us.length, Math.max(2, 5 - coins.length));
  const nCoins = Math.min(coins.length, 5 - nUs);
  return [...coins.slice(0, nCoins), ...us.slice(0, nUs)].sort((a, b) => b.changePct - a.changePct);
}

function watchQuotes(b: BriefingBundle, analyses: ChartAnalysis[]): Record<string, { price: string; changePct?: number }> {
  const q: Record<string, { price: string; changePct?: number }> = {};
  // saved chart analyses (WatchButton id "analysis:<asset>") show today's structure label
  for (const a of analyses) if (!a.insufficient) q[`analysis:${a.meta.id}`] = { price: `${a.bias.label} ${scoreText(a.bias.score)}` };
  if (b.gold) q.gold = { price: `${fmtKrw(b.gold.krwPerDon)}/돈`, changePct: b.gold.donChangePct };
  for (const r of b.fx?.rates ?? []) q[`fx:${r.def.slug}`] = { price: fmtFxRate(r.price), changePct: r.changePct };
  for (const c of b.crypto?.coins ?? []) q[`coin:${c.id}`] = { price: fmtKrw(c.upbitKrw ?? c.priceKrw), changePct: c.change24h };
  for (const i of b.stocks?.indices ?? []) q[`index:${i.key}`] = { price: fmtNum(i.price, 2), changePct: i.changePct };
  for (const s of b.stocks?.kr ?? []) q[`stock:${s.key}`] = { price: fmtKrw(s.price), changePct: s.changePct };
  for (const s of b.stocks?.us ?? []) q[`stock:${s.symbol}`] = { price: fmtUsd(s.price), changePct: s.changePct };
  return q;
}

function homeFaq(status: DataStatus[], asOf: number): FaqItem[] {
  const sources = Array.from(new Set(status.flatMap((s) => s.source.split(" · ")).filter((s) => s && s !== "-")));
  return [
    {
      q: `${SITE.name}에서는 무엇을 볼 수 있나요?`,
      a: `금시세(1돈 환산가), 원/달러를 비롯한 주요 통화 환율, 비트코인과 시가총액 상위 코인, 국내외 주가지수, 세계 자산 시가총액 순위, 등락률·거래대금 상위 종목을 한곳에서 볼 수 있습니다.\n각 페이지는 가격과 함께 무엇이 가격을 움직였는지(예: 금값 변동을 국제 금 가격과 환율로 나눈 값), 지금 추세가 어느 쪽인지(추세 진단 점수), 환전·금 매매·코인 보유자에게 얼마의 차이가 나는지를 숫자로 보여 줍니다.`,
    },
    {
      q: "시세는 얼마나 자주 갱신되나요?",
      a: `페이지는 약 1분 간격으로 새 데이터를 받아 다시 만들어집니다. 다만 데이터 제공처에 따라 시세 자체가 지연될 수 있습니다. 주가지수와 환율은 수 분에서 수십 분 늦을 수 있고, 일부 통화 환율은 하루 한 번 갱신되며, 휴장일에는 마지막 종가가 표시됩니다.${asOf > 0 ? `\n지금 보고 있는 화면의 데이터 기준 시각은 ${fmtKstDateTime(asOf)}(KST)입니다. 각 페이지 하단에서도 기준 시각을 확인할 수 있습니다.` : ""}`,
    },
    {
      q: "데이터 출처는 어디인가요?",
      a: `${sources.length ? `현재 화면은 ${sources.join(", ")}의 공개 데이터를 사용합니다. ` : ""}국제 금·환율·주가지수는 해외 시세 제공처, 코인은 글로벌 시세 집계와 업비트 원화 마켓, 공포탐욕지수는 Alternative.me 값을 씁니다.\n금 1돈 가격은 국제 금 시세를 환율로 환산한 값이고, 은행 현찰 환율·금 소매가·국내 기업 시가총액은 계산식에 따른 추정치여서 화면에 '추정'으로 표시합니다. 실제 거래 가격과 다를 수 있습니다.`,
    },
    {
      q: "추세 점수는 무엇을 뜻하나요?",
      a: `추세 점수는 -100에서 +100 사이의 값으로, 현재 가격이 자신의 과거 평균과 비교해 어느 쪽에 있는지를 요약합니다. 20일 이동평균 대비 위치(25%), 60일 이동평균 대비(25%), 200일 이동평균 대비(20%), 최근 20거래일 수익률(15%), 이동평균 배열(15%)을 변동성에 맞춰 합산합니다.\n+50 이상은 '강한 상승 추세', +20 이상은 '상승 우위', -20 초과 +20 미만은 '중립·횡보', -20 이하는 '하락 우위', -50 이하는 '강한 하락 추세'로 표시합니다. 지금까지의 흐름을 설명하는 지표이며 앞으로의 가격을 예측하지 않습니다.`,
    },
    {
      q: "여기 나온 내용을 투자 조언으로 봐도 되나요?",
      a: `아니요. ${SITE.name}은 공개 데이터를 규칙에 따라 자동으로 가공해 보여 주는 정보 서비스이며, 특정 자산의 매수·매도를 권유하지 않고 개별 상담도 제공하지 않습니다. 자동 생성된 해설에는 오류가 있을 수 있으니 거래 전에는 실제 거래처의 가격과 조건을 확인해 주세요.`,
    },
  ];
}

/* ───────────────────────────── page ───────────────────────────── */

export default async function Home() {
  const [bundle, caps, trending, analyses] = await Promise.all([loadBriefing(), getMarketCapData(), getTrendingData(), getAllChartAnalyses()]);
  const btcAnalysis = analyses.find((a) => a.meta.id === "bitcoin");
  const chipAnalyses = analyses.filter((a) => a.meta.id !== "bitcoin" && !a.insufficient).slice(0, 4);
  const { fx, gold, crypto, stocks, briefing } = bundle;
  const btc = findBtc(crypto);
  const idx = (key: string) => stocks?.indices.find((i) => i.key === key);
  const kospi = idx("kospi");
  const spx = idx("spx");
  const fg = crypto?.fearGreed;
  const fgPrev = fg && fg.history.length > 1 ? fg.history[fg.history.length - 2][1] : undefined;
  const fgDelta = fg && isNum(fgPrev) ? fg.value - fgPrev : undefined;

  const statuses = [fx?.status, gold?.status, crypto?.status, stocks?.status].filter((s): s is DataStatus => Boolean(s));
  const pageStatus: DataStatus | undefined = statuses.length
    ? {
        source: Array.from(new Set(statuses.flatMap((s) => s.source.split(" · ")).filter((s) => s && s !== "-"))).join(" · ") || "-",
        fetchedAt: briefing.date,
        stale: statuses.some((s) => s.stale),
      }
    : undefined;

  // Direct-answer sentence for searchers and AI summaries: the four numbers people ask for, with the data time.
  const leadParts = [
    fx ? `원/달러 환율은 ${fmtFxRate(fx.usd.price)}` : "",
    gold ? `금 1돈은 ${fmtKrw(gold.krwPerDon)}` : "",
    btc ? `비트코인은 ${fmtKrw(btc.upbitKrw ?? btc.priceKrw)}` : "",
    kospi ? `코스피는 ${fmtNum(kospi.price, 2)}` : "",
  ].filter(Boolean);
  const lead = leadParts.length ? `${briefing.date > 0 ? `${fmtKstDateTime(briefing.date)} 기준 ` : ""}${leadParts.join(", ")}입니다.` : "";

  const cards = categoryCards(bundle, caps, trending);
  const hot = hotTop5(trending);
  const anyTicker = Boolean(fx || gold || btc || kospi || spx || fg);

  return (
    <div className="space-y-6 sm:space-y-8">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">오늘의 시세와 방향</h1>
        {lead && <p className="num mt-1.5 max-w-3xl text-[15px] leading-6 text-sub">{lead}</p>}
        <p className="mt-1 max-w-3xl text-[15px] leading-6 font-semibold text-ink">{briefing.headline}</p>

        {anyTicker ? (
          <nav aria-label="주요 시세" className="mt-4 overflow-hidden rounded-2xl border border-line bg-line shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
            <ul className="grid grid-cols-2 gap-px sm:grid-cols-3 lg:grid-cols-6">
              {fx && (
                <li>
                  <TickerCell href="/exchange" name="원/달러" value={fmtFxRate(fx.usd.price)}>
                    <ChangeText pct={fx.usd.changePct} />
                  </TickerCell>
                </li>
              )}
              {gold && (
                <li>
                  <TickerCell href="/gold" name="금 1돈" value={fmtKrw(gold.krwPerDon)}>
                    <ChangeText pct={gold.donChangePct} />
                  </TickerCell>
                </li>
              )}
              {btc && (
                <li>
                  <TickerCell href="/bitcoin" name={btc.upbitKrw ? "비트코인 (업비트)" : "비트코인"} value={fmtKrw(btc.upbitKrw ?? btc.priceKrw)}>
                    <ChangeText pct={btc.change24h} />
                  </TickerCell>
                </li>
              )}
              {kospi && (
                <li>
                  <TickerCell href="/stocks" name="코스피" value={fmtNum(kospi.price, 2)}>
                    <ChangeText pct={kospi.changePct} />
                  </TickerCell>
                </li>
              )}
              {spx && (
                <li>
                  <TickerCell href="/stocks" name="S&P 500" value={fmtNum(spx.price, 2)}>
                    <ChangeText pct={spx.changePct} />
                  </TickerCell>
                </li>
              )}
              {fg && (
                <li>
                  <TickerCell href="/bitcoin" name="공포탐욕지수" value={fmtNum(fg.value)} suffix={fg.labelKo}>
                    {isNum(fgDelta) ? (
                      <span className="text-muted">
                        전일 대비{" "}
                        <span className={`num font-semibold ${toneClass(toneOf(fgDelta, 0.5))}`}>
                          {arrowOf(Math.abs(fgDelta) < 0.5 ? 0 : fgDelta)} {fmtNum(Math.abs(fgDelta))}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted">0~100, 낮을수록 공포</span>
                    )}
                  </TickerCell>
                </li>
              )}
            </ul>
          </nav>
        ) : (
          <p className="card mt-4 text-sm text-sub">시세 데이터를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>
        )}
        <DataStatusNote status={pageStatus} className="mt-2" />
      </header>

      <WatchlistBar
        quotes={watchQuotes(bundle, analyses)}
        suggestions={[
          { id: "fx:usd", label: "달러 환율", href: "/exchange/usd" },
          { id: "gold", label: "금시세", href: "/gold" },
          { id: "coin:bitcoin", label: "비트코인", href: "/bitcoin" },
          { id: "index:kospi", label: "코스피", href: "/stocks" },
        ]}
      />

      <div>
        <SummaryLines lines={briefing.summary} title="오늘의 3줄 요약" asOf={briefing.date} />
        <p className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-xs text-muted">
          <span>시세 데이터로 자동 작성한 요약이어서 오류가 있을 수 있습니다.</span>
          <Link href="/briefing" className="link inline-flex min-h-11 items-center text-[13px] font-semibold">
            환율·금·코인·증시 브리핑 전체 보기
          </Link>
        </p>
      </div>

      {btcAnalysis && (
        <Section
          id="chart-analysis"
          title="오늘의 차트 분석"
          subtitle={`지지선·저항선과 ICT 구조로 본 상승·하락 우위${btcAnalysis.asOf ? ` · ${monthDay(btcAnalysis.asOf)} 일봉 기준` : ""}`}
          action={
            <Link href="/analysis" className="link inline-flex min-h-11 items-center font-semibold">
              전체 보기
            </Link>
          }
        >
          <div className="grid gap-4 lg:grid-cols-3">
            <ChartAnalysisShow
              analysis={btcAnalysis}
              compact
              className="lg:col-span-2"
              footer={
                <Link href="/analysis/bitcoin" className="link inline-flex min-h-11 items-center text-sm font-semibold">
                  비트코인 지지선·저항선 전체 분석 보기 →
                </Link>
              }
            />
            <div className="space-y-2">
              <p className="px-1 text-sm font-semibold text-ink">다른 자산의 오늘 구조</p>
              <ul className="space-y-2">
                {chipAnalyses.map((a) => (
                  <li key={a.meta.id}>
                    <BiasChip analysis={a} />
                  </li>
                ))}
              </ul>
              <Link href="/analysis" className="link inline-flex min-h-11 items-center px-1 text-sm font-semibold">
                9개 자산 차트 분석 모두 보기 →
              </Link>
              <p className="px-1 text-xs leading-5 text-muted">일봉 종가로 계산한 구조 진단이며 매매 권유가 아닙니다. 매일 새 일봉이 확정되면 다시 그립니다.</p>
            </div>
          </div>
        </Section>
      )}

      <AdSlot slot="top" />

      <Section id="markets" title="자산별 시세와 추세 진단" subtitle="가격과 등락, 그리고 지금 추세가 어느 쪽인지">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => (
            <CategoryCard key={c.href} {...c} />
          ))}
        </ul>
        <p className="mt-2 px-1 text-xs leading-5 text-muted">
          추세 점수(-100~+100)는 이동평균과 최근 수익률로 계산한 현재 흐름의 요약입니다. 예측이나 투자 권유가 아니며, &lsquo;추정&rsquo; 표시 값은 실제 거래 가격과 다를 수 있습니다.
        </p>
      </Section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Section
          id="hot"
          className="lg:col-span-2"
          title="지금 핫한 TOP 5"
          subtitle="업비트(거래대금 10억원 이상)와 미국 주식의 등락률 상위"
          action={
            <Link href="/trending" className="link inline-flex min-h-11 items-center font-semibold">
              전체 순위
            </Link>
          }
        >
          {hot.length ? (
            <div className="card p-0 sm:p-0">
              <ol className="divide-y divide-line/70">
                {hot.map((h, i) => (
                  <li key={h.key}>
                    <Link href={h.href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-bg sm:px-5">
                      <span className="num w-4 shrink-0 text-center text-sm font-bold text-muted">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          <span className="truncate text-sm font-semibold text-ink">{h.name}</span>
                          <span className="text-[11px] text-muted">{h.sub}</span>
                          <Badge>{h.market}</Badge>
                          {h.warning && <Badge variant="warn">유의종목</Badge>}
                        </span>
                        <span className="num mt-0.5 block truncate text-xs text-muted">{h.reason}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="num block text-sm font-semibold text-ink">{h.price}</span>
                        <PctText pct={h.changePct} className="text-sm font-semibold" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <p className="card text-sm text-sub">등락률 순위 데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</p>
          )}
          <p className="mt-2 px-1 text-xs leading-5 text-muted">
            등락률과 거래대금 숫자만 표시합니다. 급등한 종목은 하루 변동 폭이 크고 반대 방향으로도 빠르게 움직일 수 있으며, 순위에 올랐다는 사실이 매수·매도 권유를 뜻하지 않습니다.
          </p>
        </Section>

        <div className="space-y-6">
          <UpcomingEvents limit={4} />
          <SubscribeBox source="home" />
        </div>
      </div>

      <Section
        id="tools"
        title="자주 쓰는 계산기·도구"
        subtitle="물타기·복리·배당부터 과거 시세 조회까지"
        action={
          <Link href="/calculators" className="link inline-flex min-h-11 items-center font-semibold">
            전체 계산기
          </Link>
        }
      >
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {HOME_TOOLS.map((t) => (
            <li key={t.href}>
              <Link
                href={t.href}
                className="flex h-full min-h-11 flex-col justify-center rounded-xl border border-line bg-surface px-3 py-2.5 transition-colors hover:border-brand-2/40 hover:bg-bg"
              >
                <span className="text-sm font-semibold text-ink">{t.label}</span>
                {t.desc && <span className="mt-0.5 line-clamp-1 text-xs text-muted">{t.desc}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <AnalogsPanel asset="btc" assetName="비트코인" />

      <AdSlot slot="middle" />

      <Faq items={homeFaq(statuses, briefing.date)} />

      <RelatedLinks current="/" title="시세 바로가기" />

      <Disclaimer extra="금 소매가·은행 현찰 환율·국내 기업 시가총액은 계산식에 따른 추정치입니다. 요약과 해설은 규칙 기반으로 자동 생성되어 오류가 있을 수 있습니다." />
    </div>
  );
}
