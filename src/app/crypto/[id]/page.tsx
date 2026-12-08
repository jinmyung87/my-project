import type { Metadata } from "next";
import { ChartAnalysisEmbed } from "@/components/analysis/ChartAnalysisEmbed";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getChartAnalysis, isChartAssetId } from "@/lib/data/chart-analysis";
import { getCoinDetail, getCryptoData } from "@/lib/data/market";
import { PRERENDER_COIN_IDS } from "@/lib/data/universe";
import { buildCoinContent, josa, range24hUsd } from "@/lib/analysis/content/crypto";
import { fmtKrw, fmtKrwUnit, fmtKstDate, fmtNum, fmtPct, fmtUsd, fmtUsdUnit, isNum } from "@/lib/format";
import { absoluteUrl, pageMetadata } from "@/lib/seo";
import type { Point } from "@/lib/types";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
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
import { PctText } from "@/components/market/ChangeText";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { WatchButton } from "@/components/retention/WatchButton";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { KimchiCalculator } from "@/components/tools/KimchiCalculator";
import { ReturnCalculator } from "@/components/tools/ReturnCalculator";
import { toKimchiCoins } from "@/components/tools/calc";
import { CoinQtyLinks } from "@/components/market/CoinQtyLinks";

export async function generateStaticParams(): Promise<Array<{ id: string }>> {
  const crypto = await getCryptoData();
  const ids = crypto?.coins.length ? crypto.coins.map((c) => c.id) : PRERENDER_COIN_IDS;
  return Array.from(new Set(ids)).map((id) => ({ id }));
}

export async function generateMetadata({ params }: PageProps<"/crypto/[id]">): Promise<Metadata> {
  const { id } = await params;
  const [crypto, detail] = await Promise.all([getCryptoData(), getCoinDetail(id)]);
  const path = `/crypto/${id}`;
  if (!crypto || !detail) {
    return pageMetadata({
      title: "코인 시세",
      description: "코인 시세 데이터를 불러오지 못했습니다. 시가총액 상위 코인의 원화 가격과 김치프리미엄은 코인 시세 페이지에서 확인할 수 있습니다.",
      path,
      noindex: true,
    });
  }
  const c = detail.coin;
  const price = c.upbitKrw ?? c.priceKrw;
  const bits = [`${fmtKstDate(crypto.status.fetchedAt)} 기준 ${c.nameKo}(${c.symbol}) ${fmtKrw(price)}(${fmtUsd(c.priceUsd)}${isNum(c.change24h) ? `, 24시간 ${fmtPct(c.change24h)}` : ""})`];
  if (isNum(c.kimchiPct)) bits.push(`김치프리미엄 ${fmtPct(c.kimchiPct)}`);
  bits.push(`시가총액 ${c.rank}위 ${fmtKrwUnit(c.marketCapUsd * crypto.usdkrw, 1)}`);
  const meta = pageMetadata({
    // 업비트 시세가 없는 코인은 김프를 계산하지 않으므로 제목에서도 약속하지 않는다.
    title: c.isStable
      ? `${c.nameKo} 시세 오늘 — ${c.symbol} 원화 가격·${isNum(c.kimchiPct) ? "국내 프리미엄·" : ""}페그 현황`
      : isNum(c.kimchiPct)
        ? `${c.nameKo} 시세 오늘 — ${c.symbol} 원화 가격·김프·전망 분석`
        : `${c.nameKo} 시세 오늘 — ${c.symbol} 원화 환산 가격·시가총액·전망 분석`,
    description: `${bits.join(", ")}. ${c.isStable ? "페그 이탈 폭과 국내 프리미엄" : "비트코인 대비 성과, 회전율, 추세 진단"}을 데이터로 정리했습니다.`,
    path,
    keywords: [`${c.nameKo} 시세`, `${c.nameKo} 가격`, `${c.nameKo} 전망`, `${c.symbol} 시세`, ...(isNum(c.kimchiPct) ? [`${c.nameKo} 김프`] : []), `${c.nameKo} 코인`, `${c.name} 시세`],
  });
  // 비트코인은 전용 페이지(/bitcoin)가 같은 검색어를 다루므로 표준 URL을 그쪽으로 지정한다.
  if (id === "bitcoin") meta.alternates = { canonical: absoluteUrl("/bitcoin") };
  return meta;
}

