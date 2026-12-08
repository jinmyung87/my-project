"use client";

import Link from "next/link";
import { useState } from "react";
import { heatColor } from "@/lib/analysis/heatmap/color";
import { HEAT_PERIOD_LABEL, type HeatPeriod, type LabelLevel, type PlacedTile } from "@/lib/analysis/heatmap/tiles";
import { fmtPct, isNum } from "@/lib/format";

/**
 * Treemap renderer (client only for the period toggle). Layout is computed on the server (src/lib/analysis/heatmap)
 * for a phone box and a desktop box; tiles are absolutely positioned in % so the map scales with its container.
 * Every tile is a link with a title/aria-label (name · price · changes · market cap).
 */
export function HeatmapTreemap({
  tiles,
  periods,
  defaultPeriod,
  scale,
  box,
  ariaLabel,
  showLegend = true,
}: {
  tiles: PlacedTile[];
  periods: HeatPeriod[];
  defaultPeriod?: HeatPeriod;
  /** full-intensity |change| (%) per period */
  scale: Partial<Record<HeatPeriod, number>>;
  /** the pixel boxes the layout was computed for (aspect ratio) */
  box: { mobile: { w: number; h: number }; desktop: { w: number; h: number } };
  ariaLabel: string;
  showLegend?: boolean;
}) {
  const [period, setPeriod] = useState<HeatPeriod>(defaultPeriod && periods.includes(defaultPeriod) ? defaultPeriod : periods[0]);
  const max = scale[period] ?? 5;
  if (!tiles.length) return <p className="card text-sm text-muted">히트맵 데이터를 불러오지 못했습니다.</p>;

  return (
    <div className="space-y-2">
      {periods.length > 1 && (
        <div role="group" aria-label="등락률 기간" className="flex flex-wrap gap-1.5">
          {periods.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === period}
              onClick={() => setPeriod(p)}
              className={`rounded-full border px-3 py-1 text-sm font-semibold transition-colors ${
                p === period ? "border-brand bg-brand text-white" : "border-line bg-surface text-sub hover:border-brand-2"
              }`}
            >
              {HEAT_PERIOD_LABEL[p]}
            </button>
          ))}
        </div>
      )}
      <Board tiles={tiles} period={period} max={max} aspect={box.mobile} which="m" className="sm:hidden" ariaLabel={ariaLabel} />
      <Board tiles={tiles} period={period} max={max} aspect={box.desktop} which="d" className="hidden sm:block" ariaLabel={ariaLabel} />
      {showLegend && <Legend max={max} period={period} />}
    </div>
  );
}

function Board({
  tiles,
  period,
  max,
  aspect,
  which,
  className,
  ariaLabel,
}: {
  tiles: PlacedTile[];
  period: HeatPeriod;
  max: number;
  aspect: { w: number; h: number };
  which: "m" | "d";
  className: string;
  ariaLabel: string;
}) {
  return (
    <div
      role="list"
      aria-label={`${ariaLabel} (${HEAT_PERIOD_LABEL[period]} 등락률)`}
      className={`relative w-full overflow-hidden rounded-xl bg-line ${className}`}
      style={{ aspectRatio: `${aspect.w} / ${aspect.h}` }}
    >
      {tiles.map((t) => {
        const r = t[which];
        if (r.w <= 0 || r.h <= 0) return null;
        const pct = t.changes[period];
        const c = heatColor(pct, max);
        const level: LabelLevel = which === "m" ? t.mLabel : t.dLabel;
        const font = which === "m" ? t.mFont : t.dFont;
        const pctText = isNum(pct) ? fmtPct(pct) : "-";
        return (
          <div role="listitem" key={t.key} className="absolute" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
            <Link
              href={t.href}
              prefetch={false}
              title={t.title}
              aria-label={`${t.title}. 선택 기간 ${HEAT_PERIOD_LABEL[period]} ${pctText}`}
              className="absolute inset-[1px] flex flex-col items-center justify-center overflow-hidden rounded-[3px] px-0.5 text-center leading-tight outline-offset-[-2px] hover:brightness-95"
              style={{ background: c.bg, color: c.fg }}
            >
              {level === "full" && (
                <>
                  <span className="max-w-full truncate font-bold" style={{ fontSize: font }}>
                    {t.name}
                  </span>
                  <span className="num max-w-full truncate font-semibold" style={{ fontSize: Math.max(10, Math.round(font * 0.72)) }}>
                    {pctText}
                  </span>
                </>
              )}
              {level === "name" && (
                <span className="max-w-full truncate text-[11px] font-bold">{t.name}</span>
              )}
              {level === "short" && <span className="max-w-full truncate text-[10px] font-bold">{t.short}</span>}
            </Link>
          </div>
        );
      })}
    </div>
  );
}

function Legend({ max, period }: { max: number; period: HeatPeriod }) {
  const steps = [-1, -0.5, -0.2, 0, 0.2, 0.5, 1].map((f) => f * max);
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
      <span>{HEAT_PERIOD_LABEL[period]} 등락률</span>
      <div className="flex overflow-hidden rounded" aria-hidden="true">
        {steps.map((s) => {
          const c = heatColor(s, max);
          return (
            <span key={s} className="num px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: c.bg, color: c.fg }}>
              {s === 0 ? "0%" : fmtPct(s, Math.abs(s) < 1 ? 1 : 0)}
            </span>
          );
        })}
      </div>
      <span>상승 빨강 · 하락 파랑 · 크기는 시가총액</span>
    </div>
  );
}
