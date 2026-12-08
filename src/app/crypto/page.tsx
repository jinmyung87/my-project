import type { Metadata } from "next";
import { CoinHeatmap } from "@/components/market/CoinHeatmap";
import Link from "next/link";
import { getCryptoData } from "@/lib/data/market";
import { buildCryptoMarketContent } from "@/lib/analysis/content/crypto";
import { fmtKrw, fmtKrwUnit, fmtKstDate, fmtNum, fmtPct, fmtUsdUnit, isNum, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import type { Coin } from "@/lib/types";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { Toc } from "@/components/ui/Toc";
import { Callout } from "@/components/ui/Callout";
import { Badge } from "@/components/ui/Badge";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { StatGrid, type StatItem } from "@/components/market/StatGrid";
import { SortableTable, type SortableRow } from "@/components/market/SortableTable";
import { InsightList } from "@/components/market/InsightList";
import { ImpactCards } from "@/components/market/ImpactCards";
import { MiniQuote } from "@/components/market/MiniQuote";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { ChangeText, PctText } from "@/components/market/ChangeText";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { KimchiCalculator } from "@/components/tools/KimchiCalculator";
import { toKimchiCoins } from "@/components/tools/calc";
import { FearGreedGauge } from "../bitcoin/FearGreedGauge";

const TITLE = "코인 시세 — 오늘 암호화폐 시세·시가총액 순위·김치프리미엄";
const KEYWORDS = ["코인 시세", "코인 순위", "암호화폐 시세", "가상화폐 시세", "알트코인 시세", "김프 순위", "업비트 거래대금 순위"];

export async function generateMetadata(): Promise<Metadata> {
  const crypto = await getCryptoData();
  let lead = "";
  if (crypto) {
    const g = crypto.global;
    const btc = crypto.coins.find((c) => c.id === "bitcoin");
    lead = `${fmtKstDate(crypto.status.fetchedAt)} 기준 전체 코인 시가총액 ${fmtKrwUnit(g.totalMcapUsd * crypto.usdkrw, 0)}(24시간 ${fmtPct(g.mcapChange24h)})${
      btc ? `, 비트코인 ${fmtKrw(btc.upbitKrw ?? btc.priceKrw)}` : ""
    }. `;
  }
  return pageMetadata({
    title: TITLE,
    description: `${lead}시가총액 상위 100개 코인의 원화 가격, 김치프리미엄 순위, 업비트 거래대금 TOP 10, 알트코인 강세 지표를 한눈에 확인하세요.`,
    path: "/crypto",
    keywords: KEYWORDS,
  });
}

function Meter({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="mt-2 h-2 overflow-hidden rounded-full bg-bg" role="img" aria-label={label}>
      <span className="block h-full rounded-full bg-brand-2" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

function KimchiList({ title, coins }: { title: string; coins: Coin[] }) {
  return (
    <div className="card">
      <h3 className="text-sm font-bold text-ink">{title}</h3>
      {coins.length ? (
        <ol className="mt-2 divide-y divide-line/70">
          {coins.map((c, i) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate">
                <span className="num mr-2 text-xs text-muted">{i + 1}</span>
                <Link href={`/crypto/${c.id}`} className="font-semibold text-ink hover:underline">
                  {c.nameKo}
                </Link>
                <span className="ml-1 text-xs text-muted">{c.symbol}</span>
                {c.upbitWarning && (
                  <Badge variant="warn" className="ml-1.5">
                    유의
                  </Badge>
                )}
              </span>
              <span className="shrink-0 text-right">
                <PctText pct={c.kimchiPct} className="font-semibold" />
                <span className="num block text-[11px] text-muted">{fmtKrw(c.upbitKrw)}</span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-sm text-muted">업비트 시세를 불러오지 못해 순위를 만들지 못했습니다.</p>
      )}
    </div>
  );
}

export default async function CryptoPage() {
  const crypto = await getCryptoData();
  const content = buildCryptoMarketContent(crypto);
  const { breadth, altStrength: alt, kimchi } = content;
  const g = crypto?.global;
  const fg = crypto?.fearGreed;
  const coins = crypto?.coins ?? [];
  const ids = new Set(coins.map((c) => c.id));
  const kimchiCoins = crypto ? toKimchiCoins(crypto.coins) : [];
  const top = coins.filter((c) => !c.isStable).slice(0, 6);
  const upbitTop = crypto?.upbit.slice(0, 10) ?? [];
  const trending = crypto?.trending.slice(0, 10) ?? [];
  const usdt = coins.find((c) => c.symbol === "USDT");

  const rows: SortableRow[] = crypto
    ? [...coins]
        .sort((a, b) => a.rank - b.rank)
        .map((c) => {
        const price = c.upbitKrw ?? c.priceKrw;
        const mcapKrw = c.marketCapUsd * crypto.usdkrw;
        const volKrw = c.volumeUsd * crypto.usdkrw;
        return {
          key: c.id,
          href: c.id === "bitcoin" ? "/bitcoin" : `/crypto/${c.id}`,
          cells: [
            { text: String(c.rank), sort: c.rank },
            { text: c.nameKo, sub: c.symbol, image: c.image, badge: c.upbitWarning ? "유의" : undefined },
            { text: fmtKrw(price), sort: price, sub: isNum(c.upbitKrw) ? undefined : "환산" },
            { text: fmtPct(c.change24h), sort: c.change24h, tone: toneOf(c.change24h) },
            { text: fmtPct(c.change7d), sort: c.change7d, tone: toneOf(c.change7d) },
            { text: fmtKrwUnit(mcapKrw, 1), sort: mcapKrw },
            { text: fmtKrwUnit(volKrw, 1), sort: volKrw },
            isNum(c.kimchiPct) ? { text: fmtPct(c.kimchiPct), sort: c.kimchiPct, tone: toneOf(c.kimchiPct) } : { text: "-" },
          ],
        };
      })
    : [];

  const globalStats: StatItem[] = [];
  if (crypto && g) {
    globalStats.push({ label: "BTC 도미넌스", value: `${fmtNum(g.btcDominance, 1)}%` });
    globalStats.push({ label: "ETH 도미넌스", value: `${fmtNum(g.ethDominance, 1)}%` });
    globalStats.push({ label: "24시간 거래대금", value: fmtKrwUnit(g.totalVolumeUsd * crypto.usdkrw, 0), sub: fmtUsdUnit(g.totalVolumeUsd) });
    globalStats.push({ label: "공포탐욕지수", value: fg ? `${fmtNum(fg.value)} · ${fg.labelKo}` : "-" });
  }

  const toc = [
    { id: "ranking", label: "시총 순위" },
    { id: "breadth", label: "시장 폭" },
    { id: "upbit-volume", label: "업비트 거래대금" },
    { id: "kimchi", label: "김프 순위" },
    { id: "trending", label: "검색 급상승" },
    { id: "insights", label: "시장 해설" },
    { id: "faq", label: "FAQ" },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "코인 시세", href: "/crypto" }]} />

      <header className="card">
        <p className="text-xs font-semibold text-muted">암호화폐 시가총액 상위 100 · 약 1분 간격 갱신</p>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">오늘 코인 시세</h1>
        {crypto && g ? (
          <>
            <div className="mt-3">
              <p className="text-sm text-sub">전체 암호화폐 시가총액</p>
              <p className="num mt-0.5 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
                {fmtKrwUnit(content.totalMcapKrw, 0)}
                <span className="ml-2 text-base font-semibold text-muted">{fmtUsdUnit(g.totalMcapUsd)}</span>
              </p>
              <p className="mt-1 text-base">
                <ChangeText pct={g.mcapChange24h} />
                <span className="ml-1.5 text-xs text-muted">24시간 대비</span>
              </p>
            </div>
            <div className="mt-4">
              <StatGrid items={globalStats} cols={4} />
            </div>
          </>
        ) : (
          <p className="mt-3 text-sm text-muted">코인 시세 데이터를 불러오지 못했습니다. 잠시 후 새로 고침해 주세요.</p>
        )}
        <DataStatusNote status={crypto?.status} className="mt-3" />
      </header>

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={crypto?.status.fetchedAt} />
      <Toc items={toc} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="ranking" title="코인 시가총액 순위 TOP 100" subtitle="원화 가격은 업비트 상장 코인은 업비트 시세, 그 외는 달러 가격 × 환율(환산)">
            {rows.length > 0 ? (
              <div className="card">
                <SortableTable
                  caption="코인 시가총액 순위 상위 100"
                  headers={[
                    { label: "#", align: "right", sortable: true },
                    { label: "코인" },
                    { label: "원화 가격", align: "right", sortable: true },
                    { label: "24시간", align: "right", sortable: true },
                    { label: "7일", align: "right", sortable: true, hideOnMobile: true },
                    { label: "시가총액", align: "right", sortable: true },
                    { label: "거래대금(24h)", align: "right", sortable: true, hideOnMobile: true },
                    { label: "김프", align: "right", sortable: true },
                  ]}
                  rows={rows}
                  linkCol={1}
                  pageSize={30}
                />
                <p className="mt-3 text-xs leading-5 text-muted">
                  순위·시가총액·거래대금은 CoinGecko 집계(달러)를 원/달러 {fmtNum(crypto?.usdkrw, 1)}원으로 환산했습니다. 24시간·7일 등락률은 달러 가격 기준이며, 김프는 업비트 원화마켓에 상장된 코인만 표시합니다.
                  &lsquo;환산&rsquo;은 업비트 시세가 없어 달러 가격에 환율을 곱한 값, &lsquo;유의&rsquo;는 업비트 유의 종목 표시입니다.
                </p>
              </div>
            ) : (
              <Callout tone="warn" title="코인 순위 데이터를 불러오지 못했습니다">
                시세 공급원의 응답이 지연되고 있습니다. 잠시 후 새로 고침해 주세요.
              </Callout>
            )}
          </Section>

          <Section id="breadth" title="시장 폭 — 얼마나 많은 코인이 올랐나" subtitle="스테이블코인을 뺀 시총 상위 코인 기준">
            {breadth && isNum(breadth.up24Pct) ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="card">
                  <p className="text-xs text-muted">24시간 상승 코인 비율</p>
                  <p className="num mt-1 text-2xl font-extrabold text-ink">{fmtNum(breadth.up24Pct, 0)}%</p>
                  <p className="num text-xs text-muted">
                    {breadth.n24}개 중 {breadth.up24}개 상승
                  </p>
                  <Meter pct={breadth.up24Pct} label={`24시간 상승 코인 비율 ${fmtNum(breadth.up24Pct, 0)}%`} />
                </div>
                <div className="card">
                  <p className="text-xs text-muted">7일 상승 코인 비율</p>
                  <p className="num mt-1 text-2xl font-extrabold text-ink">{isNum(breadth.up7Pct) ? `${fmtNum(breadth.up7Pct, 0)}%` : "-"}</p>
                  <p className="num text-xs text-muted">
                    {breadth.n7}개 중 {breadth.up7}개 상승
                  </p>
                  {isNum(breadth.up7Pct) && <Meter pct={breadth.up7Pct} label={`7일 상승 코인 비율 ${fmtNum(breadth.up7Pct, 0)}%`} />}
                </div>
                <div className="card">
                  <p className="flex items-center gap-1.5 text-xs text-muted">
                    알트코인 강세 지표 <Badge variant="warn">간이 지표</Badge>
                  </p>
                  <p className="num mt-1 text-2xl font-extrabold text-ink">{alt && isNum(alt.pct) ? `${fmtNum(alt.pct, 0)}%` : "-"}</p>
                  <p className="num text-xs text-muted">
                    {alt && isNum(alt.pct) ? `${alt.sample}개 중 ${alt.outperform}개가 30일간 BTC(${fmtPct(alt.btc30d)}) 상회 · ${alt.label}` : "표본이 부족해 계산하지 않았습니다"}
                  </p>
                  {alt && isNum(alt.pct) && <Meter pct={alt.pct} label={`알트코인 강세 지표 ${fmtNum(alt.pct, 0)}%`} />}
                </div>
              </div>
            ) : (
              <p className="card text-sm text-muted">시장 폭을 계산할 데이터를 불러오지 못했습니다.</p>
            )}
            <p className="mt-2 text-xs leading-5 text-muted">
              알트코인 강세 지표는 시총 상위 50위 알트코인(스테이블코인·비트코인 제외) 중 최근 30일 수익률이 비트코인보다 높은 코인의 비율입니다. 공식 지수가 아닌 간이
              지표입니다.
            </p>
          </Section>

          <Section id="upbit-volume" title="업비트 거래대금 TOP 10" subtitle="원화마켓 24시간 누적 거래대금 순">
            {upbitTop.length > 0 ? (
              <div className="card">
                <div className="table-scroll">
                  <table className="data-table">
                    <caption className="sr-only">업비트 원화마켓 24시간 거래대금 상위 10개 종목</caption>
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">종목</th>
                        <th scope="col" className="text-right">
                          현재가
                        </th>
                        <th scope="col" className="text-right">
                          전일 대비
                        </th>
                        <th scope="col" className="text-right">
                          거래대금(24h)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {upbitTop.map((t, i) => (
                        <tr key={t.market}>
                          <td className="num text-muted">{i + 1}</td>
                          <td>
                            {t.coinId && ids.has(t.coinId) ? (
                              <Link href={`/crypto/${t.coinId}`} className="font-semibold text-ink hover:underline">
                                {t.nameKo}
                              </Link>
                            ) : (
                              <span className="font-semibold text-ink">{t.nameKo}</span>
                            )}
                            <span className="ml-1 text-xs text-muted">{t.symbol}</span>
                            {t.warning && (
                              <Badge variant="warn" className="ml-1.5">
                                유의
                              </Badge>
                            )}
                          </td>
                          <td className="num text-right">{fmtKrw(t.price)}</td>
                          <td className="text-right">
                            <PctText pct={t.changePct} />
                          </td>
                          <td className="num text-right">{fmtKrwUnit(t.volumeKrw24h, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs leading-5 text-muted">
                  {isNum(content.upbitTotalVolumeKrw) && isNum(content.upbitTop10SharePct)
                    ? `업비트 원화마켓 전체 거래대금 ${fmtKrwUnit(content.upbitTotalVolumeKrw, 1)} 중 상위 10개가 ${fmtNum(content.upbitTop10SharePct, 0)}%를 차지합니다. `
                    : ""}
                  거래대금 순위는 관심이 몰린 종목을 보여 줄 뿐이며 매수·매도 신호가 아닙니다.{" "}
                  <Link href="/trending" className="link">
                    급등·급락 종목 더 보기
                  </Link>
                </p>
              </div>
            ) : (
              <p className="card text-sm text-muted">업비트 거래대금 데이터를 불러오지 못했습니다.</p>
            )}
          </Section>

          <Section id="kimchi" title="김치프리미엄 순위" subtitle="업비트 가격 ÷ (달러 가격 × 환율) − 1 · 스테이블코인 제외">
            <div className="grid gap-3 sm:grid-cols-2">
              <KimchiList title="김프 높은 코인 TOP 5" coins={kimchi?.high ?? []} />
              <KimchiList title="김프 낮은 코인 TOP 5" coins={kimchi?.low ?? []} />
            </div>
            {crypto && (
              <div className="mt-3">
                <StatGrid
                  cols={3}
                  items={[
                    { label: "김프 중앙값", value: isNum(kimchi?.median) ? <PctText pct={kimchi?.median} /> : "-", sub: kimchi ? `업비트 상장 ${kimchi.count}개 코인` : undefined },
                    {
                      label: "테더(USDT) 프리미엄",
                      value: isNum(content.usdtPremiumPct) ? <PctText pct={content.usdtPremiumPct} /> : "-",
                      sub: isNum(crypto.usdtKrw) ? `업비트 USDT ${fmtKrw(crypto.usdtKrw)}` : "업비트 USDT 시세 없음",
                    },
                    { label: "원/달러 매매기준율", value: `${fmtNum(crypto.usdkrw, 1)}원`, sub: usdt ? `USDT 달러 가격 $${fmtNum(usdt.priceUsd, 4)}` : undefined },
                  ]}
                />
              </div>
            )}
            <Callout tone="info" title="김프 순위를 볼 때" className="mt-3">
              특정 코인만 김프가 유독 높거나 낮다면 입출금이 일시 중단됐거나 국내 수급이 한쪽으로 쏠린 경우가 많고, 이런 차이는 빠르게 사라질 수 있습니다. 스테이블코인은
              가격이 1달러에 고정돼 있어 순위에서 빼고 테더 프리미엄으로 따로 표시했습니다.
            </Callout>
            {crypto && kimchiCoins.length > 0 && (
              <div className="mt-4">
                <KimchiCalculator coins={kimchiCoins} defaultSymbol="BTC" title="김프 계산기" asOf={crypto.status.fetchedAt} />
              </div>
            )}
          </Section>

          <Section id="trending" title="검색 급상승 코인" subtitle="CoinGecko에서 최근 24시간 검색이 많았던 코인">
            {trending.length > 0 ? (
              <div className="card">
                <ol className="grid gap-x-6 sm:grid-cols-2">
                  {trending.map((t, i) => {
                    const label = t.nameKo ?? t.name;
                    return (
                      <li key={t.id} className="flex items-center justify-between gap-3 border-b border-line/70 py-2 text-sm">
                        <span className="min-w-0 truncate">
                          <span className="num mr-2 text-xs text-muted">{i + 1}</span>
                          {ids.has(t.id) ? (
                            <Link href={`/crypto/${t.id}`} className="font-semibold text-ink hover:underline">
                              {label}
                            </Link>
                          ) : (
                            <span className="font-semibold text-ink">{label}</span>
                          )}
                          <span className="ml-1 text-xs text-muted">{t.symbol}</span>
                        </span>
                        <span className="shrink-0 text-right text-xs">
                          <PctText pct={t.change24h} className="text-sm font-semibold" />
                          {isNum(t.rank) && <span className="num block text-[11px] text-muted">시총 {t.rank}위</span>}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <p className="mt-3 text-xs leading-5 text-muted">
                  검색량 순위는 관심도를 나타낼 뿐 가격 방향과는 무관합니다. 시총 순위가 낮은 코인은 유동성이 얕아 가격이 급변하기 쉽습니다. 등락률은 24시간 달러 가격
                  기준입니다.
                </p>
              </div>
            ) : (
              <p className="card text-sm text-muted">검색 급상승 데이터를 불러오지 못했습니다.</p>
            )}
          </Section>

          <InsightList insights={content.insights} title="코인 시장 해설" />
          <ImpactCards impacts={content.impacts} />

          <Section id="fear-greed" title="공포탐욕지수" subtitle="암호화폐 시장 심리 0~100">
            <FearGreedGauge fearGreed={fg} />
          </Section>

          <CoinHeatmap limit={20} />

          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-6">
          {top.length > 0 && (
            <Section title="주요 코인">
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
                {top.map((c) => (
                  <MiniQuote
                    key={c.id}
                    name={c.nameKo}
                    sub={c.symbol}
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
          <SubscribeBox source="crypto" />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks
        current="/crypto"
        extra={[
          { href: "/bitcoin", label: "비트코인 시세", desc: "원화·달러 가격, 김프, 공포탐욕지수, 반감기" },
          { href: "/trending", label: "급등 코인·주식", desc: "업비트 거래대금·등락률 상위 종목" },
          { href: "/market-cap", label: "시가총액 순위", desc: "코인과 주식·금을 한 표에서 비교" },
        ]}
      />
      <Disclaimer
        extra={[
          "가상자산은 가격 변동이 매우 크고 원금 전부를 잃을 수 있으며 예금자보호 대상이 아닙니다.",
          "순위·김프·알트코인 강세 지표는 공개 시세를 기계적으로 가공한 참고 자료이며 특정 코인의 매수·매도를 권유하지 않습니다.",
        ]}
      />
    </div>
  );
}
