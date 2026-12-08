import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getMetalsData } from "@/lib/data/market";
import { DON_GRAMS, SILVER_RETAIL } from "@/lib/data/universe";
import { fmtNum, fmtUsd } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { fmtRate } from "@/lib/analysis/content/fx";
import {
  SILVER_WEIGHTS,
  buildSilverWeightContent,
  buildSilverWeightView,
  gramsText,
  metalWeightRows,
  silverWeightBySlug,
  silverWeightDescription,
  silverWeightH1,
  silverWeightPath,
  silverWeightTitle,
  won,
  wonRound,
} from "@/lib/analysis/content/metals";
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
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { OtherMetalsLinks, SilverWeightLinks } from "../../precious-metals/_components/MetalLinks";
import { WeightTable } from "../../precious-metals/_components/WeightTable";

export function generateStaticParams() {
  return SILVER_WEIGHTS.map((w) => ({ weight: w.slug }));
}

export async function generateMetadata({ params }: PageProps<"/silver/[weight]">): Promise<Metadata> {
  const { weight } = await params;
  const w = silverWeightBySlug(weight);
  if (!w) return pageMetadata({ title: "은시세", description: "요청한 은 무게 페이지를 찾을 수 없습니다.", path: "/silver", noindex: true });
  const d = await getMetalsData();
  const v = d ? buildSilverWeightView(d, w) : null;
  return pageMetadata({
    title: silverWeightTitle(w, v),
    description: silverWeightDescription(w, v),
    path: silverWeightPath(w),
    keywords: w.keywords,
  });
}

/** Nearby weights shown in the comparison table (this page's weight highlighted). */
const NEIGHBORS = [
  { key: "don-1", label: "1돈 (3.75g)", grams: DON_GRAMS },
  { key: "don-10", label: "10돈 (37.5g)", grams: DON_GRAMS * 10 },
  { key: "gram-100", label: "100g", grams: 100 },
  { key: "gram-500", label: "500g", grams: 500 },
  { key: "kg-1", label: "1kg", grams: 1000 },
];

