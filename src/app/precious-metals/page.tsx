import type { Metadata } from "next";
import Link from "next/link";
import { getMetalsData } from "@/lib/data/market";
import { DON_GRAMS } from "@/lib/data/universe";
import { fmtKstDate, fmtNum, fmtPct, fmtUsd, isNum, toneClass, toneOf } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { fmtRate } from "@/lib/analysis/content/fx";
import { METAL_DEFS, METAL_ORDER, buildMetalsHubContent, goldVsSilverLine, metalReturns, silverWeightLinks, won } from "@/lib/analysis/content/metals";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { PriceHero } from "@/components/market/PriceHero";
import { Sparkline } from "@/components/market/Sparkline";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SubscribeBox } from "@/components/retention/SubscribeBox";

const TITLE = "귀금속 시세 한눈에 — 금·은·백금·팔라듐 오늘 가격";
const KEYWORDS = ["귀금속 시세", "오늘 귀금속 시세", "금 은 시세", "금은 시세", "백금 팔라듐 시세", "귀금속 가격", "금 은 수익률 비교"];

export async function generateMetadata(): Promise<Metadata> {
  const d = await getMetalsData();
  const parts = d ? METAL_ORDER.filter((k) => d.metals[k]).map((k) => `${METAL_DEFS[k].name} 1g ${won(d.metals[k]!.krwPerGram)}`) : [];
  return pageMetadata({
    title: TITLE,
    description: parts.length
      ? `${fmtKstDate(d!.status.fetchedAt)} 국제시세 환산 ${parts.join(", ")}. 금·은·백금·팔라듐 시세를 1g·1돈 원화로 비교하고 금 vs 은 1년 수익률을 보여 줍니다.`
      : "금·은·백금·팔라듐 국제시세를 1g·1돈 원화 가격으로 환산해 한눈에 비교하고, 금과 은의 1년 수익률을 비교합니다.",
    path: "/precious-metals",
    keywords: KEYWORDS,
  });
}

const GOLD_SUB = [
  { href: "/gold/don-1", label: "금 1돈" },
  { href: "/gold/don-10", label: "금 10돈" },
  { href: "/gold/kg-1", label: "골드바 1kg" },
];

