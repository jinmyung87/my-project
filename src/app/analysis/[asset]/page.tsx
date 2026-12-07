import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChartAnalysisShow } from "@/components/analysis/ChartAnalysisShow";
import { ANALYSIS_NOTES } from "@/components/analysis/notes";
import { AdSlot } from "@/components/monetization/AdSlot";
import { AffiliateCard } from "@/components/monetization/AffiliateCard";
import { ShareButton } from "@/components/retention/ShareButton";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { WatchButton } from "@/components/retention/WatchButton";
import { JsonLd } from "@/components/seo/JsonLd";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { Toc } from "@/components/ui/Toc";
import type { AffiliateCategory } from "@/lib/affiliates";
import type { ChartAnalysis, ChartAssetMeta, PriceZone } from "@/lib/analysis/chart/contracts";
import { diffAnalyses } from "@/lib/analysis/chart/diff";
import { fmtBand, fmtLevel, monthDay } from "@/lib/analysis/chart/engine";
import {
  analysisDescription,
  analysisFaq,
  analysisH1,
  analysisKeywords,
  analysisTitle,
  nextAsset,
  BIAS_SIDE_LABEL,
  NOT_ADVICE,
  sameBiasAssets,
  scoreText,
} from "@/lib/analysis/chart/page-content";
import {
  getAllChartAnalyses,
  getChartAnalysis,
  getChartAssetIds,
  getPreviousChartAnalysis,
  resolveChartAsset,
  sufficientAnalyses,
} from "@/lib/data/chart-analysis";
import { fmtKstDateTime, fmtPct, toneClass, toneOf } from "@/lib/format";
import { articleJsonLd, pageMetadata } from "@/lib/seo";
import { BiasChip, BiasPill } from "../_components/BiasPill";

export async function generateStaticParams(): Promise<Array<{ asset: string }>> {
  return (await getChartAssetIds()).map((asset) => ({ asset }));
}

/** Affiliate category of the related market page (stock indices: none — 8-0 rule 1). Coins: "crypto". */
const AFFILIATE: Partial<Record<string, AffiliateCategory>> = {
  bitcoin: "crypto",
  ethereum: "crypto",
  ripple: "crypto",
  gold: "gold",
  usdkrw: "fx",
};

const MARKET_LABEL: Record<string, string> = {
  bitcoin: "비트코인 시세",
  ethereum: "이더리움 시세",
  ripple: "리플 시세",
  gold: "오늘 금시세",
  usdkrw: "달러 환율",
  kospi: "주식 시세 (코스피)",
  kosdaq: "주식 시세 (코스닥)",
  spx: "주식 시세 (S&P 500)",
  nasdaq: "주식 시세 (나스닥)",
};

const affiliateOf = (meta: ChartAssetMeta): AffiliateCategory | undefined => (meta.group === "coin" ? "crypto" : AFFILIATE[meta.id]);
const marketLabel = (meta: ChartAssetMeta): string => MARKET_LABEL[meta.id] ?? `${meta.name} 시세`;

const TREND_KO: Record<ChartAnalysis["trend"], string> = {
  up: "상승 구조 — 고점과 저점이 함께 높아지고 있습니다(HH·HL).",
  down: "하락 구조 — 고점과 저점이 함께 낮아지고 있습니다(LH·LL).",
  range: "박스권 구조 — 고점·저점의 방향이 한쪽으로 정리되지 않았습니다.",
};

const ogPath = (id: string) => `/analysis/${id}/opengraph-image`;

export async function generateMetadata({ params }: PageProps<"/analysis/[asset]">): Promise<Metadata> {
  const { asset } = await params;
  const resolved = await resolveChartAsset(asset);
  if (!resolved) return pageMetadata({ title: "차트 분석", description: "요청한 차트 분석을 찾을 수 없습니다.", path: "/analysis", noindex: true });
  const a = await getChartAnalysis(resolved.id);
  const meta = a?.meta ?? resolved;
  // Thin pages (no data / not enough daily closes) stay out of the index until the analysis fills in.
  const thin = !a || a.insufficient;
  return pageMetadata({
    title: analysisTitle(meta),
    description: analysisDescription(a, meta),
    path: `/analysis/${meta.id}`,
    keywords: analysisKeywords(meta),
    type: "article",
    modifiedAt: a?.asOf || undefined,
    ogImage: false, // colocated opengraph-image.tsx
    noindex: thin,
  });
}

