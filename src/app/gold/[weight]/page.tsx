import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getGoldData } from "@/lib/data/market";
import { fmtNum, fmtUsd } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { fmtRate } from "@/lib/analysis/content/fx";
import {
  GOLD_WEIGHTS,
  buildGoldWeightContent,
  buildGoldWeightView,
  goldWeightBySlug,
  goldWeightDescription,
  goldWeightH1,
  goldWeightPath,
  goldWeightTitle,
  won,
  wonRound,
} from "@/lib/analysis/content/convert";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks, type RelatedLink } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { InsightList } from "@/components/market/InsightList";
import { MiniQuote } from "@/components/market/MiniQuote";
import { PriceHero } from "@/components/market/PriceHero";
import { StatGrid } from "@/components/market/StatGrid";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { GoldCalculator } from "@/components/tools/GoldCalculator";
import { GoldWeightLinks } from "../_components/GoldWeightLinks";

export function generateStaticParams() {
  return GOLD_WEIGHTS.map((w) => ({ weight: w.slug }));
}

export async function generateMetadata({ params }: PageProps<"/gold/[weight]">): Promise<Metadata> {
  const { weight } = await params;
  const w = goldWeightBySlug(weight);
  if (!w) return pageMetadata({ title: "금시세", description: "요청한 금 무게 페이지를 찾을 수 없습니다.", path: "/gold", noindex: true });
  const gold = await getGoldData();
  const v = gold ? buildGoldWeightView(gold, w) : null;
  return pageMetadata({
    title: goldWeightTitle(w, v),
    description: goldWeightDescription(w, v),
    path: goldWeightPath(w),
    keywords: w.keywords,
  });
}

/** GoldCalculator presets: whole 돈 weights in 돈, gram pages in g. */
function calcDefaults(don: number): { weight: number; unit: "don" | "g" } {
  const isDon = Math.abs(don * 2 - Math.round(don * 2)) < 1e-9;
  return isDon ? { weight: don, unit: "don" } : { weight: Math.round(don * 3.75 * 1000) / 1000, unit: "g" };
}

