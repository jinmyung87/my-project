import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCryptoData } from "@/lib/data/market";
import { isChartAssetId } from "@/lib/data/chart-analysis";
import {
  buildCoinQtyContent,
  buildCoinQtyView,
  coinQtyDescription,
  coinQtyH1,
  coinQtyKeywords,
  coinQtyParams,
  coinQtyTitle,
  fmtQty,
  krwWords,
  parseQtySlug,
  qtyCoinName,
  qtyLabel,
  qtyText,
  wonExact,
} from "@/lib/analysis/content/coinqty";
import { coinHref } from "@/lib/analysis/heatmap/tiles";
import { fmtKrw, fmtNum, fmtPct, fmtUsd, isNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks, type RelatedLink } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { PctText } from "@/components/market/ChangeText";
import { CoinQtyLinks } from "@/components/market/CoinQtyLinks";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { InsightList } from "@/components/market/InsightList";
import { PriceHero } from "@/components/market/PriceHero";
import { StatGrid } from "@/components/market/StatGrid";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { SubscribeBox } from "@/components/retention/SubscribeBox";

export function generateStaticParams() {
  return coinQtyParams();
}

export async function generateMetadata({ params }: PageProps<"/crypto/[id]/[qty]">): Promise<Metadata> {
  const { id, qty } = await params;
  const target = parseQtySlug(id, qty);
  if (!target) return pageMetadata({ title: "코인 수량별 가격", description: "요청한 환산 페이지를 찾을 수 없습니다.", path: "/crypto", noindex: true });
  const crypto = await getCryptoData();
  const coin = crypto?.coins.find((c) => c.id === id);
  const v = crypto && coin ? buildCoinQtyView(target, coin, crypto.coins, crypto.usdkrw, crypto.status.fetchedAt) : null;
  return pageMetadata({
    title: coinQtyTitle(v, target),
    description: coinQtyDescription(v, target),
    path: `/crypto/${id}/${qty}`,
    keywords: coinQtyKeywords(target),
    noindex: !v,
  });
}

