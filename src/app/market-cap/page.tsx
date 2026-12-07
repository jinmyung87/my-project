import type { Metadata } from "next";
import { getMarketCapData } from "@/lib/data/market";
import { GOLD_ABOVE_GROUND_TONNES, SILVER_ABOVE_GROUND_TONNES } from "@/lib/data/universe";
import { KIND_LABEL, buildMarketCapContent, capFacts, countryMeta } from "@/lib/analysis/content/marketcap";
import { fmtKrw, fmtKrwUnit, fmtKstDay, fmtMoney, fmtNum, fmtPct, fmtUsdUnit, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import type { AssetCap } from "@/lib/types";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { Toc } from "@/components/ui/Toc";
import { ImpactCards } from "@/components/market/ImpactCards";
import { InsightList } from "@/components/market/InsightList";
import { PriceHero, type HeroSub } from "@/components/market/PriceHero";
import { SortableTable, type SortableHeader, type SortableRow } from "@/components/market/SortableTable";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";

const PATH = "/market-cap";
const H1 = "시가총액 순위";
const TITLE = "시가총액 순위 — 세계 자산·미국·한국 기업·코인 시총 TOP";
const KEYWORDS = ["시가총액 순위", "시총 순위", "세계 시가총액 순위", "코스피 시총 순위", "미국 시총 순위", "코인 시총 순위", "세계 자산 순위"];

const HEADERS: SortableHeader[] = [
  { label: "순위", align: "right", sortable: true },
  { label: "이름" },
  { label: "국가·구분", hideOnMobile: true },
  { label: "시가총액", align: "right", sortable: true },
  { label: "가격", align: "right", hideOnMobile: true },
  { label: "등락률", align: "right", sortable: true },
];

/** Plain-data rows for SortableTable (formatted on the server). */
function capRows(list: AssetCap[]): SortableRow[] {
  return list.map((a, i) => {
    const c = countryMeta(a.country);
    return {
      key: a.key,
      href: a.href,
      cells: [
        { text: String(i + 1), sort: i + 1 },
        { text: a.name, sub: a.symbol ?? a.nameEn, image: a.kind === "crypto" ? a.image : undefined, badge: a.estimated ? "추정" : undefined },
        // 미국 증시에는 해외 기업의 상장 주식(ADR 등)도 섞여 있어 '미국 기업'이 아니라 '미국 상장'으로 적는다.
        { text: `${c.flag} ${a.kind === "stock" && a.country === "US" ? "미국 상장" : c.name}`, sub: KIND_LABEL[a.kind] },
        { text: fmtKrwUnit(a.marketCapKrw), sort: a.marketCapUsd, sub: fmtUsdUnit(a.marketCapUsd) },
        { text: fmtMoney(a.price, a.priceCurrency) },
        { text: fmtPct(a.changePct), sort: a.changePct, tone: toneOf(a.changePct) },
      ],
    };
  });
}

function CapTable({ caption, list, pageSize }: { caption: string; list: AssetCap[]; pageSize?: number }) {
  if (!list.length) return <p className="card text-sm text-muted">데이터를 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요.</p>;
  return <SortableTable caption={caption} headers={HEADERS} rows={capRows(list)} linkCol={1} pageSize={pageSize} />;
}

export async function generateMetadata(): Promise<Metadata> {
  const data = await getMarketCapData();
  const f = capFacts(data);
  const bits: string[] = [];
  if (data && f.top) bits.push(`세계 자산 1위 ${f.top.name} ${fmtKrwUnit(f.top.marketCapKrw)}`);
  if (data && f.btc && f.btcRank) bits.push(`비트코인 ${f.btcRank}위`);
  if (data && f.krTop) bits.push(`한국 1위 ${f.krTop.name} ${fmtKrwUnit(f.krTop.marketCapKrw)}(추정)`);
  const description =
    data && bits.length
      ? `${fmtKstDay(data.status.fetchedAt)} 기준 ${bits.join(", ")}. 금·은, 미국·한국 기업, 코인을 한 표에서 원화와 달러로 비교하는 시가총액 순위입니다.`
      : "금·은, 미국·한국 기업, 코인을 한 표에서 원화와 달러로 비교하는 세계 자산 시가총액 순위입니다.";
  return pageMetadata({ title: TITLE, description, path: PATH, keywords: KEYWORDS });
}

export default async function MarketCapPage() {
  const data = await getMarketCapData();
  const content = buildMarketCapContent(data);
  const crumbs = <Breadcrumbs items={[{ name: "시가총액 순위", href: PATH }]} />;

  if (!data) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={H1} kicker="세계 자산 · 미국 · 한국 · 코인" />
        <Callout tone="warn" title="데이터를 불러오지 못했습니다">
          시세 제공처에 일시적으로 연결하지 못해 순위를 계산할 수 없습니다. 잠시 뒤 새로고침하면 다시 표시됩니다.
        </Callout>
        <Faq items={content.faq} />
        <RelatedLinks current={PATH} />
        <Disclaimer />
      </div>
    );
  }

  const f = capFacts(data);
  const subs: HeroSub[] = [];
  if (f.top) subs.push({ label: `세계 1위 · ${f.top.name}`, value: fmtKrwUnit(f.top.marketCapKrw), pct: f.top.changePct });
  if (f.topCompany && f.topCompany.key !== f.top?.key) subs.push({ label: `기업 1위 · ${f.topCompany.name}`, value: fmtKrwUnit(f.topCompany.marketCapKrw), pct: f.topCompany.changePct });
  if (f.btc) subs.push({ label: `비트코인${f.btcRank ? ` · 세계 ${f.btcRank}위` : ""}`, value: fmtKrwUnit(f.btc.marketCapKrw), pct: f.btc.changePct });
  if (f.krTop) subs.push({ label: `한국 1위 · ${f.krTop.name} (추정)`, value: fmtKrwUnit(f.krTop.marketCapKrw), pct: f.krTop.changePct });

  const toc = [
    { id: "world", label: `세계 자산 TOP ${data.world.length}` },
    { id: "us", label: "미국 상장 기업" },
    { id: "kr", label: "한국 기업(추정)" },
    { id: "crypto", label: "코인" },
    { id: "insights", label: "순위 해설" },
    { id: "impact", label: "내게 미치는 영향" },
    { id: "faq", label: "FAQ" },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero title={H1} kicker={`세계 자산 · 미국 · 한국 · 코인 — 원/달러 ${fmtKrw(data.usdkrw)} 기준 원화 환산`} subs={subs} status={data.status} />

      <SummaryLines lines={content.summary} asOf={data.status.fetchedAt} />
      <Toc items={toc} />
      <AdSlot slot="top" />

      <Callout tone="estimate" title="추정치 안내">
        금·은 시가총액은 지상 재고 추정량(금 약 {fmtNum(GOLD_ABOVE_GROUND_TONNES)}톤, 은 약 {fmtNum(SILVER_ABOVE_GROUND_TONNES)}톤)에 국제 가격을 곱한 값이고, 한국 기업과 아람코·텐센트는
        상장주식수(추정) × 현재가로 계산했습니다. 표에서 ‘추정’ 표시가 붙은 값은 공식 수치와 다를 수 있습니다.
      </Callout>

      <Section id="world" title={`세계 자산 시가총액 TOP ${data.world.length}`} subtitle="금·은, 코인(스테이블코인 제외), 미국·한국·일부 해외 기업을 달러 시가총액 순으로 정렬했습니다.">
        <CapTable caption="세계 자산 시가총액 순위" list={data.world} />
      </Section>

      <InsightList insights={content.insights} title="순위 해설" subtitle="표의 숫자로 계산한 비교입니다." />

      <Section id="us" title="미국 상장 기업 시가총액 순위" subtitle="미국 증시에 상장된 시가총액 상위 기업입니다. 해외 기업의 미국 상장 주식(ADR 등)도 포함됩니다.">
        <CapTable caption="미국 상장 기업 시가총액 순위" list={data.us} />
      </Section>

      <Section id="kr" title="한국 기업 시가총액 순위 (추정)" subtitle="상장주식수(추정) × 현재가 기준입니다. 우선주 포함 여부 등에 따라 한국거래소 공식 순위와 다를 수 있습니다.">
        <CapTable caption="한국 기업 시가총액 순위 (추정)" list={data.kr} pageSize={20} />
      </Section>

      <AdSlot slot="middle" />

      <Section id="crypto" title="코인 시가총액 순위" subtitle="가격 × 유통량 기준 상위 코인입니다. 이름을 누르면 코인별 시세 페이지로 이동합니다.">
        <CapTable caption="코인 시가총액 순위" list={data.crypto} pageSize={30} />
      </Section>

      <ImpactCards impacts={content.impacts} />
      <Faq items={content.faq} />
      <SubscribeBox source="market-cap" />

      <RelatedLinks
        current={PATH}
        extra={[
          { href: "/stocks", label: "주식 시세", desc: "코스피·코스닥·미국 지수와 국내외 시총 상위 종목" },
          { href: "/crypto", label: "코인 시세", desc: "시가총액 상위 코인의 원화 시세와 김치 프리미엄" },
        ]}
      />
      <Disclaimer
        extra={[
          "금·은 시가총액은 지상 재고 추정량 × 국제 가격으로 계산한 추정치입니다.",
          "한국 기업과 일부 해외 기업의 시가총액은 상장주식수(추정) × 현재가로 계산한 추정치입니다.",
        ]}
      />
    </div>
  );
}