export default async function CoinPage({ params }: PageProps<"/crypto/[id]">) {
  const { id } = await params;
  const [crypto, detail] = await Promise.all([getCryptoData(), getCoinDetail(id)]);

  if (!crypto) {
    return (
      <div className="space-y-6">
        <Breadcrumbs items={[{ name: "코인 시세", href: "/crypto" }]} />
        <header className="card">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">코인 시세</h1>
          <p className="mt-2 text-sm text-sub">코인 시세 데이터를 불러오지 못했습니다. 시세 공급원의 응답이 지연되고 있으니 잠시 후 새로 고침해 주세요.</p>
        </header>
        <RelatedLinks extra={[{ href: "/crypto", label: "코인 시세 순위", desc: "시가총액 상위 100개 코인" }]} />
        <Disclaimer />
      </div>
    );
  }
  if (!detail) notFound();

  const { coin, krwHistory } = detail;
  const content = buildCoinContent({ coin, crypto, krwHistory });
  const name = coin.nameKo;
  const path = `/crypto/${coin.id}`;
  const isBtc = coin.id === "bitcoin";
  const listed = content.priceSource === "upbit";
  const asOf = crypto.status.fetchedAt;
  const ticker = listed ? crypto.upbit.find((t) => t.coinId === coin.id) ?? crypto.upbit.find((t) => t.market === `KRW-${coin.symbol}`) : undefined;
  const signal = content.signal && content.signal.enoughData ? content.signal : null;
  const hasKrwChart = Boolean(krwHistory && krwHistory.length > 1);
  const spark = coin.sparkline7d ?? [];
  // 7-day hourly USD prices → points ending at the data timestamp (no clock access).
  const sparkPoints: Point[] = spark.map((v, i) => [asOf - (spark.length - 1 - i) * 3600, v]);
  const mcapKrw = coin.marketCapUsd * crypto.usdkrw;
  const sorted = [...crypto.coins].sort((a, b) => a.rank - b.rank);
  const idx = sorted.findIndex((c) => c.id === coin.id);
  const neighbours = sorted.filter((c, i) => c.id !== coin.id && Math.abs(i - idx) <= 3).slice(0, 6);
  const kimchiCoins = listed ? toKimchiCoins(crypto.coins, 100) : [];
  // compact "차트 분석" embed for every coin in the analysis list (core BTC/ETH/XRP + 코인 TOP 20) with enough data
  const chartAnalysis = (await isChartAssetId(coin.id)) ? await getChartAnalysis(coin.id) : null;
  const showChartAnalysis = Boolean(chartAnalysis && !chartAnalysis.insufficient);

  const subs: HeroSub[] = [
    { label: "달러 가격 (24시간)", value: fmtUsd(coin.priceUsd), pct: coin.change24h },
    { label: content.isStable ? "국내 프리미엄" : "김치프리미엄", value: isNum(coin.kimchiPct) ? <PctText pct={coin.kimchiPct} /> : "업비트 시세 없음" },
    { label: `시가총액 (${coin.rank}위)`, value: fmtKrwUnit(mcapKrw, 1) },
    { label: "24시간 거래대금", value: fmtKrwUnit(coin.volumeUsd * crypto.usdkrw, 1) },
  ];

  const stats: StatItem[] = [
    { label: "시가총액 순위", value: `${coin.rank}위`, sub: isNum(content.mcapSharePct) ? `전체의 ${fmtNum(content.mcapSharePct, content.mcapSharePct < 1 ? 2 : 1)}%` : undefined },
    { label: "시가총액", value: fmtKrwUnit(mcapKrw, 1), sub: fmtUsdUnit(coin.marketCapUsd) },
    { label: "24시간 거래대금", value: fmtKrwUnit(coin.volumeUsd * crypto.usdkrw, 1), sub: fmtUsdUnit(coin.volumeUsd) },
    {
      label: "회전율 (거래대금÷시총)",
      value: isNum(content.turnoverPct) ? `${fmtNum(content.turnoverPct, 1)}%` : "-",
      sub: isNum(content.medianTurnoverPct) ? `상위 코인 중앙값 ${fmtNum(content.medianTurnoverPct, 1)}%` : undefined,
    },
  ];
  const r24 = range24hUsd(coin);
  if (r24) stats.push({ label: "24시간 고가 (USD)", value: fmtUsd(r24.high), sub: `저가 ${fmtUsd(r24.low)}` });
  if (isNum(coin.athUsd)) stats.push({ label: "역대 최고가 (USD)", value: fmtUsd(coin.athUsd), sub: isNum(coin.athChangePct) ? `현재 ${fmtPct(coin.athChangePct)}` : undefined });
  if (isNum(coin.circulatingSupply)) {
    stats.push({
      label: "유통량 / 최대 공급량",
      value: `${fmtNum(coin.circulatingSupply)} ${coin.symbol}`,
      sub: isNum(coin.maxSupply) && coin.maxSupply > 0 ? `최대 ${fmtNum(coin.maxSupply)}` : "최대 공급량 미정",
    });
  }
  stats.push({ label: "7일 등락률", value: <PctText pct={coin.change7d} /> });
  stats.push({ label: "30일 등락률", value: <PctText pct={coin.change30d} /> });
  stats.push({ label: "1년 등락률", value: <PctText pct={coin.change1y} /> });
  if (listed) {
    stats.push({ label: content.isStable ? "국내 프리미엄" : "김치프리미엄", value: <PctText pct={coin.kimchiPct} />, sub: `해외 환산 ${fmtKrw(coin.priceKrw)}` });
    if (isNum(coin.upbitVolumeKrw24h)) stats.push({ label: "업비트 거래대금(24h)", value: fmtKrwUnit(coin.upbitVolumeKrw24h, 1) });
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs
        items={[
          { name: "코인 시세", href: "/crypto" },
          { name: `${name} 시세`, href: path },
        ]}
      />

      <PriceHero
        title={`${name} 시세 (${coin.symbol})`}
        kicker={`시가총액 ${coin.rank}위 · ${listed ? "업비트 원화마켓 기준" : "글로벌 시세 × 원/달러 환율 환산"} · 약 1분 간격 갱신`}
        priceLabel={`${name} 1 ${coin.symbol}`}
        price={content.priceKrw}
        changePct={listed && isNum(ticker?.changePct) ? ticker?.changePct : undefined}
        subs={subs}
        status={detail.status}
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <WatchButton item={{ id: `coin:${coin.id}`, label: name, href: isBtc ? "/bitcoin" : path }} />
          {coin.upbitWarning && <Badge variant="warn">업비트 유의종목</Badge>}
          {content.isStable && <Badge variant="neutral">스테이블코인</Badge>}
          {!listed && <Badge variant="default">환산가</Badge>}
        </div>
      </PriceHero>

      {coin.upbitWarning && (
        <Callout tone="warn" title={`${name}${josa(name, "은", "는")} 업비트 유의 종목으로 표시돼 있습니다`}>
          유의 종목은 거래 지원 종료 심사 대상이 될 수 있고 입출금이 제한될 수 있습니다. 거래 전 업비트 공지사항에서 지정 사유와 일정을 확인하세요.
        </Callout>
      )}
      {isBtc && (
        <Callout tone="info" title="비트코인 전용 페이지가 따로 있습니다">
          김치프리미엄 분해, 공포탐욕지수, 반감기 일정, 10년 차트는{" "}
          <Link href="/bitcoin" className="link">
            비트코인 시세
          </Link>{" "}
          페이지에서 볼 수 있습니다.
        </Callout>
      )}

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={asOf} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="overview" title={`${name} 한눈에 보기`}>
            <div className="card prose-ko space-y-2 text-[15px]">
              {content.overview.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </Section>

          <Section id="chart" title={`${name} 차트`} subtitle={hasKrwChart ? "업비트 원화 일봉" : "최근 7일 달러 가격(시간 단위)"}>
            {hasKrwChart ? (
              <div className="card">
                <PriceChart points={krwHistory ?? []} currency="KRW" title={`${name} 원화 가격 (업비트)`} defaultRange="3M" />
              </div>
            ) : sparkPoints.length > 1 ? (
              <div className="space-y-3">
                <div className="card">
                  <PriceChart points={sparkPoints} currency="USD" title={`${name} 달러 가격 (최근 7일)`} ranges={["ALL"]} height={200} />
                </div>
                <Callout tone="info" title={listed ? "업비트 원화 일봉을 불러오지 못했습니다" : "업비트 원화마켓 시세가 없는 코인입니다"}>
                  원화 일봉이 없어 최근 7일 달러 가격만 표시합니다. 추세 진단은 원화 일봉이 30일 이상 쌓였을 때 제공합니다.
                </Callout>
              </div>
            ) : (
              <p className="card text-sm text-muted">차트 데이터를 불러오지 못했습니다.</p>
            )}
          </Section>

          {showChartAnalysis && <ChartAnalysisEmbed id={coin.id} />}

          {signal && (
            <Section id="signal" title={`${name} 추세 진단`} subtitle="업비트 원화 일봉 기준 · 예측이 아닌 현재 상태 요약">
              <SignalCard signal={signal} />
            </Section>
          )}

          <Section id="stats" title={`${name} 주요 지표`}>
            <StatGrid items={stats} cols={4} />
          </Section>

          {content.relative.length > 0 && (
            <Section id="vs-btc" title="비트코인 대비 성과" subtitle={`${name} 등락률 − 비트코인 등락률 (달러 가격 기준)`}>
              <div className="card">
                <div className="table-scroll">
                  <table className="data-table min-w-0">
                    <caption className="sr-only">{`${name}${josa(name, "과", "와")} 비트코인의 기간별 등락률 비교`}</caption>
                    <thead>
                      <tr>
                        <th scope="col">기간</th>
                        <th scope="col" className="text-right">
                          {name}
                        </th>
                        <th scope="col" className="text-right">
                          비트코인
                        </th>
                        <th scope="col" className="text-right">
                          차이
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {content.relative.map((r) => (
                        <tr key={r.label}>
                          <th scope="row" className="text-left font-medium text-sub">
                            {r.label}
                          </th>
                          <td className="text-right">
                            <PctText pct={r.coin} />
                          </td>
                          <td className="text-right">
                            <PctText pct={r.btc} />
                          </td>
                          <td className="text-right">{isNum(r.diff) ? <span className="num font-semibold text-ink">{fmtPct(r.diff)}p</span> : <span className="text-muted">-</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs leading-5 text-muted">차이가 플러스면 같은 기간 {name} 쪽 성과가 더 높았다는 뜻입니다. 과거의 상대 성과가 앞으로도 이어진다는 의미는 아닙니다.</p>
              </div>
            </Section>
          )}

          <InsightList insights={content.insights} title={`${name} 해설`} />
          <ImpactCards impacts={content.impacts} />

          {listed && kimchiCoins.length > 0 && (
            <Section id="calculator" title={`${name} 김프 계산기`} subtitle="업비트에서 사면 해외 시세보다 얼마를 더(덜) 내는지">
              <KimchiCalculator coins={kimchiCoins} defaultSymbol={coin.symbol} asOf={asOf} />
            </Section>
          )}

          {!content.isStable && content.priceKrw > 0 && (
            <Section id="return-calculator" title={`${name} 수익률 계산기`} subtitle="내 평균 매수가 기준 평가손익">
              <ReturnCalculator currentPrice={content.priceKrw} currency="KRW" label={name} unitLabel={coin.symbol} asOf={asOf} />
            </Section>
          )}

          <CoinQtyLinks coinId={coin.id} />
          <AdSlot slot="middle" />
          <Faq items={content.faq} title={`${name} 자주 묻는 질문`} />
        </div>

        <aside className="min-w-0 space-y-6">
          {neighbours.length > 0 && (
            <Section title="시총 순위가 가까운 코인" action={<Link href="/crypto" className="link">전체 순위</Link>}>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
                {neighbours.map((c) => (
                  <MiniQuote
                    key={c.id}
                    name={c.nameKo}
                    sub={`${c.rank}위 · ${c.symbol}`}
                    href={c.id === "bitcoin" ? "/bitcoin" : `/crypto/${c.id}`}
                    price={c.upbitKrw ?? c.priceKrw}
                    currency="KRW"
                    changePct={c.change24h}
                    spark={c.sparkline7d}
                  />
                ))}
              </div>
              <p className="mt-2 text-[11px] text-muted">등락률은 24시간 기준(달러 가격)입니다.</p>
            </Section>
          )}
          <AffiliateCard category="crypto" />
          <SubscribeBox source={`crypto-${coin.id}`} />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks
        current={path}
        extra={[
          { href: "/bitcoin", label: "비트코인 시세", desc: "원화·달러 가격, 김프, 공포탐욕지수" },
          { href: "/crypto", label: "코인 시세 순위", desc: "시가총액 상위 100개 코인과 김프 순위" },
        ]}
      />
      <Disclaimer
        extra={[
          "가상자산은 가격 변동이 매우 크고 원금 전부를 잃을 수 있으며 예금자보호 대상이 아닙니다.",
          listed ? "김치프리미엄은 업비트 시세와 해외 환산가의 집계 시점 차이로 실제와 다를 수 있습니다." : "원화 가격은 달러 가격에 환율을 곱한 환산가로, 국내 거래소 체결가와 다를 수 있습니다.",
        ]}
      />
    </div>
  );
}