export default async function GoldWeightPage({ params }: PageProps<"/gold/[weight]">) {
  const { weight } = await params;
  const w = goldWeightBySlug(weight);
  if (!w) notFound();

  const path = goldWeightPath(w);
  const crumbs = (
    <Breadcrumbs
      items={[
        { name: "금시세", href: "/gold" },
        { name: `${w.label} 가격`, href: path },
      ]}
    />
  );
  const related: RelatedLink[] = [
    { href: "/gold", label: "오늘 금시세", desc: "금 1돈 차트·추세 진단·왜 움직였나" },
    { href: "/exchange", label: "오늘 달러 환율", desc: "금값 환산에 쓰이는 원/달러 환율" },
    { href: "/analysis/gold", label: "금 차트 분석", desc: "지지선·저항선으로 본 국제 금값 흐름" },
  ];

  const gold = await getGoldData();
  const v = gold ? buildGoldWeightView(gold, w) : null;

  if (!gold || !v) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={goldWeightH1(w, null)} kicker={`${w.weightText} · 국제시세 환산`} />
        <Callout tone="warn" title="금 시세 데이터를 불러오지 못했습니다">
          국제 금값 또는 원/달러 환율 데이터를 가져오지 못해 {w.label} 가격을 표시할 수 없습니다. 잠시 후 다시 확인해 주세요.{" "}
          <Link href="/gold" className="link">
            오늘 금시세 보기
          </Link>
        </Callout>
        <GoldWeightLinks current={path} />
        <RelatedLinks current={path} extra={related} />
        <Disclaimer />
      </div>
    );
  }

  const content = buildGoldWeightContent(gold, v);
  const day = v.compare.find((c) => c.label === "전일");
  const est = <Badge variant="warn">추정</Badge>;
  const calc = calcDefaults(w.don);
  const spreadMid = (v.buyLow + v.buyHigh) / 2 - (v.sellLow + v.sellHigh) / 2;

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title={goldWeightH1(w, v)}
        kicker={`${w.weightText} · ${w.purity === "24K" ? "순금(24K)" : `${w.purity} 금 함량 기준`} · 국제시세 환산`}
        priceLabel={`${w.label} ${w.purity === "24K" ? "국제시세 환산가" : "금 함량 환산가"}`}
        price={Math.round(v.intl)}
        change={day && Math.abs(day.diff) >= 1 ? Math.round(day.diff) : undefined}
        changePct={day?.pct}
        subs={[
          { label: "팔 때 예상 (추정)", value: `${wonRound(v.sellLow)}~` },
          { label: "살 때 예상 (추정)", value: `${wonRound(v.buyLow)}~` },
          { label: "국제 금 (온스)", value: fmtUsd(gold.intl.price), pct: gold.intl.changePct },
          { label: "원/달러 환율", value: fmtRate(gold.usdkrw.price), pct: gold.usdkrw.changePct },
        ]}
        status={gold.status}
      >
        <p className="mt-3 text-xs text-muted">부가세·공임·수수료를 뺀 환산가입니다. 살 때·팔 때 가격은 통상 비용을 가정한 추정 범위입니다.</p>
      </PriceHero>

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={gold.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="price" title={`${w.label} 시세 한눈에`} subtitle="국제시세 환산가와 금은방 살 때·팔 때 예상 범위" action={<Badge variant="warn">살 때·팔 때는 추정</Badge>}>
            <div className="card space-y-3">
              <StatGrid
                cols={3}
                items={[
                  { label: "국제시세 환산", value: won(v.intl), sub: `${fmtNum(v.grams, 2)}g · ${w.purity}` },
                  { label: "팔 때 예상", value: `${wonRound(v.sellLow)}~${wonRound(v.sellHigh)}`, sub: "매입 공제 반영", tag: est },
                  { label: "살 때 예상", value: `${wonRound(v.buyLow)}~${wonRound(v.buyHigh)}`, sub: "부가세 10%·마진 반영", tag: est },
                  { label: "순금 1g 환산", value: won(gold.krwPerGram), sub: "국제시세 환산" },
                  { label: "순금 1돈 환산", value: won(gold.krwPerDon), sub: "3.75g" },
                  { label: "살 때·팔 때 차이", value: wonRound(spreadMid), sub: "중간값 기준", tag: est },
                ]}
              />
              <DataStatusNote status={gold.status} />
            </div>
          </Section>

          <Section id="compare" title="전일·1개월·1년 전과 비교" subtitle={`같은 ${w.label}의 국제시세 환산가 변화`}>
            {v.compare.length > 0 ? (
              <div className="card">
                <div className="table-scroll">
                  <table className="data-table">
                    <caption className="sr-only">기간별 환산가 비교</caption>
                    <thead>
                      <tr>
                        <th scope="col">시점</th>
                        <th scope="col" className="text-right">
                          환산가
                        </th>
                        <th scope="col" className="text-right">
                          오늘과 차이
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th scope="row" className="border-line/70! py-2.5! text-sm! text-ink!">
                          오늘
                        </th>
                        <td className="num text-right font-semibold text-ink">{won(v.intl)}</td>
                        <td className="num text-right text-muted">-</td>
                      </tr>
                      {v.compare.map((c) => (
                        <tr key={c.label}>
                          <th scope="row" className="border-line/70! py-2.5! text-sm! text-ink!">
                            {c.label}
                          </th>
                          <td className="num text-right text-sub">{won(c.value)}</td>
                          <td className={`num text-right ${c.diff > 0 ? "text-up" : c.diff < 0 ? "text-down" : "text-muted"}`}>
                            {c.diff > 0 ? "+" : c.diff < 0 ? "-" : ""}
                            {won(Math.abs(c.diff))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-muted">국제 금값과 원/달러 환율로 환산한 값의 비교이며 앞으로의 금값 방향을 뜻하지 않습니다.</p>
              </div>
            ) : (
              <Callout tone="info" title="기간 비교를 제공하지 못하고 있습니다">
                금 가격 이력을 불러오지 못해 오늘 환산가만 표시합니다.
              </Callout>
            )}
          </Section>

          <InsightList insights={content.notes} title={`${w.label} 알아둘 점`} subtitle="오늘 시세로 계산한 상황별 해설" />

          <Section id="purity" title={`순도별 ${w.weightText.split(" · ")[0]} 가격`} subtitle="24K·18K·14K — 금 함량 기준 환산과 살 때·팔 때 예상" action={<Badge variant="warn">추정</Badge>}>
            <div className="card">
              <div className="table-scroll">
                <table className="data-table">
                  <caption className="sr-only">순도별 환산가와 살 때·팔 때 예상 범위(추정)</caption>
                  <thead>
                    <tr>
                      <th scope="col">순도</th>
                      <th scope="col" className="text-right">
                        환산가
                      </th>
                      <th scope="col" className="text-right">
                        팔 때 (추정)
                      </th>
                      <th scope="col" className="text-right">
                        살 때 (추정)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.purity.map((r) => (
                      <tr key={r.purity} className={r.purity === w.purity ? "bg-accent-soft/40" : undefined}>
                        <th scope="row" className="border-line/70! py-2.5! text-sm! text-ink!">
                          {r.label}
                        </th>
                        <td className="num text-right font-semibold text-ink">{won(r.intl)}</td>
                        <td className="num text-right text-sub">
                          {wonRound(r.sellLow)}~{wonRound(r.sellHigh)}
                        </td>
                        <td className="num text-right text-sub">
                          {wonRound(r.buyLow)}~{wonRound(r.buyHigh)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <Callout tone="estimate" className="mt-3" title="추정 범위는 이렇게 계산합니다">
              살 때는 국제시세 환산가에 부가가치세 10%와 판매 마진을 더하고, 팔 때는 매입 업체의 정제·감정 비용과 매입 수수료를 뺀 값을 범위로 잡았습니다. 18K·14K는 금
              함량(75%·58.5%)만 반영했으며 공임과 추가 공제는 포함하지 않았습니다. 실제 가격은 업체 고시가와 제품 상태에 따라 다르니 거래 전 매장 가격을 확인하세요.
            </Callout>
          </Section>

          <Section id="calculator" title="내 금 계산기" subtitle="무게와 순도를 바꿔 팔 때·살 때 예상 금액을 계산합니다">
            <GoldCalculator
              krwPerDon={gold.krwPerDon}
              retail={gold.retail}
              defaultWeight={calc.weight}
              defaultUnit={calc.unit}
              defaultPurity={w.purity}
              asOf={gold.status.fetchedAt}
            />
          </Section>

          <GoldWeightLinks current={path} />

          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="함께 보는 시세">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              <MiniQuote name="금 1돈 환산" sub="순금 · 국제 환산" href="/gold" price={Math.round(gold.krwPerDon)} currency="KRW" changePct={gold.donChangePct} spark={gold.donHistory.slice(-30).map((p) => p[1])} />
              <MiniQuote name="원/달러 환율" href="/exchange" price={gold.usdkrw.price} currency="KRW" changePct={gold.usdkrw.changePct} spark={gold.usdkrw.history?.slice(-30).map((p) => p[1])} />
            </div>
          </Section>
          <AffiliateCard category="gold" />
          <SubscribeBox source={`gold-${w.slug}`} />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks current={path} extra={related} />
      <Disclaimer
        extra={[
          "이 페이지의 금 가격은 국제 금 선물 가격과 시장 환율로 환산한 값이며, KRX 금시장·한국금거래소 등의 국내 고시가와 다릅니다.",
          "살 때·팔 때 가격은 통상적인 부가세·마진·매입 공제를 가정한 추정치이며 거래 시점을 권유하지 않습니다.",
        ]}
      />
    </div>
  );
}
