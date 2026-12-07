import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFxData } from "@/lib/data/market";
import { fmtNum, fmtPct } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { currencyProfile, fmtRate } from "@/lib/analysis/content/fx";
import {
  buildFxAmountContent,
  buildFxAmountView,
  fxAmountDescription,
  fxAmountH1,
  fxAmountKeywords,
  fxAmountParams,
  fxAmountTitle,
  fxAmt,
  krwLabel,
  parseAmountSlug,
  won,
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
import { ExchangeCalculator } from "@/components/tools/ExchangeCalculator";
import { toExchangeRates } from "@/components/tools/calc";
import { ConvertLinks } from "../../_components/ConvertLinks";

export function generateStaticParams() {
  return fxAmountParams();
}

export async function generateMetadata({ params }: PageProps<"/exchange/[currency]/[amount]">): Promise<Metadata> {
  const { currency, amount } = await params;
  const target = parseAmountSlug(currency, amount);
  if (!target) return pageMetadata({ title: "환율 환산", description: "요청한 환산 페이지를 찾을 수 없습니다.", path: "/exchange", noindex: true });
  const fx = await getFxData();
  const rate = fx?.rates.find((r) => r.code === target.def.code);
  const v = fx && rate ? buildFxAmountView(fx, rate, target) : null;
  return pageMetadata({
    title: fxAmountTitle(v, target),
    description: fxAmountDescription(v, target),
    path: `/exchange/${target.def.slug}/${amount}`,
    keywords: fxAmountKeywords(target),
  });
}

const spark = (history: [number, number][] | undefined) => history?.slice(-30).map((p) => p[1]);

export default async function AmountPage({ params }: PageProps<"/exchange/[currency]/[amount]">) {
  const { currency, amount } = await params;
  const target = parseAmountSlug(currency, amount);
  if (!target) notFound();

  const { def, kind } = target;
  const p = currencyProfile(def);
  const isUsd = def.code === "USD";
  const parent = `/exchange/${def.slug}`;
  const path = `${parent}/${amount}`;
  const h1 = fxAmountH1(target);
  const crumbs = (
    <Breadcrumbs
      items={[
        { name: "환율", href: "/exchange" },
        { name: isUsd ? "달러 환전·환산표" : `${p.short} 환율`, href: parent },
        { name: h1.split(" — ")[0], href: path },
      ]}
    />
  );
  const related: RelatedLink[] = [
    { href: parent, label: isUsd ? "달러 환전·환산표" : `오늘 ${p.short} 환율`, desc: `${p.short} 차트·추세 진단·현찰 살 때/팔 때 추정 환율` },
    { href: "/exchange", label: "오늘 달러 환율·전체 환율", desc: "모든 통화의 매매기준율과 현찰 추정 환율" },
    ...(isUsd ? [{ href: "/analysis/usdkrw", label: "원/달러 차트 분석", desc: "지지선·저항선으로 본 원/달러 환율 흐름" }] : []),
  ];

  const fx = await getFxData();
  const rate = fx?.rates.find((r) => r.code === def.code);

  if (!fx || !rate) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {crumbs}
        <PriceHero title={h1} kicker={`${def.name} (${def.code}) · 매매기준율 환산`} />
        <Callout tone="warn" title="환율 데이터를 불러오지 못했습니다">
          {def.name}({def.code}) 환율 데이터를 가져오지 못해 오늘 환산 금액을 표시할 수 없습니다. 잠시 후 다시 확인해 주세요.{" "}
          <Link href={parent} className="link">
            {p.short} 환율 보기
          </Link>
        </Callout>
        <ConvertLinks def={def} current={path} />
        <RelatedLinks current={path} extra={related} />
        <Disclaimer />
      </div>
    );
  }

  const v = buildFxAmountView(fx, rate, target);
  const content = buildFxAmountContent(fx, v);
  const isFx = kind === "fx";
  const day = v.compare.find((c) => c.label === "전일");
  const est = <Badge variant="warn">추정</Badge>;
  const fmtV = (n: number) => (isFx ? won(n) : fxAmt(n, def));
  // 외화 → 원화 pages prefill the foreign amount exactly (defaultFx); calcKrw is only the fallback.
  const calcKrw = isFx ? Math.max(1, Math.round(v.cashBuy)) : target.amount;

  return (
    <div className="space-y-6 sm:space-y-8">
      {crumbs}
      <PriceHero
        title={h1}
        kicker={`${def.name} (${def.code}) · 매매기준율 ${p.unitLabel} ${fmtRate(rate.price)}`}
        priceLabel={isFx ? `${v.label} 원화 환산 (매매기준율)` : undefined}
        price={isFx ? Math.round(v.base) : undefined}
        change={isFx && day && Math.abs(day.diff) >= 1 ? Math.round(day.diff) : undefined}
        changePct={isFx && day ? day.pct : undefined}
        subs={[
          { label: "현찰 살 때 (추정)", value: fmtV(v.cashBuy) },
          { label: isFx ? "현찰 팔 때 (추정)" : "팔아서 이만큼 받으려면 (추정)", value: fmtV(v.cashSell) },
          { label: "송금 보낼 때 (추정)", value: fmtV(v.wireSend) },
          { label: `우대 90% 살 때 (추정)`, value: fmtV(v.pref90) },
        ]}
        status={fx.status}
      >
        {!isFx && (
          <div className="mt-3">
            <p className="text-sm text-sub">{krwLabel(target.amount)} → {p.short} (매매기준율)</p>
            <p className="num mt-0.5 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{fxAmt(v.base, def)}</p>
          </div>
        )}
        <p className="mt-3 text-xs text-muted">현찰·송금 금액은 통상적인 은행 스프레드를 적용한 추정치이며 실제 은행 고시 환율과 다를 수 있습니다.</p>
      </PriceHero>

      <AdSlot slot="top" />
      <SummaryLines lines={content.summary} asOf={fx.status.fetchedAt} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          <Section
            id="result"
            title={isFx ? `${v.label} 원화 환산 결과` : `${krwLabel(target.amount)} ${p.short} 환산 결과`}
            subtitle="매매기준율과 은행 환전·송금 방식별 금액"
            action={<Badge variant="warn">현찰·송금은 추정</Badge>}
          >
            <div className="card space-y-3">
              <StatGrid
                cols={3}
                items={[
                  { label: "매매기준율 환산", value: fmtV(v.base), sub: `${p.unitLabel} ${fmtRate(rate.price)}` },
                  { label: isFx ? "현찰 살 때 (내는 원화)" : "현찰 살 때 (받는 외화)", value: fmtV(v.cashBuy), sub: `${p.unitLabel} ${fmtRate(rate.cashBuy)}`, tag: est },
                  { label: isFx ? "현찰 팔 때 (받는 원화)" : `${krwLabel(target.amount)} 받으려면 팔 외화`, value: fmtV(v.cashSell), sub: `${p.unitLabel} ${fmtRate(rate.cashSell)}`, tag: est },
                  { label: "송금 보낼 때", value: fmtV(v.wireSend), sub: `${p.unitLabel} ${fmtRate(rate.wireSend)}`, tag: est },
                  { label: "현찰 살 때 · 우대 50%", value: fmtV(v.pref50), sub: "스프레드 절반", tag: est },
                  { label: "현찰 살 때 · 우대 90%", value: fmtV(v.pref90), sub: "스프레드 10%만", tag: est },
                ]}
              />
              <DataStatusNote status={fx.status} />
            </div>
            <Callout tone="estimate" className="mt-3">
              현찰·송금 금액은 매매기준율에 {p.short}의 통상 스프레드(현찰 {fmtPct(def.cashSpread * 100, 2, false)}, 송금 {fmtPct(def.wireSpread * 100, 2, false)})를 적용한
              추정치입니다. 우대 50%는 이 스프레드의 절반만 낸다는 뜻입니다. 은행·환전 방법마다 실제 환율이 다르므로 환전 전에 고시 환율을 확인하세요.
            </Callout>
          </Section>

          <Section id="compare" title="전일·1주·1개월 전과 비교" subtitle={isFx ? `같은 ${v.label}의 원화 가치 변화 (매매기준율 기준)` : `같은 ${krwLabel(target.amount)}으로 바꿀 수 있던 ${p.short}`}>
            {v.compare.length > 0 ? (
              <div className="card">
                <div className="table-scroll">
                  <table className="data-table">
                    <caption className="sr-only">기간별 환율과 환산 금액 비교</caption>
                    <thead>
                      <tr>
                        <th scope="col">시점</th>
                        <th scope="col" className="text-right">
                          환율 ({p.unitLabel})
                        </th>
                        <th scope="col" className="text-right">
                          환산 금액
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
                        <td className="num text-right text-sub">{fmtRate(rate.price)}</td>
                        <td className="num text-right font-semibold text-ink">{fmtV(v.base)}</td>
                        <td className="num text-right text-muted">-</td>
                      </tr>
                      {v.compare.map((c) => (
                        <tr key={c.label}>
                          <th scope="row" className="border-line/70! py-2.5! text-sm! text-ink!">
                            {c.label}
                          </th>
                          <td className="num text-right text-sub">{fmtRate(c.rate)}</td>
                          <td className="num text-right text-sub">{fmtV(c.value)}</td>
                          <td className={`num text-right ${c.diff > 0 ? "text-up" : c.diff < 0 ? "text-down" : "text-muted"}`}>
                            {c.diff > 0 ? "+" : c.diff < 0 ? "-" : ""}
                            {fmtV(Math.abs(c.diff))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-muted">지난 환율과의 비교이며 앞으로의 환율 방향을 뜻하지 않습니다.</p>
              </div>
            ) : (
              <Callout tone="info" title="기간 비교를 제공하지 못하고 있습니다">
                {p.short}의 일별 환율 이력을 불러오지 못해 오늘 매매기준율 기준 환산만 표시합니다.
              </Callout>
            )}
          </Section>

          <InsightList insights={content.notes} title={isFx ? `${v.label} 환전 전에 알아둘 점` : `${krwLabel(target.amount)} 환전 전에 알아둘 점`} subtitle="오늘 환율로 계산한 금액별 해설" />

          <Section id="table" title={isFx ? `${p.short} 금액별 원화 환산표` : `원화 금액별 ${p.short} 환산표`} subtitle="금액을 누르면 해당 금액의 환산 페이지로 이동합니다" action={<Badge variant="warn">현찰은 추정</Badge>}>
            <div className="card">
              <div className="table-scroll">
                <table className="data-table">
                  <caption className="sr-only">금액별 매매기준율·현찰 살 때 환산</caption>
                  <thead>
                    <tr>
                      <th scope="col">{isFx ? `${p.short} 금액` : "원화 금액"}</th>
                      <th scope="col" className="text-right">
                        매매기준율 환산
                      </th>
                      <th scope="col" className="text-right">
                        현찰 살 때 (추정)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.rows.map((r) => (
                      <tr key={r.amount} className={r.current ? "bg-accent-soft/40" : undefined}>
                        <th scope="row" className="border-line/70! py-2.5! text-sm! text-ink!">
                          {r.current ? (
                            <span aria-current="page">{r.label}</span>
                          ) : (
                            <Link href={r.path} className="link">
                              {r.label}
                            </Link>
                          )}
                        </th>
                        <td className={`num text-right ${r.current ? "font-semibold text-ink" : "text-sub"}`}>{fmtV(r.value)}</td>
                        <td className="num text-right text-sub">
                          {isFx ? won((r.amount / rate.unit) * rate.cashBuy) : fxAmt((r.amount / rate.cashBuy) * rate.unit, def)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Section>

          <Section id="calculator" title={`${p.short} 환전 계산기`} subtitle="금액과 환율 우대율을 바꿔 가며 받는 금액과 아끼는 금액을 계산합니다">
            <ExchangeCalculator rates={toExchangeRates(fx.rates)} defaultCode={def.code} defaultKrw={calcKrw} defaultFx={isFx ? target.amount : undefined} defaultPreference={isFx ? 0 : 50} asOf={fx.status.fetchedAt} />
          </Section>

          {v.others.length > 0 && (
            <Section id="others" title={isFx ? `같은 ${fmtNum(target.amount)}, 다른 통화로는 원화 얼마?` : `${krwLabel(target.amount)}을 다른 통화로 바꾸면`} subtitle="매매기준율 기준 환산">
              <div className="card">
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {v.others.map((o) => (
                    <li key={o.path}>
                      <Link href={o.path} className="flex items-baseline justify-between gap-3 rounded-lg border border-line px-3 py-2 hover:border-brand-2/40">
                        <span className="text-sm font-semibold text-ink">
                          <span aria-hidden="true">{o.def.flag} </span>
                          {o.label}
                        </span>
                        <span className="num text-sm text-sub">{o.value !== undefined ? (isFx ? won(o.value) : fxAmt(o.value, o.def)) : "-"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </Section>
          )}

          <ConvertLinks def={def} current={path} />

          <AdSlot slot="middle" />
          <Faq items={content.faq} />
        </div>

        <aside className="min-w-0 space-y-4">
          <Section title="함께 보는 환율">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              <MiniQuote
                name={isUsd ? "달러 환율" : `${p.short} 환율`}
                sub={`${p.unitLabel} · ${def.code}`}
                href={parent}
                price={rate.price}
                currency=""
                priceSuffix="원"
                changePct={v.hasHistory ? rate.changePct : undefined}
                spark={spark(rate.history)}
              />
              {!isUsd && (
                <MiniQuote name="달러 환율" sub="1달러 · USD" href="/exchange" price={fx.usd.price} currency="" priceSuffix="원" changePct={fx.usd.changePct} spark={spark(fx.usd.history)} />
              )}
            </div>
          </Section>
          <AffiliateCard category="fx" />
          <SubscribeBox source={`exchange-${def.slug}-amount`} />
          <AdSlot slot="side" />
        </aside>
      </div>

      <RelatedLinks current={path} extra={related} />
      <Disclaimer extra="환율은 시장 환율 기준이며 은행 고시 매매기준율과 다를 수 있습니다. 현찰·송금 금액은 통상 스프레드를 가정한 추정치이며 환전 시점을 권유하지 않습니다." />
    </div>
  );
}
