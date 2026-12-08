import type { Metadata } from "next";
import Link from "next/link";
import { getCryptoData } from "@/lib/data/market";
import {
  ALTSEASON_DAYS,
  ALTSEASON_HIGH,
  ALTSEASON_LOW,
  ALTSEASON_TOP,
  altSeasonLabel,
  computeAltSeason,
  isPeggedOrDerivative,
  shareOfFirst,
  type AltSeasonRow,
} from "@/lib/analysis/heatmap/altseason";
import { coinHref } from "@/lib/analysis/heatmap/tiles";
import { ALTSEASON_PATH, HEATMAP_PATH, buildAltSeasonContent } from "@/lib/analysis/content/heatmap";
import { fmtKstDay, fmtNum, fmtPct, isNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { PctText } from "@/components/market/ChangeText";
import { CoinHeatmap } from "@/components/market/CoinHeatmap";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { InsightList } from "@/components/market/InsightList";
import { PriceHero, type HeroSub } from "@/components/market/PriceHero";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { SubscribeBox } from "@/components/retention/SubscribeBox";

const H1 = "알트코인 시즌 지수 · 비트코인 도미넌스";

async function load() {
  const crypto = await getCryptoData();
  if (!crypto) return { crypto: null, alt: null, btcShareTop: null };
  const alt = computeAltSeason(crypto.coins);
  const caps = [...crypto.coins]
    .filter((c) => !isPeggedOrDerivative(c) && c.marketCapUsd > 0)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, ALTSEASON_TOP + 1);
  const btcFirst = caps[0]?.symbol === "BTC" ? shareOfFirst(caps.map((c) => c.marketCapUsd)) : NaN;
  return { crypto, alt, btcShareTop: isNum(btcFirst) ? btcFirst : null };
}

export async function generateMetadata(): Promise<Metadata> {
  const { crypto, alt } = await load();
  const bits: string[] = [];
  if (alt) bits.push(`알트코인 시즌 지수 ${alt.index}(${altSeasonLabel(alt.phase)})`);
  if (crypto) bits.push(`비트코인 도미넌스 ${fmtNum(crypto.global.btcDominance, 1)}%`);
  return pageMetadata({
    title: "알트코인 시즌 지수 오늘 — 비트코인 도미넌스·알트코인 성과 비교",
    description: bits.length
      ? `${crypto ? `${fmtKstDay(crypto.status.fetchedAt)} 기준 ` : ""}${bits.join(", ")}. 시가총액 상위 ${ALTSEASON_TOP}개 알트코인 중 최근 ${ALTSEASON_DAYS}일 비트코인보다 강했던 코인과 약했던 코인을 정리했습니다.`
      : `시가총액 상위 ${ALTSEASON_TOP}개 알트코인 중 최근 ${ALTSEASON_DAYS}일 비트코인보다 강했던 코인의 비율로 알트코인 시즌 여부를 보여 줍니다.`,
    path: ALTSEASON_PATH,
    keywords: ["알트코인 시즌 지수", "알트시즌", "알트코인 시즌", "비트코인 도미넌스", "비트 도미넌스", "알트코인 지수", "altcoin season index"],
  });
}