export default async function SilverWeightPage({ params }: PageProps<"/silver/[weight]">) {
  const { weight } = await params;
  const w = silverWeightBySlug(weight);
  if (!w) notFound();

  const path = silverWeightPath(w);
  const pageName = w.scene === "bar1kg" ? "실버바 1kg 가격" : `${w.label} 가격`;
  const crumbs = (
    <Breadcrumbs
      items={[
        { name: "은시세", href: "/silver" },
        { name: pageName, href: path },
      ]}
    />
  );
  const d = await getMetalsData();
  const v = d ? buildSilverWeightView(d, w) : null;
  const content = d && v ? buildSilverWeightContent(d, v) : null;

  const related: RelatedLink[] = [
    { href: "/silver", label: "오늘 은시세", desc: "은 1돈 차트·금은비·추세 진단" },
    ...(v?.goldHref ? [{ href: v.goldHref, label: `같은 무게 금 가격`, desc: `${gramsText(w.grams)} 순금 국제시세 환산과 살 때·팔 때 추정` }] : []),
    { href: "/precious-metals", label: "귀금속 시세 한눈에", desc: "금·은·백금·팔라듐 시세 비교" },
  ];

  if (!d || !v || !content) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={silverWeightH1(w, null)} kicker={`${w.weightText} · 국제시세 환산`} />
        <Callout tone="warn" title="은 시세 데이터를 불러오지 못했습니다">
          국제 은값 또는 원/달러 환율 데이터를 가져오지 못해 {w.label} 가격을 표시할 수 없습니다. 잠시 후 다시 확인해 주세요.{" "}
          <Link href="/silver" className="link">
            오늘 은시세 보기
          </Link>
        </Callout>
        <SilverWeightLinks current={path} />
        <RelatedLinks current={path} extra={related} />
        <Disclaimer />
      </div>
    );
  }

  const s = d.metals.silver!;
  const r = v.retail;
  const day = v.compare.find((c) => c.label === "전일");
  const est = <Badge variant="warn">추정</Badge>;
  const gap = (r.buyLow + r.buyHigh) / 2 - (r.sellLow + r.sellHigh) / 2;
  const rows = metalWeightRows(s, SILVER_RETAIL, NEIGHBORS.map((n) => ({ ...n, href: SILVER_WEIGHTS.some((x) => x.slug === n.key) && n.key !== w.slug ? `/silver/${n.key}` : undefined })));

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title={silverWeightH1(w, v)}
        kicker={`${gramsText(w.grams)} · ${w.weightText} · 순은(999) 국제시세 환산`}
        priceLabel={`${w.label} 국제시세 환산가`}
        price={Math.round(v.intl)}
        change={day && Math.abs(day.diff) >= 1 ? Math.round(day.diff) : undefined}
        changePct={day?.pct}
        subs={[
          { label: "팔 때 예상 (추정)", value: `${wonRound(r.sellLow)}~` },
          { label: "살 때 예상 (추정)", value: `${wonRound(r.buyLow)}~` },
          { label: "국제 은 (온스)", value: fmtUsd(s.usd), pct: s.spotOnly ? undefined : s.usdChangePct },
          { label: "원/달러 환율", value: fmtRate(d.usdkrw.price), pct: d.usdkrw.changePct },
        ]}
        status={d.status}
      >
        <p className="mt-3 text-xs text-muted">부가세·프리미엄·수수료를 뺀 환산가입니다. 살 때·팔 때 가격은 통상 비용을 가정한 추정 범위입니다.</p>
      </PriceHero>

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={d.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section id="price" title={`${w.label} 시세 한눈에`} subtitle="국제시세 환산가와 살 때·팔 때 예상 범위" action={<Badge variant="warn">살 때·팔 때는 추정</Badge>}>
            <div className="card space-y-3">
              <StatGrid
                cols={3}
                items={[
                  { label: "국제시세 환산", value: won(v.intl), sub: `${gramsText(w.grams)} · 순은` },
                  { label: "팔 때 예상", value: `${wonRound(r.sellLow)}~${wonRound(r.sellHigh)}`, sub: "매입 공제 반영", tag: est },
                  { label: "살 때 예상", value: `${wonRound(r.buyLow)}~${wonRound(r.buyHigh)}`, sub: "부가세 10%·프리미엄 반영", tag: est },
                  { label: "925 은제품 함량 가치", value: won(v.sterling), sub: "은 92.5% 기준" },
                  { label: "같은 무게 금", value: v.goldValue ? won(v.goldValue) : "-", sub: "순금 국제시세 환산" },
                  { label: "살 때·팔 때 차이", value: wonRound(gap), sub: "중간값 기준", tag: est },
                ]}
              />
              <DataStatusNote status={d.status} />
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
                <p className="mt-2 text-xs text-muted">국제 은값과 원/달러 환율로 환산한 값의 비교이며 앞으로의 은값 방향을 뜻하지 않습니다.</p>
              </div>
            ) : (
              <Callout tone="info" title="기간 비교를 제공하지 못하고 있습니다">
                은 가격 이력을 불러오지 못해 오늘 환산가만 표시합니다.
              </Callout>
            )}
          </Section>

          <InsightList insights={content.notes} title={`${w.label} 알아둘 점`} subtitle="오늘 시세로 계산한 상황별 해설" />

          <Section id="weights-table" title="다른 무게와 비교" subtitle="같은 시세로 환산한 무게별 은 가격" action={<Badge variant="warn">추정</Badge>}>
            <div className="card">
              <WeightTable rows={rows} caption="무게별 은 국제시세 환산가와 살 때·팔 때 예상 범위(추정)" highlight={w.slug} />
            </div>
            <Callout tone="estimate" className="mt-3" title="추정 범위는 이렇게 계산합니다">
              살 때는 국제시세 환산가에 부가가치세 10%와 통상 프리미엄을 더해 환산가의 약 {fmtNum(SILVER_RETAIL.buyLow * 100, 0)}~{fmtNum(SILVER_RETAIL.buyHigh * 100, 0)}%로, 팔 때는 매입
              공제를 반영해 약 {fmtNum(SILVER_RETAIL.sellLow * 100, 0)}~{fmtNum(SILVER_RETAIL.sellHigh * 100, 0)}%로 잡았습니다. 실제 가격은 제조사·판매처·수량에 따라 다르니 거래 전 고시가를 확인하세요.
            </Callout>
          </Section>

          {v.goldHref && (
            <Callout tone="info" title="같은 무게 금 가격도 확인해 보세요">
              {gramsText(w.grams)} 순금의 국제시세 환산과 금은방 살 때·팔 때 추정은{" "}
              <Link href={v.goldHref} className="link">
                같은 무게 금 가격
              </Link>
              에서, 금 전체 흐름은{" "}
              <Link href="/gold" className="link">
                오늘 금시세
              </Link>
              에서 볼 수 있습니다.
            </Callout>
          )}

          <SilverWeightLinks current={path} />
          <OtherMetalsLinks />

          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="함께 보는 시세">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              <MiniQuote name="은 1돈 환산" sub="순은 · 국제 환산" href="/silver" price={Math.round(s.krwPerDon)} currency="KRW" changePct={s.spotOnly ? undefined : s.krwChangePct} spark={s.gramHistory.slice(-30).map((p) => p[1])} />
              {d.metals.gold && (
                <MiniQuote name="금 1돈 환산" sub="순금 · 국제 환산" href="/gold" price={Math.round(d.metals.gold.krwPerDon)} currency="KRW" changePct={d.metals.gold.krwChangePct} spark={d.metals.gold.gramHistory.slice(-30).map((p) => p[1])} />
              )}
              <MiniQuote name="원/달러 환율" href="/exchange" price={d.usdkrw.price} currency="KRW" changePct={d.usdkrw.changePct} spark={d.usdkrw.history?.slice(-30).map((p) => p[1])} />
            </div>
          </Section>
          <SubscribeBox source={`silver-${w.slug}`} />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks current={path} extra={related} />
      <Disclaimer
        extra={[
          "이 페이지의 은 가격은 국제 은 선물(COMEX) 가격과 시장 환율로 환산한 값이며, 국내 판매처 고시가와 다릅니다.",
          "살 때·팔 때 가격은 부가세 10%와 통상 프리미엄·매입 공제를 가정한 추정치이며 거래 시점을 권유하지 않습니다.",
        ]}
      />
    </div>
  );
}
