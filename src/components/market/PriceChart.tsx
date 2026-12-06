"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Point } from "@/lib/types";
import { fmtKstDate, fmtKstMonthDay, fmtMoney, fmtPct, toneClass, toneOf } from "@/lib/format";

export type ChartRange = "1M" | "3M" | "6M" | "1Y" | "3Y" | "5Y" | "ALL";

const RANGE_DAYS: Record<ChartRange, number> = { "1M": 31, "3M": 92, "6M": 183, "1Y": 366, "3Y": 1096, "5Y": 1827, ALL: Infinity };
const RANGE_LABEL: Record<ChartRange, string> = { "1M": "1개월", "3M": "3개월", "6M": "6개월", "1Y": "1년", "3Y": "3년", "5Y": "5년", ALL: "전체" };
const COLORS = { up: "var(--color-up)", down: "var(--color-down)", flat: "var(--color-flat)" } as const;

export interface RefLine {
  value: number;
  label: string;
}

/**
 * Interactive line chart with range tabs and a hover/touch tooltip.
 * Pass plain data only (no functions) — it is a Client Component.
 */
export function PriceChart({
  points,
  currency = "KRW",
  height = 240,
  ranges,
  defaultRange,
  title,
  refLines = [],
  valueSuffix = "",
}: {
  points: Point[];
  currency?: string;
  height?: number;
  ranges?: ChartRange[];
  defaultRange?: ChartRange;
  title?: string;
  refLines?: RefLine[];
  /** appended to formatted values, e.g. "/돈" */
  valueSuffix?: string;
}) {
  const spanDays = points.length > 1 ? (points[points.length - 1][0] - points[0][0]) / 86400 : 0;
  const available = useMemo<ChartRange[]>(() => {
    const all: ChartRange[] = ranges ?? ["1M", "3M", "6M", "1Y", "3Y", "5Y", "ALL"];
    return all.filter((r) => r === "ALL" || RANGE_DAYS[r] <= spanDays + 40);
  }, [ranges, spanDays]);
  const [range, setRange] = useState<ChartRange>(defaultRange && available.includes(defaultRange) ? defaultRange : (available.find((r) => r === "3M") ?? available[0] ?? "ALL"));
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const data = useMemo(() => {
    if (!points.length) return [];
    const end = points[points.length - 1][0];
    const from = end - RANGE_DAYS[range] * 86400;
    const sliced = points.filter((p) => p[0] >= from);
    if (sliced.length <= 600) return sliced;
    const step = sliced.length / 600;
    const out: Point[] = [];
    for (let i = 0; i < 599; i++) out.push(sliced[Math.floor(i * step)]);
    out.push(sliced[sliced.length - 1]);
    return out;
  }, [points, range]);

  if (data.length < 2) {
    return <div className="flex h-40 items-center justify-center rounded-xl bg-bg text-sm text-muted">차트 데이터가 없습니다</div>;
  }

  const padL = 4;
  const padR = 64;
  const padT = 12;
  const padB = 24;
  const vals = data.map((p) => p[1]);
  const refVals = refLines.map((r) => r.value).filter((v) => Number.isFinite(v));
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  // Include ref lines only when they are near the visible range (avoid squashing the line).
  for (const rv of refVals) {
    if (rv >= min - (max - min) * 0.25 && rv <= max + (max - min) * 0.25) {
      min = Math.min(min, rv);
      max = Math.max(max, rv);
    }
  }
  const span = max - min || Math.abs(max) * 0.01 || 1;
  min -= span * 0.06;
  max += span * 0.06;
  const innerW = Math.max(10, width - padL - padR);
  const innerH = height - padT - padB;
  const x = (i: number) => padL + (i / (data.length - 1)) * innerW;
  const y = (v: number) => padT + (1 - (v - min) / (max - min)) * innerH;

  const first = data[0][1];
  const lastV = data[data.length - 1][1];
  const chg = (lastV / first - 1) * 100;
  const tone = toneOf(chg);
  const color = COLORS[tone];
  const path = data.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
  const area = `${path}L${x(data.length - 1).toFixed(1)},${padT + innerH}L${padL},${padT + innerH}Z`;
  const gridVals = [0, 1, 2, 3].map((k) => min + ((max - min) * (k + 0.5)) / 4);
  const longRange = RANGE_DAYS[range] > 400;
  const xTicks = [0, Math.floor((data.length - 1) / 3), Math.floor(((data.length - 1) * 2) / 3), data.length - 1];
  const fmtX = (t: number) => (longRange ? fmtKstDate(t).slice(2, 7).replace(".", "/") : fmtKstMonthDay(t));
  const fmtV = (v: number) => `${fmtMoney(v, currency)}${valueSuffix}`;
  const hp = hover !== null ? data[hover] : null;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = Math.round(((px - padL) / innerW) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          {title && <span className="mr-2 font-semibold text-ink">{title}</span>}
          <span className="text-muted">{RANGE_LABEL[range]} </span>
          <span className={`num font-semibold ${toneClass(tone)}`}>{fmtPct(chg)}</span>
        </div>
        <div className="flex gap-1" role="tablist" aria-label="차트 기간">
          {available.map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={r === range}
              onClick={() => setRange(r)}
              className={`rounded-lg px-2 py-1 text-xs font-semibold ${r === range ? "bg-brand text-white" : "text-sub hover:bg-bg"}`}
            >
              {RANGE_LABEL[r]}
            </button>
          ))}
        </div>
      </div>
      <div ref={wrapRef} className="relative w-full select-none" style={{ height }}>
        <svg
          width={width}
          height={height}
          className="block touch-pan-y"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
          role="img"
          aria-label={`${title ?? "가격"} ${RANGE_LABEL[range]} 추이 차트`}
        >
          {gridVals.map((g, i) => (
            <g key={i}>
              <line x1={padL} x2={padL + innerW} y1={y(g)} y2={y(g)} stroke="var(--color-line)" strokeDasharray="3 3" />
              <text x={padL + innerW + 6} y={y(g) + 4} fontSize="11" fill="var(--color-muted)" className="num">
                {fmtMoney(g, currency)}
              </text>
            </g>
          ))}
          {refLines.map((r, i) =>
            r.value >= min && r.value <= max ? (
              <g key={`ref-${i}`}>
                <line x1={padL} x2={padL + innerW} y1={y(r.value)} y2={y(r.value)} stroke="var(--color-accent)" strokeDasharray="5 4" />
                <text x={padL + 4} y={y(r.value) - 4} fontSize="10" fill="var(--color-premium)">
                  {r.label}
                </text>
              </g>
            ) : null,
          )}
          <path d={area} fill={color} opacity={0.08} />
          <path d={path} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
          <circle cx={x(data.length - 1)} cy={y(lastV)} r={3.5} fill={color} />
          {xTicks.map((i, k) => (
            <text
              key={k}
              x={x(i)}
              y={height - 6}
              fontSize="11"
              fill="var(--color-muted)"
              textAnchor={k === 0 ? "start" : k === xTicks.length - 1 ? "end" : "middle"}
            >
              {fmtX(data[i][0])}
            </text>
          ))}
          {hp && hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + innerH} stroke="var(--color-sub)" strokeWidth={1} opacity={0.4} />
              <circle cx={x(hover)} cy={y(hp[1])} r={4} fill="white" stroke={color} strokeWidth={2} />
            </g>
          )}
        </svg>
        {hp && hover !== null && (
          <div
            className="pointer-events-none absolute top-1 rounded-lg border border-line bg-surface/95 px-2 py-1 text-xs shadow-sm"
            style={{ left: Math.min(Math.max(x(hover) - 60, 0), Math.max(0, width - 140)) }}
          >
            <div className="text-muted">{fmtKstDate(hp[0])}</div>
            <div className="num font-semibold text-ink">{fmtV(hp[1])}</div>
          </div>
        )}
      </div>
    </div>
  );
}