export default async function CoinQtyPage({ params }: PageProps<"/crypto/[id]/[qty]">) {
  const { id, qty } = await params;
  const target = parseQtySlug(id, qty);
  if (!target) notFound();

  const { def, amount } = target;
  const name = qtyCoinName(def);
  const label = qtyLabel(def, amount);
  const coinPath = coinHref(id);
  const path = `/crypto/${id}/${qty}`;
  const h1 = coinQtyH1(target);
  const crumbs = (
    <Breadcrumbs
      items={[
        { name: "코인 시세", href: "/crypto" },
        { name: `${name} 시세`, href: coinPath },
        { name: `${label} 가격`, href: path },
      ]}
    />
  );
  const hasAnalysis = await isChartAssetId(id);
  const related: RelatedLink[] = [
    { href: coinPath, label: `${name} 시세`, desc: `${name} 원화 가격·차트·추세 진단` },
    ...(hasAnalysis ? [{ href: `/analysis/${id}`, label: `${name} 차트 분석`, desc: "지지선·저항선으로 본 가격 흐름" }] : []),
    { href: "/crypto", label: "코인 시세 순위", desc: "시가총액 상위 100개 코인과 김프" },
  ];

  const crypto = await getCryptoData();
  const coin = crypto?.coins.find((c) => c.id === id);

  if (!crypto || !coin) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={h1} kicker={`${name} (${def.symbol}) · 수량별 원화 환산`} />
        <Callout tone="warn" title="시세 데이터를 불러오지 못했습니다">
          {name} 시세를 가져오지 못해 오늘 환산 금액을 표시할 수 없습니다. 잠시 후 다시 확인해 주세요.{" "}
          <Link href={coinPath} className="link">
            {name} 시세 보기
          </Link>
        </Callout>
        <CoinQtyLinks coinId={id} current={amount} />
        <RelatedLinks current={path} extra={related} />
        <Disclaimer />
      </div>
    );
  }

  const v = buildCoinQtyView(target, coin, crypto.coins, crypto.usdkrw, crypto.status.fetchedAt);
  const content = buildCoinQtyContent(v);
  const d1 = v.compare.find((c) => c.label === "24시간 전");
  const est = <Badge variant="warn">추정</Badge>;

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title={h1}
        kicker={`${name} (${def.symbol}) · ${v.listed ? "업비트 원화마켓 가격" : "글로벌 시세 × 원/달러 환율"} × ${qtyText(amount)} · 약 1분 간격 갱신`}
        priceLabel={`${label} 원화 가격 (${v.listed ? "업비트" : "환산"})`}
        price={Math.round(v.value) >= 100 ? Math.round(v.value) : v.value}
        changePct={d1?.pct}
        subs={[
          { label: "1개 가격", value: fmtKrw(v.unitKrw) },
          { label: "글로벌 시세 환산", value: wonExact(v.globalValue) },
          { label: "달러 가치", value: fmtUsd(v.usdValue) },
          { label: v.listed ? "김치프리미엄" : "업비트 시세", value: v.listed ? <PctText pct={v.kimchiPct} /> : "없음" },
        ]}
        status={crypto.status}
      >
        <p className="mt-3 text-sm text-sub">
          약 <strong className="text-ink">{krwWords(v.value)}</strong> · 등락률은 달러 가격 기준 24시간 변화입니다.
        </p>
      </PriceHero>

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={crypto.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="result" title={`${label} 원화 환산 결과`} subtitle="업비트 원화 가격과 글로벌 시세 환산 비교">
            <div className="card space-y-3">
              <StatGrid
                cols={3}
                items={[
                  { label: "업비트 원화 가격 기준", value: isNum(v.upbitValue) ? wonExact(v.upbitValue) : "업비트 시세 없음", sub: v.listed ? `1개 ${fmtKrw(coin.upbitKrw)}` : undefined },
                  { label: "글로벌 USD × 환율", value: wonExact(v.globalValue), sub: `1개 ${fmtUsd(coin.priceUsd)} × ${fmtNum(crypto.usdkrw, 2)}원` },
                  {
                    label: "김프 차이",
                    value: isNum(v.kimchiDiff) ? `${v.kimchiDiff > 0 ? "+" : v.kimchiDiff < 0 ? "-" : ""}${wonExact(Math.abs(v.kimchiDiff))}` : "-",
                    sub: isNum(v.kimchiPct) ? `김치프리미엄 ${fmtPct(v.kimchiPct)}` : undefined,
                  },
                  { label: "달러 가치", value: fmtUsd(v.usdValue) },
                  { label: "100만원으로 살 수 있는 수량", value: `${fmtQty(v.per1m)}개`, sub: "수수료 제외" },
                  ...(def.symbol === "BTC" ? [{ label: "사토시 환산", value: `${fmtNum(Math.round(amount * 1e8))} sat`, sub: "1 BTC = 1억 사토시" }] : []),
                ]}
              />
              <DataStatusNote status={crypto.status} />
            </div>
          </Section>

          <Section id="compare" title="24시간·7일·30일 전 같은 수량의 가치" subtitle={`${label}의 원화 가치 변화 (글로벌 시세 환산 기준)`} action={est}>
            {v.compare.length ? (
              <div className="card">
                <div className="table-scroll">
                  <table className="data-table">
                    <caption className="sr-only">기간별 같은 수량의 원화 가치 비교</caption>
                    <thead>
                      <tr>
                        <th scope="col">시점</th>
                        <th scope="col" className="text-right">
                          달러 가격 등락률
                        </th>
                        <th scope="col" className="text-right">
                          {label} 가치
                        </th>
                        <th scope="col" className="text-right">
                          지금과 차이
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th scope="row" className="text-left text-ink">
                          지금
                        </th>
                        <td className="num text-right text-muted">-</td>
                        <td className="num text-right font-semibold text-ink">{wonExact(v.globalValue)}</td>
                        <td className="num text-right text-muted">-</td>
                      </tr>
                      {v.compare.map((c) => (
                        <tr key={c.label}>
                          <th scope="row" className="text-left text-ink">
                            {c.label}
                          </th>
                          <td className="text-right">
                            <PctText pct={c.pct} />
                          </td>
                          <td className="num text-right text-sub">{wonExact(c.value)}</td>
                          <td className={`num text-right ${c.diff > 0 ? "text-up" : c.diff < 0 ? "text-down" : "text-muted"}`}>
                            {c.diff > 0 ? "+" : c.diff < 0 ? "-" : ""}
                            {wonExact(Math.abs(c.diff))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-muted">현재 글로벌 환산 금액을 각 기간의 달러 등락률로 거꾸로 계산한 추정치입니다. 환율 변동은 반영하지 않았으며 앞으로의 가격을 뜻하지 않습니다.</p>
              </div>
            ) : (
              <Callout tone="info" title="기간 비교를 제공하지 못하고 있습니다">
                {name}의 기간별 등락률 데이터가 없어 현재 환산 금액만 표시합니다.
              </Callout>
            )}
          </Section>

          <InsightList insights={content.notes} title={`${label} 가격 해설`} subtitle="오늘 시세로 계산한 수량별 설명" />

          <Section id="table" title={`${name} 수량별 원화 환산표`} subtitle="수량을 누르면 해당 수량의 환산 페이지로 이동합니다">
            <div className="card">
              <div className="table-scroll">
                <table className="data-table">
                  <caption className="sr-only">{name} 수량별 원화 환산</caption>
                  <thead>
                    <tr>
                      <th scope="col">수량</th>
                      <th scope="col" className="text-right">
                        원화 ({v.listed ? "업비트" : "환산"})
                      </th>
                      <th scope="col" className="text-right">
                        간단히
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.rows.map((r) => (
                      <tr key={r.amount} className={r.current ? "bg-accent-soft/40" : undefined}>
                        <th scope="row" className="text-left font-medium">
                          {r.current ? (
                            <span aria-current="page" className="text-ink">
                              {r.label}
                            </span>
                          ) : (
                            <Link href={r.path} prefetch={false} className="link">
                              {r.label}
                            </Link>
                          )}
                        </th>
                        <td className="num text-right text-ink">{wonExact(r.value)}</td>
                        <td className="num text-right text-sub">{krwWords(r.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Section>

          {v.others.length > 0 && (
            <Section id="others" title={`${krwWords(v.value)}이면 다른 코인은 몇 개?`} subtitle={`${label}와 같은 원화 금액으로 환산한 수량 (수수료 제외)`}>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {v.others.map((o) => (
                  <Link key={o.id} href={o.href} prefetch={false} className="card block p-3! hover:border-brand-2">
                    <p className="text-xs text-muted">{o.name}</p>
                    <p className="num mt-0.5 font-semibold text-ink">
                      {fmtQty(o.qty)} <span className="text-xs text-sub">{o.symbol}</span>
                    </p>
                  </Link>
                ))}
              </div>
            </Section>
          )}

          <AdSlot slot="middle" />
          <Faq items={content.faq} title={`${label} 가격 자주 묻는 질문`} />
        </div>

        <aside className="min-w-0 space-y-6">
          <Section title={`${name} 더 보기`}>
            <div className="card space-y-2 text-sm">
              <p>
                <Link href={coinPath} className="link">
                  {name} 시세·차트·추세 진단
                </Link>
              </p>
              {hasAnalysis && (
                <p>
                  <Link href={`/analysis/${id}`} className="link">
                    {name} 차트 분석
                  </Link>
                </p>
              )}
              <p>
                <Link href="/crypto/altseason" className="link">
                  알트코인 시즌 지수
                </Link>
              </p>
            </div>
          </Section>
          <AffiliateCard category="crypto" />
          <SubscribeBox source={`crypto-qty-${id}`} />
          <AdSlot slot="side" />
        </aside>
      </div>

      <CoinQtyLinks coinId={id} current={amount} />
      <RelatedLinks current={path} extra={related} />
      <Disclaimer
        extra={[
          "가상자산은 가격 변동이 매우 크고 원금 전부를 잃을 수 있으며 예금자보호 대상이 아닙니다.",
          "환산 금액은 시세 × 수량이며 실제 거래 금액은 수수료·호가 차이·체결 시점에 따라 달라집니다.",
        ]}
      />
    </div>
  );
}