function ZoneTable({ zones, meta, price }: { zones: PriceZone[]; meta: ChartAssetMeta; price: number }) {
  // top to bottom: farthest resistance … nearest resistance, then nearest support … farthest support
  const rows = [...zones.filter((z) => z.kind === "resistance")].sort((x, y) => y.mid - x.mid).concat(zones.filter((z) => z.kind === "support").sort((x, y) => y.mid - x.mid));
  return (
    <div className="card overflow-x-auto p-0 sm:p-0">
      <table className="w-full min-w-[560px] whitespace-nowrap text-sm">
        <caption className="sr-only">{meta.name} 지지·저항 구간 (현재가 {fmtLevel(price, meta)})</caption>
        <thead className="bg-bg text-xs text-muted">
          <tr>
            <th scope="col" className="px-3 py-2 text-left font-semibold">구분</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">가격 구간</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">현재가 대비</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">강도</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">스윙 수</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">마지막으로 닿은 날</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/70">
          {rows.map((z, i) => {
            const sup = z.kind === "support";
            return (
              <tr key={i}>
                <th scope="row" className="px-3 py-2 text-left">
                  <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${sup ? "bg-down-soft text-down" : "bg-up-soft text-up"}`}>{sup ? "지지" : "저항"}</span>
                </th>
                <td className="num px-3 py-2 text-right text-ink">{fmtBand(z.low, z.high, meta)}</td>
                <td className="num px-3 py-2 text-right text-sub">{fmtPct(z.distancePct, 1)}</td>
                <td className="num px-3 py-2 text-right text-ink">
                  {z.strength}/3 {z.strength === 3 ? "(강)" : z.strength === 2 ? "(중)" : "(약)"}
                </td>
                <td className="num px-3 py-2 text-right text-sub">{z.touches}번</td>
                <td className="num px-3 py-2 text-right text-sub">{monthDay(z.lastT)}</td>
              </tr>
            );
          })}
          <tr className="bg-accent-soft/60">
            <th scope="row" className="px-3 py-2 text-left text-xs font-bold text-premium">현재가</th>
            <td className="num px-3 py-2 text-right font-bold text-ink">{fmtLevel(price, meta)}</td>
            <td colSpan={4} className="px-3 py-2 text-right text-xs text-muted">일봉 종가 기준</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default async function AnalysisAssetPage({ params }: PageProps<"/analysis/[asset]">) {
  const { asset } = await params;
  const resolved = await resolveChartAsset(asset);
  if (!resolved) notFound();

  const [a, prev, all] = await Promise.all([getChartAnalysis(resolved.id), getPreviousChartAnalysis(resolved.id), getAllChartAnalyses()]);
  // the analysed meta carries the label digits derived from the series (coins)
  const meta = a?.meta ?? resolved;
  const path = `/analysis/${meta.id}`;
  const ok = a && !a.insufficient ? a : null;
  const h1 = analysisH1(meta, ok?.asOf);
  const change = diffAnalyses(prev, a);
  const ready = sufficientAnalyses(all);
  const next = nextAsset(
    ready.map((x) => x.meta),
    meta.id,
  );
  const sameBias = ok ? sameBiasAssets(ok, ready, 6) : [];
  const group = meta.group ?? "core";
  // sidebar / related: same group first (주요 자산 or 코인 TOP 20), then a few from the other group
  const others = [
    ...all.filter((x) => x.meta.id !== meta.id && (x.meta.group ?? "core") === group),
    ...ready.filter((x) => x.meta.id !== meta.id && (x.meta.group ?? "core") !== group).slice(0, 3),
  ].slice(0, 10);
  const affiliate = affiliateOf(meta);
  const mLabel = marketLabel(meta);
  const faq = ok ? analysisFaq(ok) : [];
  const swingsShown = ok ? ok.swings.slice(-8) : [];

  const toc = ok
    ? [
        { id: "show", label: "분석 과정" },
        ...(change ? [{ id: "changes", label: "어제와 달라진 점" }] : []),
        { id: "zones", label: "지지·저항 구간" },
        { id: "structure", label: "시장 구조" },
        { id: "liquidity", label: "유동성" },
        { id: "range", label: "프리미엄·디스카운트" },
        { id: "scenarios", label: "시나리오" },
        { id: "faq", label: "FAQ" },
      ]
    : [];

  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs
        items={[
          { name: "차트 분석", href: "/analysis" },
          { name: `${meta.name} 차트 분석`, href: path },
        ]}
      />
      {ok && (
        <JsonLd
          data={articleJsonLd({
            headline: h1,
            description: analysisDescription(ok, meta),
            path,
            publishedAt: ok.asOf,
            image: ogPath(meta.id),
            section: "차트 분석",
          })}
        />
      )}

      <header>
        <p className="text-xs font-semibold text-muted">{meta.pairLabel} · 일봉 구조 진단</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{h1}</h1>
        {ok ? (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
              <p className="num text-2xl font-bold tracking-tight text-ink">{fmtLevel(ok.price, meta)}</p>
              {ok.changePct !== null && <p className={`num text-sm font-semibold ${toneClass(toneOf(ok.changePct))}`}>직전 일봉 대비 {fmtPct(ok.changePct)}</p>}
              <BiasPill bias={ok.bias} className="text-sm" />
            </div>
            <p className="mt-2 max-w-3xl text-[15px] leading-6 text-sub">{ok.summary[0]}</p>
          </>
        ) : (
          <p className="mt-2 max-w-3xl text-[15px] leading-6 text-sub">
            {meta.name}의 지지선·저항선과 ICT 시장 구조를 일봉 종가로 자동 분석하는 페이지입니다.
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <WatchButton item={{ id: `analysis:${meta.id}`, label: `${meta.name} 차트 분석`, href: path }} />
          <ShareButton
            path={path}
            title={ok ? `${meta.name} 차트 분석 · ${ok.bias.label} (${scoreText(ok.bias.score)})` : `${meta.name} 차트 분석`}
            text={ok ? ok.summary[0] : undefined}
          />
        </div>
        <p className="mt-2 text-xs text-muted">
          {ok ? `마지막 일봉 ${fmtKstDateTime(ok.asOf)} (KST) 기준` : "기준 시각 확인 불가"} · 다음 갱신: 매일 새 일봉이 확정되면 · {ANALYSIS_NOTES[0]}
        </p>
      </header>

      {toc.length > 0 && <Toc items={toc} />}

      {a ? (
        <section id="show" className="scroll-mt-20">
          <ChartAnalysisShow analysis={a} />
        </section>
      ) : group === "coin" ? (
        <Callout tone="info" title="구조를 읽기에 데이터가 아직 부족합니다">
          업비트 원화마켓 일봉 종가를 아직 충분히 불러오지 못했습니다. 일별 종가가 쌓이면 지지·저항 구간과 구조 분석이 자동으로 채워집니다. 그동안{" "}
          <Link href={meta.marketHref} className="link">
            {mLabel}
          </Link>{" "}
          페이지와 <Link href="/analysis" className="link">다른 자산의 차트 분석</Link>을 볼 수 있습니다.
        </Callout>
      ) : (
        <Callout tone="warn" title={`${meta.name} 차트 데이터를 불러오지 못했습니다`}>
          가격 데이터 공급원의 응답이 늦어지고 있습니다. 잠시 후 새로 고침해 주세요. 그동안{" "}
          <Link href={meta.marketHref} className="link">
            {mLabel}
          </Link>{" "}
          페이지와 <Link href="/analysis" className="link">다른 자산의 차트 분석</Link>을 볼 수 있습니다.
        </Callout>
      )}

      <nav aria-label="다음 차트 분석" className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
        {next && (
          <Link
            href={`/analysis/${next.id}`}
            className="flex min-h-12 flex-1 items-center justify-between gap-3 rounded-2xl bg-brand px-4 py-3 text-white shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-2"
          >
            <span className="min-w-0">
              <span className="block text-xs font-semibold opacity-80">{next.name} 지지선·저항선</span>
              <span className="block truncate text-base font-bold">다음 분석 보기 →</span>
            </span>
          </Link>
        )}
        <Link
          href={meta.marketHref}
          className="flex min-h-12 items-center justify-center rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-semibold text-ink transition-colors hover:bg-bg"
        >
          이 자산 시세 보기 ({mLabel})
        </Link>
      </nav>

      {ok && sameBias.length > 0 && (
        <section aria-labelledby="same-bias-title" className="space-y-2">
          <h2 id="same-bias-title" className="text-sm font-bold text-ink">
            같은 우위인 자산 <span className="font-semibold text-muted">· {BIAS_SIDE_LABEL[ok.bias.side]}</span>
          </h2>
          <ul className="flex snap-x gap-2 overflow-x-auto pb-1">
            {sameBias.map((o) => (
              <li key={o.meta.id} className="w-56 shrink-0 snap-start">
                <BiasChip analysis={o} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 sm:space-y-8 lg:col-span-2">
          {change && ok && (
            <Section id="changes" title="어제와 달라진 점" subtitle={`직전 일봉(${monthDay(change.prevAsOf)})까지로 같은 분석을 돌린 결과와 비교했습니다`}>
              <div className="card">
                <ul className="space-y-2 text-sm leading-6">
                  {change.lines.map((l, i) => (
                    <li key={i} className={`flex gap-2 ${i === 0 ? "font-semibold text-ink" : "text-sub"}`}>
                      <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                      <span>{l}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-muted">새 일봉이 확정되면 이 비교도 다시 계산됩니다. 관심 추가해 두면 내일 달라진 구조를 바로 찾을 수 있습니다.</p>
              </div>
            </Section>
          )}

          {ok && (
            <>
              <Section id="zones" title={`${meta.name} 지지선·저항선 구간`} subtitle="과거 스윙 고점·저점이 모인 가격대 · 강도는 스윙 수와 최근성으로 1~3">
                {ok.zones.length ? (
                  <ZoneTable zones={ok.zones} meta={meta} price={ok.price} />
                ) : (
                  <p className="card text-sm text-muted">분석 기간 안에서 뚜렷한 지지·저항 구간이 잡히지 않았습니다.</p>
                )}
              </Section>

              <Section id="structure" title={`${meta.name} 시장 구조 (BOS·CHoCH)`} subtitle="고점·저점의 방향과 직전 스윙을 종가로 넘어선 날">
                <div className="card space-y-4 text-sm leading-6">
                  <p className="font-semibold text-ink">{TREND_KO[ok.trend]}</p>
                  {swingsShown.length > 0 && (
                    <div>
                      <h3 className="mb-1.5 text-xs font-semibold text-muted">최근 스윙 고점·저점</h3>
                      <ul className="flex flex-wrap gap-1.5">
                        {swingsShown.map((s) => (
                          <li key={`${s.kind}${s.t}`} className="num rounded-lg border border-line px-2 py-1 text-xs text-sub">
                            <span className={`font-bold ${s.kind === "high" ? "text-up" : "text-down"}`}>{s.label ?? (s.kind === "high" ? "고점" : "저점")}</span>{" "}
                            {monthDay(s.t)} {fmtLevel(s.price, meta)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div>
                    <h3 className="mb-1.5 text-xs font-semibold text-muted">구조 신호</h3>
                    {ok.events.length ? (
                      <ol className="space-y-1.5">
                        {[...ok.events].reverse().map((e) => (
                          <li key={`${e.kind}${e.t}`} className="flex gap-2 text-sub">
                            <span className={`num shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${e.direction === "up" ? "bg-up-soft text-up" : "bg-down-soft text-down"}`}>
                              {e.kind}
                            </span>
                            <span>
                              {monthDay(e.t)} 종가가 {e.direction === "up" ? "직전 스윙 고점" : "직전 스윙 저점"}({fmtLevel(e.level, meta)}, {monthDay(e.swingT)}){" "}
                              {e.direction === "up" ? "위로" : "아래로"} 마감 —{" "}
                              {e.kind === "BOS" ? `${e.direction === "up" ? "상승" : "하락"} 구조가 이어지는 신호` : `구조가 ${e.direction === "up" ? "상승" : "하락"} 쪽으로 바뀌는 신호`}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="text-sub">분석 기간 안에서 직전 스윙을 종가로 넘어선 구조 신호가 아직 없습니다.</p>
                    )}
                  </div>
                </div>
              </Section>

              <Section id="liquidity" title="유동성 (같은 높이의 고점·저점)" subtitle="주문이 몰려 있을 수 있는 자리 · 이미 넘어선 곳은 스윕">
                <div className="card text-sm leading-6">
                  {ok.liquidity.length ? (
                    <ul className="space-y-1.5">
                      {ok.liquidity.map((p, i) => (
                        <li key={i} className="flex flex-wrap items-center gap-x-2 text-sub">
                          <span className={`text-[11px] font-bold ${p.kind === "buy-side" ? "text-up" : "text-down"}`}>
                            {p.kind === "buy-side" ? "바이사이드(위)" : "셀사이드(아래)"}
                          </span>
                          <span className="num text-ink">{fmtLevel(p.price, meta)}</span>
                          <span className="num text-xs">
                            {p.ts.length}번 · {p.ts.map((t) => monthDay(t)).join(", ")}
                          </span>
                          <span className={`text-xs font-semibold ${p.swept ? "text-muted" : "text-premium"}`}>{p.swept ? "스윕됨" : "아직 남음"}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sub">분석 기간 안에서 같은 높이로 반복된 고점·저점이 확인되지 않았습니다.</p>
                  )}
                </div>
              </Section>

              <Section id="range" title="거래 범위 · 프리미엄/디스카운트 · OTE" subtitle="최근 스윙 고점과 저점 사이에서 지금 가격의 자리">
                {ok.range ? (
                  <div className="card text-sm leading-6">
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <dt className="text-xs text-muted">범위 고점</dt>
                        <dd className="num font-semibold text-ink">{fmtLevel(ok.range.high, meta)}</dd>
                        <dd className="num text-xs text-muted">{monthDay(ok.range.highT)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">균형가 (50%)</dt>
                        <dd className="num font-semibold text-ink">{fmtLevel(ok.range.eq, meta)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">범위 저점</dt>
                        <dd className="num font-semibold text-ink">{fmtLevel(ok.range.low, meta)}</dd>
                        <dd className="num text-xs text-muted">{monthDay(ok.range.lowT)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">현재 위치</dt>
                        <dd className="num font-semibold text-ink">{Math.round(Math.min(1, Math.max(0, ok.range.position)) * 100)}%</dd>
                        <dd className="text-xs text-muted">
                          {ok.range.zone === "premium" ? "프리미엄(상단)" : ok.range.zone === "discount" ? "디스카운트(하단)" : "균형 구간"}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-3 text-sub">
                      {ok.range.ote
                        ? `최근 ${ok.range.ote.legDirection === "up" ? "상승" : "하락"} 움직임의 62~79% 되돌림(OTE) 구간은 ${fmtBand(ok.range.ote.low, ok.range.ote.high, meta)}입니다.`
                        : "최근 움직임이 짧아 OTE 되돌림 구간을 정하지 않았습니다."}
                    </p>
                  </div>
                ) : (
                  <p className="card text-sm text-muted">스윙 고점·저점이 부족해 거래 범위를 정하지 않았습니다.</p>
                )}
              </Section>

              <Section id="reasons" title={`판단 근거 — 구조 점수 ${scoreText(ok.bias.score)} (${ok.bias.label})`} subtitle="+는 상승 쪽, −는 하락 쪽 근거">
                <ul className="card space-y-2 text-sm leading-6">
                  {ok.bias.reasons.map((r, i) => (
                    <li key={i} className="flex gap-2">
                      <span
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          r.sign > 0 ? "bg-up-soft text-up" : r.sign < 0 ? "bg-down-soft text-down" : "bg-bg text-muted"
                        }`}
                        aria-label={r.sign > 0 ? "상승 쪽 근거" : r.sign < 0 ? "하락 쪽 근거" : "참고"}
                      >
                        {r.sign > 0 ? "+" : r.sign < 0 ? "−" : "·"}
                      </span>
                      <span className="text-sub">{r.text}</span>
                    </li>
                  ))}
                </ul>
              </Section>

              <Section id="scenarios" title="시나리오 — 무엇이 구조를 바꾸나" subtitle="조건에 따른 구조 설명이며 목표 가격이 아닙니다">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="card border-l-4 border-l-up">
                    <h3 className="text-sm font-bold text-up">위로 올라선다면</h3>
                    <p className="mt-1 text-sm leading-6 text-sub">{ok.scenarios.up}</p>
                  </div>
                  <div className="card border-l-4 border-l-down">
                    <h3 className="text-sm font-bold text-down">아래로 내려간다면</h3>
                    <p className="mt-1 text-sm leading-6 text-sub">{ok.scenarios.down}</p>
                  </div>
                </div>
                <p className="mt-2 px-1 text-xs leading-5 text-muted">{NOT_ADVICE} 자동 생성된 해설로 오류가 있을 수 있습니다.</p>
              </Section>
            </>
          )}

          {a?.insufficient && (
            <Callout tone="info" title="구조를 읽기에 데이터가 아직 부족합니다">
              일별 종가가 충분히 쌓이면 지지·저항 구간과 구조 분석이 자동으로 채워집니다. 매일 새 일봉이 확정되면 다시 계산합니다.
            </Callout>
          )}

          <AdSlot slot="middle" />

          {faq.length > 0 && <Faq items={faq} title={`${meta.name} 차트 분석 자주 묻는 질문`} />}
        </div>

        <aside className="space-y-6">
          <Section title="다른 자산 차트 분석" subtitle="오늘의 구조 점수">
            <ul className="space-y-2">
              {others.map((o) => (
                <li key={o.meta.id}>
                  <BiasChip analysis={o} />
                </li>
              ))}
            </ul>
            <Link href="/analysis" className="link mt-2 inline-flex min-h-11 items-center text-sm font-semibold">
              차트 분석 전체 보기 →
            </Link>
          </Section>
          <div className="card">
            <p className="text-sm font-bold text-ink">{mLabel}</p>
            <p className="mt-1 text-sm text-sub">가격, 추세 진단, 내게 미치는 영향은 시세 페이지에서 확인하세요.</p>
            <Link href={meta.marketHref} className="link mt-1 inline-flex min-h-11 items-center text-sm font-semibold">
              {mLabel} 보기 →
            </Link>
          </div>
          {affiliate && <AffiliateCard category={affiliate} />}
          <SubscribeBox
            source={`analysis-${meta.id}`}
            title="매일 아침 차트 분석 요약 받기"
            description="주요 자산과 코인 TOP 20의 상승·하락 우위와 가까운 지지·저항 구간을 한 번에 정리해 보내 드립니다. 정보성 안내이며 투자 권유가 아닙니다."
          />
        </aside>
      </div>

      <RelatedLinks
        current={path}
        title="함께 보면 좋은 분석과 시세"
        extra={[
          { href: meta.marketHref, label: mLabel, desc: `${meta.name} 가격과 추세 진단` },
          ...others.slice(0, 8).map((o) => ({ href: `/analysis/${o.meta.id}`, label: `${o.meta.name} 차트 분석`, desc: `${o.meta.name} 지지선·저항선과 구조 진단` })),
        ]}
      />

      <Disclaimer extra="차트 분석은 일봉 종가로 계산한 규칙 기반 구조 진단입니다. 지지·저항은 과거에 가격이 돌아섰던 구간이며 같은 결과를 보장하지 않습니다. 자동 생성된 해설에는 오류가 있을 수 있습니다." />
    </div>
  );
}