export default async function PreciousMetalsPage() {
  const d = await getMetalsData();
  const crumbs = <Breadcrumbs items={[{ name: "귀금속 시세", href: "/precious-metals" }]} />;

  if (!d) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title="귀금속 시세 한눈에" kicker="금·은·백금·팔라듐 국제시세 환산" />
        <Callout tone="warn" title="귀금속 시세 데이터를 불러오지 못했습니다">
          원/달러 환율 데이터를 가져오지 못해 원화 환산가를 표시할 수 없습니다. 잠시 후 다시 확인해 주세요.
        </Callout>
        <MetalDirectory />
        <RelatedLinks current="/precious-metals" />
        <Disclaimer />
      </div>
    );
  }

  const content = buildMetalsHubContent(d);
  const returns = metalReturns(d);
  const gvs = goldVsSilverLine(returns);

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title="귀금속 시세 한눈에 — 금·은·백금·팔라듐"
        kicker="국제시세 환산 · 1g·1돈 원화 가격"
        subs={[
          { label: "원/달러 환율", value: fmtRate(d.usdkrw.price), pct: d.usdkrw.changePct },
          ...(isNum(d.goldSilverRatio) ? [{ label: "금은비", value: fmtNum(d.goldSilverRatio, 1) }] : []),
        ]}
        status={d.status}
      />

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={d.status.fetchedAt} />

      <Section id="cards" title="오늘 귀금속 시세" subtitle={`국제 시세(달러/트로이온스)를 원화 1g·1돈(${DON_GRAMS}g)으로 환산`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {METAL_ORDER.map((k) => {
            const def = METAL_DEFS[k];
            const m = d.metals[k];
            if (!m) {
              return (
                <div key={k} className="card">
                  <h3 className="text-base font-bold text-ink">
                    <Link href={def.path} className="hover:underline">
                      {def.name} 시세
                    </Link>
                  </h3>
                  <p className="mt-2 text-sm text-muted">{def.intlName} 데이터를 아직 받아 오지 못했습니다. 데이터가 들어오면 이곳에 표시됩니다.</p>
                </div>
              );
            }
            const tone = m.spotOnly ? "flat" : toneOf(m.krwChangePct);
            return (
              <Link key={k} href={def.path} className="card block transition hover:border-brand-2/40">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-ink">{def.name} 시세</h3>
                    <p className="text-xs text-muted">{def.market}</p>
                  </div>
                  {m.gramHistory.length > 10 && <Sparkline values={m.gramHistory.slice(-60).map((p) => p[1])} tone={tone} label={`${def.name} 최근 추이`} />}
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-muted">1g</dt>
                    <dd className="num font-semibold text-ink">{won(m.krwPerGram)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">1돈</dt>
                    <dd className="num font-semibold text-ink">{won(m.krwPerDon)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">온스당</dt>
                    <dd className="num text-sub">{fmtUsd(m.usd)}</dd>
                  </div>
                </dl>
                <p className={`num mt-2 text-sm ${toneClass(tone)}`}>{m.spotOnly ? "전일 대비 -" : `원화 환산 전일 대비 ${fmtPct(m.krwChangePct)}`}</p>
              </Link>
            );
          })}
        </div>
        {d.missing.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            {d.missing.map((k) => METAL_DEFS[k].name).join("·")} 시세는 데이터가 없어 표시하지 않았습니다.
          </p>
        )}
        <DataStatusNote status={d.status} className="mt-3" />
      </Section>

      <Section id="returns" title="금 vs 은 1년 수익률" subtitle="국제시세 기준 기간 수익률 비교 (과거 기록이며 미래 수익을 뜻하지 않음)">
        {returns.length > 0 ? (
          <div className="card">
            {gvs && <p className="mb-3 text-sm leading-6 text-sub">{gvs}</p>}
            <div className="table-scroll">
              <table className="data-table">
                <caption className="sr-only">귀금속별 1개월·1년 수익률</caption>
                <thead>
                  <tr>
                    <th scope="col">귀금속</th>
                    <th scope="col" className="text-right">
                      1개월 (달러)
                    </th>
                    <th scope="col" className="text-right">
                      1년 (달러)
                    </th>
                    <th scope="col" className="text-right">
                      1년 (원화 환산)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {returns.map((r) => (
                    <tr key={r.key}>
                      <th scope="row" className="border-line/70! py-2.5! text-sm! text-ink!">
                        <Link href={METAL_DEFS[r.key].path} className="link">
                          {r.name}
                        </Link>
                      </th>
                      <td className={`num text-right ${toneClass(toneOf(r.d30))}`}>{isNum(r.d30) ? fmtPct(r.d30, 1) : "-"}</td>
                      <td className={`num text-right ${toneClass(toneOf(r.d365))}`}>{isNum(r.d365) ? fmtPct(r.d365, 1) : "-"}</td>
                      <td className={`num text-right ${toneClass(toneOf(r.krwD365))}`}>{isNum(r.krwD365) ? fmtPct(r.krwD365, 1) : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted">선물 최근월물 일별 종가 기준이며 보관·거래 비용과 부가세는 반영하지 않았습니다. 과거 수익률은 앞으로의 수익을 보장하지 않습니다.</p>
          </div>
        ) : (
          <Callout tone="info" title="수익률 비교를 제공하지 못하고 있습니다">
            가격 이력을 불러오지 못해 기간 수익률을 계산하지 못했습니다.
          </Callout>
        )}
      </Section>

      <MetalDirectory />

      <AdSlot slot="middle" />
      <Faq items={content.faq} />
      <SubscribeBox source="precious-metals" />
      <RelatedLinks current="/precious-metals" />
      <Disclaimer
        extra={[
          "이 페이지의 가격은 국제 선물(COMEX·NYMEX) 가격과 시장 환율로 환산한 값이며, 국내 판매처 고시가와 다릅니다.",
          "실물 귀금속 거래에는 부가세 10%와 판매·매입 비용이 붙습니다. 특정 금속이나 거래 시점을 권유하지 않습니다.",
        ]}
      />
    </div>
  );
}

/** 금속별 세부 페이지 링크 (시세와 무관하게 항상 렌더). */
function MetalDirectory() {
  return (
    <Section id="directory" title="귀금속별 자세히 보기" subtitle="무게별 가격과 살 때·팔 때 추정">
      <div className="card space-y-3 text-sm">
        <div>
          <Link href="/gold" className="link font-semibold">
            금시세
          </Link>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {GOLD_SUB.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="chip hover:border-brand-2/40 hover:text-ink">
                  {l.label} 가격
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <Link href="/silver" className="link font-semibold">
            은시세
          </Link>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {silverWeightLinks().map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="chip hover:border-brand-2/40 hover:text-ink">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <p>
          <Link href="/platinum" className="link font-semibold">
            백금 시세
          </Link>{" "}
          ·{" "}
          <Link href="/palladium" className="link font-semibold">
            팔라듐 시세
          </Link>
        </p>
      </div>
    </Section>
  );
}
