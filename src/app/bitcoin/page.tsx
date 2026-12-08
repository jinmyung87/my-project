import type { Metadata } from "next";
import { ChartAnalysisEmbed } from "@/components/analysis/ChartAnalysisEmbed";
import Link from "next/link";
import { getCoinDetail, getCryptoData, getFxData, getLongHistory } from "@/lib/data/market";
import { buildBitcoinContent, HALVING, range24hUsd } from "@/lib/analysis/content/crypto";
import { rangeOverDays } from "@/lib/analysis/series";
import { fmtKrw, fmtKrwUnit, fmtKstDate, fmtNum, fmtPct, fmtUsd, fmtUsdUnit, isNum, toneClass, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { Toc } from "@/components/ui/Toc";
import { Callout } from "@/components/ui/Callout";
import { Badge } from "@/components/ui/Badge";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { PriceHero, type HeroSub } from "@/components/market/PriceHero";
import { PriceChart } from "@/components/market/PriceChart";
import { SignalCard } from "@/components/market/SignalCard";
import { StatGrid, type StatItem } from "@/components/market/StatGrid";
import { InsightList } from "@/components/market/InsightList";
import { ImpactCards } from "@/components/market/ImpactCards";
import { MiniQuote } from "@/components/market/MiniQuote";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { PctText } from "@/components/market/ChangeText";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { AnalogsPanel } from "@/components/premium/AnalogsPanel";
import { CoinQtyLinks } from "@/components/market/CoinQtyLinks";
import { WatchButton } from "@/components/retention/WatchButton";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { KimchiCalculator } from "@/components/tools/KimchiCalculator";
import { ReturnCalculator } from "@/components/tools/ReturnCalculator";
import { toKimchiCoins } from "@/components/tools/calc";
import { FearGreedGauge } from "./FearGreedGauge";

const TITLE = "비트코인 시세 오늘 — 원화·달러 가격, 김치프리미엄, 공포탐욕지수";
const KEYWORDS = ["비트코인 시세", "비트코인 가격", "비트코인 전망", "비트코인 김프", "김치프리미엄", "공포탐욕지수", "비트코인 반감기", "BTC 시세"];

export async function generateMetadata(): Promise<Metadata> {
  const crypto = await getCryptoData();
  const btc = crypto?.coins.find((c) => c.id === "bitcoin");
  const bits: string[] = [];
  if (crypto && btc) {
    const price = btc.upbitKrw ?? btc.priceKrw;
    bits.push(`${fmtKstDate(crypto.status.fetchedAt)} 기준 비트코인 ${fmtKrw(price)}(${fmtUsd(btc.priceUsd)}${isNum(btc.change24h) ? `, 24시간 ${fmtPct(btc.change24h)}` : ""})`);
    if (isNum(btc.kimchiPct)) bits.push(`김치프리미엄 ${fmtPct(btc.kimchiPct)}`);
    if (crypto.fearGreed) bits.push(`공포탐욕지수 ${fmtNum(crypto.fearGreed.value)}(${crypto.fearGreed.labelKo})`);
  }
  const lead = bits.length ? `${bits.join(", ")}. ` : "";
  return pageMetadata({
    title: TITLE,
    description: `${lead}업비트 원화·달러 가격과 김프, 도미넌스, 반감기 일정, 추세 진단을 한 화면에서 확인하세요.`,
    path: "/bitcoin",
    keywords: KEYWORDS,
    ogImage: false, // M8 owns src/app/bitcoin/opengraph-image.tsx
  });
}

function DecompRow({ label, value, max, strong = false }: { label: string; value: number; max: number; strong?: boolean }) {
  const tone = toneOf(value);
  const width = max > 0 ? Math.min(100, (Math.abs(value) / max) * 100) : 0;
  const bar = tone === "up" ? "bg-up" : tone === "down" ? "bg-down" : "bg-flat";
  return (
    <li className="grid grid-cols-[minmax(0,7.5rem)_1fr_4.5rem] items-center gap-2 py-1.5 text-sm">
      <span className={strong ? "font-semibold text-ink" : "text-sub"}>{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-bg" aria-hidden="true">
        <span className={`block h-full rounded-full ${bar}`} style={{ width: `${width}%` }} />
      </span>
      <span className={`num text-right font-semibold ${toneClass(tone)}`}>
        {fmtPct(value)}
        {strong ? "" : "p"}
      </span>
    </li>
  );
}

export default async function BitcoinPage() {
  const [crypto, detail, long, fx] = await Promise.all([getCryptoData(), getCoinDetail("bitcoin"), getLongHistory("btc"), getFxData()]);
  const krwHistory = detail?.krwHistory ?? null;
  const longPoints = long?.points ?? [];
  const content = buildBitcoinContent({ crypto, krwHistory, longUsd: longPoints, fxChangePct: fx?.usd.changePct });
  const { btc, signal, halving, decomposition: dec } = content;
  const fg = crypto?.fearGreed;
  const status = detail?.status ?? crypto?.status;
  const asOf = crypto?.status.fetchedAt;
  const range52: { high?: number; low?: number } = longPoints.length > 30 ? rangeOverDays(longPoints, 365) : {};
  const decMax = dec ? Math.max(Math.abs(dec.total), Math.abs(dec.usd), Math.abs(dec.fx), Math.abs(dec.residual)) : 0;
  const upTicker = crypto?.upbit.find((t) => t.market === "KRW-BTC");
  const kimchiCoins = crypto ? toKimchiCoins(crypto.coins) : [];
  const peers = crypto ? crypto.coins.filter((c) => !c.isStable && c.id !== btc?.id).slice(0, 6) : [];

  const subs: HeroSub[] = [];
  if (crypto && btc) {
    subs.push({ label: "달러 가격 (24시간)", value: fmtUsd(btc.priceUsd), pct: btc.change24h });
    subs.push({
      label: "김치프리미엄",
      value: isNum(btc.kimchiPct) ? <PctText pct={btc.kimchiPct} /> : "-",
    });
    subs.push({ label: "공포탐욕지수", value: fg ? `${fmtNum(fg.value)} · ${fg.labelKo}` : "-" });
    subs.push({ label: "BTC 도미넌스", value: `${fmtNum(crypto.global.btcDominance, 1)}%` });
  }

  const stats: StatItem[] = [];
  if (crypto && btc) {
    if (isNum(btc.athUsd)) stats.push({ label: "역대 최고가 (USD)", value: fmtUsd(btc.athUsd), sub: isNum(btc.athChangePct) ? `현재 ${fmtPct(btc.athChangePct)}` : undefined });
    if (isNum(range52.high)) stats.push({ label: "52주 최고 (USD)", value: fmtUsd(range52.high), sub: `현재 ${fmtPct((btc.priceUsd / range52.high - 1) * 100)}` });
    if (isNum(range52.low)) stats.push({ label: "52주 최저 (USD)", value: fmtUsd(range52.low), sub: `현재 ${fmtPct((btc.priceUsd / range52.low - 1) * 100)}` });
    if (isNum(upTicker?.high52) && isNum(upTicker?.low52)) stats.push({ label: "52주 최고 (업비트)", value: fmtKrw(upTicker?.high52), sub: `최저 ${fmtKrw(upTicker?.low52)}` });
    stats.push({ label: "시가총액", value: fmtKrwUnit(btc.marketCapUsd * crypto.usdkrw, 0), sub: fmtUsdUnit(btc.marketCapUsd) });
    stats.push({ label: "24시간 거래대금", value: fmtKrwUnit(btc.volumeUsd * crypto.usdkrw, 1), sub: fmtUsdUnit(btc.volumeUsd) });
    if (isNum(btc.circulatingSupply)) stats.push({ label: "공급량", value: `${fmtNum(btc.circulatingSupply)} BTC`, sub: `최대 ${fmtNum(HALVING.maxSupply)} BTC` });
    const r24 = range24hUsd(btc);
    if (r24) stats.push({ label: "24시간 고가 (USD)", value: fmtUsd(r24.high), sub: `저가 ${fmtUsd(r24.low)}` });
  }

  const toc = [
    { id: "chart", label: "차트" },
    { id: "signal", label: "추세 진단" },
    { id: "why", label: "원화 가격 분해" },
    { id: "fear-greed", label: "공포탐욕지수" },
    { id: "kimchi", label: "김치프리미엄" },
    { id: "impact", label: "내게 미치는 영향" },
    { id: "calculator", label: "김프 계산기" },
    { id: "halving", label: "반감기" },
    { id: "faq", label: "FAQ" },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "비트코인 시세", href: "/bitcoin" }]} />

      <PriceHero
        title="비트코인 시세"
        kicker={content.priceSource === "upbit" ? "업비트 원화마켓 기준 · 약 1분 간격 갱신" : content.priceSource === "global" ? "글로벌 시세 × 원/달러 환율 환산" : "BTC"}
        priceLabel={content.priceSource ? "비트코인 1 BTC" : undefined}
        price={content.priceKrw}
        changePct={content.upbitChangePct}
        subs={subs}
        status={status}
      >
        <WatchButton item={{ id: "coin:bitcoin", label: "비트코인", href: "/bitcoin" }} className="mt-3" />
      </PriceHero>

      {!btc && (
        <Callout tone="warn" title="비트코인 시세 데이터를 불러오지 못했습니다">
          시세 공급원의 응답이 지연되고 있습니다. 잠시 후 새로 고침해 주세요. 아래 용어 설명과 반감기 정보는 그대로 볼 수 있습니다.
        </Callout>
      )}

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={asOf} />
      <Toc items={toc} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="chart" title="비트코인 차트" subtitle="업비트 원화 일봉과 10년 달러 가격">
            <div className="space-y-4">
              {krwHistory && krwHistory.length > 1 ? (
                <div className="card">
                  <PriceChart points={krwHistory} currency="KRW" title="비트코인 원화 가격 (업비트)" defaultRange="3M" />
                </div>
              ) : (
                <Callout tone="info" title="업비트 원화 차트를 불러오지 못했습니다">
                  원화 일봉 데이터가 준비되면 자동으로 표시됩니다. 아래 달러 차트로 장기 흐름을 확인할 수 있습니다.
                </Callout>
              )}
              <div id="chart-long" className="card scroll-mt-20">
                {longPoints.length > 1 ? (
                  <>
                    <PriceChart points={longPoints} currency="USD" title="비트코인 달러 가격 (10년)" ranges={["1Y", "3Y", "5Y", "ALL"]} defaultRange="1Y" />
                    <DataStatusNote status={long?.status} className="mt-2" />
                  </>
                ) : (
                  <p className="text-sm text-muted">10년 달러 가격 데이터를 불러오지 못했습니다.</p>
                )}
              </div>
            </div>
          </Section>

          <ChartAnalysisEmbed id="bitcoin" />

          <Section id="signal" title="비트코인 추세 진단" subtitle="10년 달러 일봉 기준 · 예측이 아닌 현재 상태 요약">
            <SignalCard signal={signal} />
          </Section>

          {stats.length > 0 && (
            <Section id="stats" title="주요 지표">
              <StatGrid items={stats} cols={4} />
            </Section>
          )}

          <Section id="why" title="원화 가격 변화 분해" subtitle="오늘 업비트 가격이 움직인 몫을 달러 가격 · 환율 · 기타로 나눴습니다">
            {dec ? (
              <div className="card">
                <ul>
                  <DecompRow label="업비트 원화 가격" value={dec.total} max={decMax} strong />
                  <DecompRow label="달러 가격 효과" value={dec.usd} max={decMax} />
                  <DecompRow label="환율 효과" value={dec.fx} max={decMax} />
                  <DecompRow label="김프·시차 등 기타" value={dec.residual} max={decMax} />
                </ul>
                <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs leading-5 text-muted">
                  <Badge variant="warn">근사</Badge>
                  업비트 등락률은 전일 종가(오전 9시) 대비, 달러 가격은 최근 24시간, 환율은 전일 대비로 집계 구간이 서로 달라 합계가 정확히 맞지 않습니다. 차이는
                  &lsquo;기타&rsquo;에 포함했습니다.
                </p>
              </div>
            ) : (
              <Callout tone="info" title="지금은 분해를 계산할 수 없습니다">
                업비트 등락률, 달러 가격 등락률, 원/달러 환율 등락률이 모두 있어야 계산합니다. 데이터가 준비되면 자동으로 표시됩니다.
              </Callout>
            )}
          </Section>

          <Section id="fear-greed" title="공포탐욕지수" subtitle="암호화폐 시장 심리 0~100">
            <FearGreedGauge fearGreed={fg} />
          </Section>

          <Section id="kimchi" title="김치프리미엄 — 두 가지 방법으로 재기" subtitle="국내 가격이 해외보다 얼마나 비싼지">
            <div className="card space-y-4">
              {crypto && btc ? (
                <StatGrid
                  cols={2}
                  items={[
                    {
                      label: "① 비트코인 기준 김프",
                      value: isNum(btc.kimchiPct) ? <PctText pct={btc.kimchiPct} /> : "-",
                      sub: isNum(btc.upbitKrw) ? `업비트 ${fmtKrw(btc.upbitKrw)} ÷ 해외 환산 ${fmtKrw(btc.priceKrw)}` : "업비트 시세 없음",
                    },
                    {
                      label: "② 테더(USDT) 기준 프리미엄",
                      value: isNum(content.usdtPremiumPct) ? <PctText pct={content.usdtPremiumPct} /> : "-",
                      sub: isNum(crypto.usdtKrw) ? `업비트 USDT ${fmtKrw(crypto.usdtKrw)} ÷ 매매기준율 ${fmtNum(crypto.usdkrw, 1)}원` : "업비트 USDT 시세 없음",
                    },
                  ]}
                />
              ) : (
                <p className="text-sm text-muted">김치프리미엄을 계산할 시세 데이터를 불러오지 못했습니다.</p>
              )}
              <div className="prose-ko space-y-2 text-sm">
                <p>
                  <strong className="text-ink">① 비트코인 기준</strong>은 업비트 비트코인 가격을 &lsquo;달러 가격 × 원/달러 매매기준율&rsquo;로 나눈 값입니다. 가장 널리 쓰는
                  방식이지만 두 시세의 집계 시점이 조금만 달라도 값이 흔들립니다.
                </p>
                <p>
                  <strong className="text-ink">② 테더 기준</strong>은 1달러에 고정된 스테이블코인 USDT의 업비트 원화 가격을 매매기준율과 비교합니다. 코인 가격 변동의 영향을
                  받지 않아 &lsquo;코인 시장에서 통용되는 환율&rsquo;이 은행 환율과 얼마나 다른지를 보여 줍니다.
                </p>
                <p>두 값은 보통 비슷하게 움직이며, 차이가 크게 벌어지면 특정 코인의 입출금 상황이나 시세 반영 시차가 원인일 수 있습니다.</p>
              </div>
            </div>
          </Section>

          <InsightList insights={content.insights} title="비트코인 시장 해설" />
          <ImpactCards impacts={content.impacts} />

          {crypto && kimchiCoins.length > 0 && (
            <Section id="calculator" title="김프 계산기" subtitle="업비트에서 사면 해외 시세보다 얼마를 더(덜) 내는지">
              <KimchiCalculator coins={kimchiCoins} defaultSymbol="BTC" asOf={crypto.status.fetchedAt} />
            </Section>
          )}

          {crypto && btc && isNum(content.priceKrw) && (
            <Section id="return-calculator" title="비트코인 수익률 계산기" subtitle="내 평균 매수가 기준 평가손익">
              <ReturnCalculator currentPrice={content.priceKrw} currency="KRW" label="비트코인" unitLabel="BTC" asOf={crypto.status.fetchedAt} />
            </Section>
          )}

          <Section id="halving" title="비트코인 반감기" subtitle="채굴 보상이 절반으로 줄어드는 일정">
            <div className="card">
              <div className="flex flex-wrap items-baseline gap-2">
                <p className="text-xl font-extrabold tracking-tight text-ink">다음 반감기 {halving.etaLabel}</p>
                <Badge variant="warn">추정</Badge>
              </div>
              <p className="mt-1 text-sm text-sub">
                블록 {fmtNum(HALVING.nextBlock)}에서 채굴 보상이 {HALVING.rewardNow} BTC → {HALVING.rewardNext} BTC로 줄어듭니다.
              </p>
              {halving.estimated && isNum(halving.progressPct) && (
                <>
                  <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-bg" role="img" aria-label={`현재 반감기 주기 진행률 ${fmtNum(halving.progressPct, 1)}%`}>
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, halving.progressPct)}%` }} />
                  </div>
                  <div className="mt-3">
                    <StatGrid
                      cols={4}
                      items={[
                        { label: "주기 진행률", value: `${fmtNum(halving.progressPct, 1)}%` },
                        { label: "현재 블록 높이", value: `약 ${fmtNum(halving.estHeight)}` },
                        { label: "남은 블록", value: `약 ${fmtNum(halving.blocksLeft)}` },
                        { label: "남은 기간", value: `약 ${fmtNum(halving.daysLeft)}일` },
                      ]}
                    />
                  </div>
                </>
              )}
              <p className="mt-3 text-xs leading-5 text-muted">
                현재 블록 높이는 발행량에서 역산한 값(블록 {fmtNum(HALVING.lastBlock)} 이후 블록당 {HALVING.rewardNow} BTC)이고, 남은 기간은 블록 간격을 평균
                {` ${HALVING.blockMinutes}`}분으로 가정한 추정입니다. 실제 날짜는 채굴 속도에 따라 몇 주 차이 날 수 있습니다. 반감기가 가격을 어느 방향으로 움직일지는 정해져
                있지 않습니다.
              </p>
            </div>
          </Section>

          <AnalogsPanel asset="btc" assetName="비트코인" />
          <CoinQtyLinks coinId="bitcoin" />
          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-6">
          {peers.length > 0 && (
            <Section title="주요 코인 시세" action={<Link href="/crypto" className="link">전체 순위</Link>}>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
                {peers.map((c) => (
                  <MiniQuote
                    key={c.id}
                    name={c.nameKo}
                    sub={c.symbol}
                    href={`/crypto/${c.id}`}
                    price={c.upbitKrw ?? c.priceKrw}
                    currency="KRW"
                    changePct={c.change24h}
                    spark={c.sparkline7d}
                  />
                ))}
              </div>
              <p className="mt-2 text-[11px] text-muted">등락률은 24시간 기준(달러 가격), 가격은 업비트 원화 또는 환산가입니다.</p>
            </Section>
          )}
          <AffiliateCard category="crypto" />
          <SubscribeBox source="bitcoin" />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks
        current="/bitcoin"
        extra={[
          { href: "/crypto", label: "코인 시세 순위", desc: "시가총액 상위 100개 코인과 김프" },
          { href: "/exchange", label: "달러 환율", desc: "김프 계산의 기준이 되는 원/달러 환율" },
        ]}
      />
      <Disclaimer
        extra={[
          "가상자산은 가격 변동이 매우 크고 원금 전부를 잃을 수 있으며 예금자보호 대상이 아닙니다.",
          "김치프리미엄, 반감기 시점, 원화 가격 분해는 공개 시세를 바탕으로 한 추정·근사치입니다.",
        ]}
      />
    </div>
  );
}
