import Link from "next/link";
import type { ChartAnalysis, StructureBias } from "@/lib/analysis/chart/contracts";
import { fmtBand, fmtLevel } from "@/lib/analysis/chart/engine";
import { nearestZone, scoreText } from "@/lib/analysis/chart/page-content";
import { fmtPct, toneClass, toneOf } from "@/lib/format";

/** Korean market colours: 상승 우위 red, 하락 우위 blue, 중립 gray. */
export function biasPillClass(side: StructureBias["side"]): string {
  return side === "up" ? "bg-up-soft text-up" : side === "down" ? "bg-down-soft text-down" : "bg-bg text-muted";
}

export function BiasPill({ bias, className = "" }: { bias: StructureBias; className?: string }) {
  return (
    <span className={`num inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${biasPillClass(bias.side)} ${className}`}>
      {bias.label}
      <span className="font-semibold opacity-80">{scoreText(bias.score)}</span>
    </span>
  );
}

/** Small linked chip: "이더리움 · 약한 상승 우위 +21" (home / sidebars). */
export function BiasChip({ analysis }: { analysis: ChartAnalysis }) {
  const { meta, bias } = analysis;
  return (
    <Link
      href={`/analysis/${meta.id}`}
      className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 transition-colors hover:bg-bg"
    >
      <span className="min-w-0 truncate text-sm font-semibold text-ink">{meta.name}</span>
      {analysis.insufficient ? <span className="text-xs text-muted">데이터 부족</span> : <BiasPill bias={bias} />}
    </Link>
  );
}

/** Hub grid card for one asset. `prevLabel` = bias label one daily bar earlier (shown only when it changed). */
export function AnalysisCard({ analysis, prevLabel }: { analysis: ChartAnalysis; prevLabel?: string }) {
  const { meta, bias } = analysis;
  const sup = nearestZone(analysis, "support");
  const res = nearestZone(analysis, "resistance");
  const changed = prevLabel && prevLabel !== bias.label && !analysis.insufficient;
  return (
    <li>
      <Link
        href={`/analysis/${meta.id}`}
        className="card flex h-full flex-col transition-colors hover:border-brand-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-2"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-bold tracking-tight text-ink">{meta.name} 차트 분석</h3>
            <p className="truncate text-xs text-muted">{meta.pairLabel}</p>
          </div>
          {!analysis.insufficient && <BiasPill bias={bias} />}
        </div>
        {analysis.insufficient ? (
          <p className="mt-3 text-sm text-muted">일봉 데이터가 충분히 쌓이면 구조 분석을 보여 드립니다.</p>
        ) : (
          <>
            <p className="num mt-2 text-xl font-bold tracking-tight text-ink">
              {fmtLevel(analysis.price, meta)}
              {analysis.changePct !== null && (
                <span className={`ml-2 text-sm font-semibold ${toneClass(toneOf(analysis.changePct))}`}>{fmtPct(analysis.changePct)}</span>
              )}
            </p>
            {changed && (
              <p className="mt-1 text-xs font-semibold text-premium">
                우위 변화: {prevLabel} → {bias.label}
              </p>
            )}
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-bg px-2.5 py-2">
                <dt className="font-semibold text-up">가까운 저항</dt>
                <dd className="num mt-0.5 text-ink">{res ? fmtBand(res.low, res.high, meta) : "구간 없음"}</dd>
                {res && <dd className="num text-muted">{fmtPct(res.distancePct, 1)}</dd>}
              </div>
              <div className="rounded-lg bg-bg px-2.5 py-2">
                <dt className="font-semibold text-down">가까운 지지</dt>
                <dd className="num mt-0.5 text-ink">{sup ? fmtBand(sup.low, sup.high, meta) : "구간 없음"}</dd>
                {sup && <dd className="num text-muted">{fmtPct(sup.distancePct, 1)}</dd>}
              </div>
            </dl>
            <p className="mt-3 line-clamp-3 text-[13px] leading-5 text-sub">{analysis.summary[0]}</p>
          </>
        )}
        <p className="mt-auto pt-3 text-[13px] font-semibold text-brand-2">{meta.name} 지지선·저항선 자세히 보기</p>
      </Link>
    </li>
  );
}