function Gauge({ index }: { index: number }) {
  return (
    <div className="mt-3" aria-hidden="true">
      <div className="relative h-3 w-full overflow-hidden rounded-full bg-bg">
        <div className="absolute inset-y-0 left-0 bg-amber-200/80" style={{ width: `${ALTSEASON_LOW}%` }} />
        <div className="absolute inset-y-0 right-0 bg-brand-2/25" style={{ width: `${100 - ALTSEASON_HIGH}%` }} />
        <div className="absolute inset-y-[-2px] w-1 rounded bg-ink" style={{ left: `calc(${Math.min(100, Math.max(0, index))}% - 2px)` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted">
        <span>0 비트코인 시즌</span>
        <span>
          {ALTSEASON_LOW} · {ALTSEASON_HIGH}
        </span>
        <span>알트코인 시즌 100</span>
      </div>
    </div>
  );
}

function RowsTable({ rows, caption, btc }: { rows: AltSeasonRow[]; caption: string; btc: number }) {
  if (!rows.length) return <p className="card text-sm text-muted">해당하는 코인이 없습니다.</p>;
  return (
    <div className="card">
      <div className="table-scroll">
        <table className="data-table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" className="text-right">
                시총
              </th>
              <th scope="col">코인</th>
              <th scope="col" className="text-right">
                {ALTSEASON_DAYS}일 등락률
              </th>
              <th scope="col" className="text-right">
                비트코인 대비
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="num text-right text-muted">{r.rank}위</td>
                <th scope="row" className="text-left font-medium">
                  <Link href={coinHref(r.id)} prefetch={false} className="link">
                    {r.nameKo}
                  </Link>
                  <span className="ml-1 text-xs text-muted">{r.symbol}</span>
                </th>
                <td className="text-right">
                  <PctText pct={r.change30d} />
                </td>
                <td className="num text-right font-semibold text-ink">{`${r.diff > 0 ? "+" : r.diff < 0 ? "-" : ""}${fmtNum(Math.abs(r.diff), Math.abs(r.diff) < 1 ? 2 : 1)}%p`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">
        비트코인 {ALTSEASON_DAYS}일 등락률 {fmtPct(btc)} 기준 · 달러 가격 기준 · 과거 성과이며 앞으로의 성과를 뜻하지 않습니다.
      </p>
    </div>
  );
}

export default async function AltSeasonPage() {
  const { crypto, alt, btcShareTop } = await load();
  const crumbs = (
    <Breadcrumbs
      items={[
        { name: "코인 시세", href: "/crypto" },
        { name: "알트코인 시즌 지수", href: ALTSEASON_PATH },
      ]}
    />
  );
  const related = [
    { href: HEATMAP_PATH, label: "코인·주식 시장 히트맵", desc: "시가총액 크기와 등락률 색으로 보는 시장 지도" },
    { href: "/bitcoin", label: "비트코인 시세", desc: "원화·달러 가격, 김프, 공포탐욕지수" },
    { href: "/crypto", label: "코인 시세 순위", desc: "시가총액 상위 100개 코인과 김프 순위" },
  ];

  if (!crypto) {
    return (
      <div className="space-y-6">
        {crumbs}
        <PriceHero title={H1} kicker="30일 기준 · 자체 계산" />
        <Callout tone="warn" title="코인 데이터를 불러오지 못했습니다">
          시세 공급원의 응답이 지연되고 있습니다. 잠시 후 새로 고침해 주세요.
        </Callout>
        <RelatedLinks current={ALTSEASON_PATH} extra={related} />
        <Disclaimer />
      </div>
    );
  }

  const g = crypto.global;
  const content = buildAltSeasonContent({ alt, btcDominance: g.btcDominance, ethDominance: g.ethDominance, mcapChange24h: g.mcapChange24h, btcShareTop });
  const others = Math.max(0, 100 - g.btcDominance - g.ethDominance);

  const subs: HeroSub[] = [
    { label: "비트코인 도미넌스", value: `${fmtNum(g.btcDominance, 1)}%` },
    { label: "이더리움 도미넌스", value: `${fmtNum(g.ethDominance, 1)}%` },
  ];
  if (alt) {
    subs.push({ label: `비트코인 ${ALTSEASON_DAYS}일`, value: <PctText pct={alt.btcChange30d} /> });
    subs.push({ label: `알트코인 ${ALTSEASON_DAYS}일 중앙값`, value: <PctText pct={alt.medianAlt30d} /> });
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero title={H1} kicker={`상위 ${ALTSEASON_TOP}개 알트코인의 ${ALTSEASON_DAYS}일 성과를 비트코인과 비교 · 자체 계산 · 약 1분 간격 갱신`} subs={subs} status={crypto.status}>
        {alt ? (
          <div className="mt-3">
            <p className="text-sm text-sub">알트코인 시즌 지수 ({ALTSEASON_DAYS}일 기준)</p>
            <p className="num mt-0.5 text-4xl font-extrabold tracking-tight text-ink">
              {alt.index}
              <span className="ml-1 text-lg font-semibold text-sub">/ 100</span>
              <span className="ml-3 align-middle">
                <Badge variant={alt.phase === "neutral" ? "neutral" : "default"}>{altSeasonLabel(alt.phase)}</Badge>
              </span>
            </p>
            <Gauge index={alt.index} />
          </div>
        ) : (
          <p className="mt-3 text-sm text-sub">{ALTSEASON_DAYS}일 등락률 데이터가 부족해 오늘은 지수를 계산하지 못했습니다.</p>
        )}
      </PriceHero>

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={crypto.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Callout tone="info" title="이 지수는 이렇게 계산합니다 (자체 계산)">
            비트코인, 스테이블코인, 달러·국채 연동 토큰, 금 연동 토큰, 래핑·스테이킹 토큰을 뺀 시가총액 상위 {ALTSEASON_TOP}개 코인 중 최근 {ALTSEASON_DAYS}일 달러 기준
            등락률이 비트코인보다 높은 코인의 비율입니다. 널리 인용되는 지수는 보통 90일을 비교하지만, 여기서는 데이터에 있는 {ALTSEASON_DAYS}일 등락률을 쓰므로 숫자가 다를 수
            있습니다. {ALTSEASON_HIGH} 이상은 알트코인 시즌, {ALTSEASON_LOW} 이하는 비트코인 시즌으로 분류합니다.
          </Callout>

          {alt && (
            <>
              <Section id="outperformers" title={`비트코인보다 강했던 코인 (${alt.outperformers.length}개)`} subtitle={`최근 ${ALTSEASON_DAYS}일 등락률이 비트코인보다 높은 코인`}>
                <RowsTable rows={alt.outperformers} caption="비트코인보다 30일 성과가 좋았던 코인" btc={alt.btcChange30d} />
              </Section>
              <Section id="underperformers" title={`비트코인보다 약했던 코인 (${alt.underperformers.length}개)`} subtitle={`최근 ${ALTSEASON_DAYS}일 등락률이 비트코인 이하인 코인`}>
                <RowsTable rows={alt.underperformers} caption="비트코인보다 30일 성과가 낮았던 코인" btc={alt.btcChange30d} />
              </Section>
            </>
          )}

          <Section id="dominance" title="비트코인 도미넌스" subtitle="전체 암호화폐 시가총액 중 비중">
            <div className="card space-y-3">
              <div className="flex h-6 w-full overflow-hidden rounded-lg text-[11px] font-semibold" aria-hidden="true">
                <div className="flex items-center justify-center bg-brand text-white" style={{ width: `${g.btcDominance}%` }}>
                  BTC
                </div>
                <div className="flex items-center justify-center bg-brand-2/70 text-white" style={{ width: `${g.ethDominance}%` }}>
                  ETH
                </div>
                <div className="flex items-center justify-center bg-line text-sub" style={{ width: `${others}%` }}>
                  기타
                </div>
              </div>
              <ul className="grid gap-2 text-sm sm:grid-cols-3">
                <li>
                  비트코인 <span className="num font-semibold text-ink">{fmtNum(g.btcDominance, 1)}%</span>
                </li>
                <li>
                  이더리움 <span className="num font-semibold text-ink">{fmtNum(g.ethDominance, 1)}%</span>
                </li>
                <li>
                  나머지(스테이블코인 포함) <span className="num font-semibold text-ink">{fmtNum(others, 1)}%</span>
                </li>
              </ul>
              {isNum(btcShareTop) && (
                <p className="text-sm text-sub">
                  스테이블코인과 연동 토큰을 뺀 시가총액 상위 {ALTSEASON_TOP + 1}개 안에서 비트코인 비중은 <span className="num font-semibold text-ink">{fmtNum(btcShareTop, 1)}%</span>
                  입니다.
                </p>
              )}
              <DataStatusNote status={crypto.status} />
            </div>
          </Section>

          <CoinHeatmap limit={30} title="코인 시가총액 상위 30 히트맵" />

          <InsightList insights={content.insights} title="알트코인 시즌 해설" />
          {alt && alt.excluded.length > 0 && (
            <p className="text-xs leading-5 text-muted">
              계산에서 제외한 상위권 토큰: {alt.excluded.slice(0, 20).map((e) => e.symbol).join(", ")}
              {alt.excluded.length > 20 ? ` 외 ${alt.excluded.length - 20}개` : ""}
            </p>
          )}
          <AdSlot slot="middle" />
          <Faq items={content.faq} title="알트코인 시즌 지수 자주 묻는 질문" />
        </div>

        <aside className="min-w-0 space-y-6">
          <AffiliateCard category="crypto" />
          <SubscribeBox source="altseason" />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks current={ALTSEASON_PATH} extra={related} />
      <Disclaimer extra={["알트코인 시즌 지수는 이 사이트가 자체 계산한 설명용 지표이며 투자 권유가 아닙니다.", "가상자산은 가격 변동이 매우 크고 원금 전부를 잃을 수 있으며 예금자보호 대상이 아닙니다."]} />
    </div>
  );
}
