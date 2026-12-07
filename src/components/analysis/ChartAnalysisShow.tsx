"use client";

/**
 * <ChartAnalysisShow /> — "AI가 차트를 분석하는 모습".
 *
 * 10 scripted cursors trace the price, mark swings, drag support/resistance bands, draw BOS/CHoCH,
 * liquidity, the dealing range (50% 균형가) and the OTE band, then the 결론 cursor lands on the current
 * price and the bias gauge swings in.
 *
 * Hydration / SEO: the first render (server and client) is the FINAL drawn state with the full result as
 * real text. The show only starts after mount, when the chart scrolls into view (IntersectionObserver),
 * and never with prefers-reduced-motion. One rAF loop, paused off-screen, cancelled on unmount.
 */
import Link from "next/link";
import { memo, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ChartAnalysis, PriceZone } from "@/lib/analysis/chart/contracts";
import { fmtKstDay, fmtPct } from "@/lib/format";
import { ShareButton } from "@/components/retention/ShareButton";
import { BiasGauge, biasToneClass, fmtScore } from "./BiasGauge";
import { DEFAULT_WIDTH, buildGeometry, chartHeight, clamp, fmtAxisPrice, type Geometry } from "./chartGeometry";
import {
  STAGE,
  buildScript,
  buildTimeline,
  cursorAt,
  easeOutBack,
  markProgress,
  sideColor,
  textWidth,
  type CursorTrack,
  type Mark,
  type Script,
  type Step,
} from "./choreography";
import { ANALYSIS_NOTES } from "./notes";
import styles from "./ChartAnalysisShow.module.css";

export interface ChartAnalysisShowProps {
  analysis: ChartAnalysis;
  /** start the show automatically when it scrolls into view (default true) */
  autoPlay?: boolean;
  /** smaller chart, fewer labels, trimmed result panel — for embedding in other pages */
  compact?: boolean;
  /** slot under the result (e.g. a link to the full analysis page) */
  footer?: ReactNode;
  className?: string;
}

export function ChartAnalysisShow(props: ChartAnalysisShowProps) {
  const { analysis } = props;
  if (analysis.insufficient || analysis.points.length < 10) {
    return <InsufficientCard analysis={analysis} footer={props.footer} className={props.className} />;
  }
  return <Show {...props} />;
}

/* ───────────────────────────── reduced motion ───────────────────────────── */

const RM_QUERY = "(prefers-reduced-motion: reduce)";
function subscribeReduced(cb: () => void) {
  const m = window.matchMedia(RM_QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
const getReduced = () => window.matchMedia(RM_QUERY).matches;
const getReducedServer = () => false;

/* ───────────────────────────── the show ───────────────────────────── */

type Run = { status: "done" | "playing"; elapsed: number };

function Show({ analysis, autoPlay = true, compact = false, footer, className = "" }: ChartAnalysisShowProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [visible, setVisible] = useState(false);
  const [run, setRun] = useState<Run>({ status: "done", elapsed: 0 });
  const [hasPlayed, setHasPlayed] = useState(false);
  const autoStarted = useRef(false);
  const reduced = useSyncExternalStore(subscribeReduced, getReduced, getReducedServer);

  const height = chartHeight(width, compact);
  const geom = useMemo(() => buildGeometry(analysis, { width, height, compact }), [analysis, width, height, compact]);
  const timeline = useMemo(() => buildTimeline(analysis, { compact }), [analysis, compact]);
  const script = useMemo(() => buildScript(analysis, geom, timeline, { compact }), [analysis, geom, timeline, compact]);

  const playing = run.status === "playing" && !reduced;
  const t = playing ? run.elapsed : Infinity;
  const total = timeline.total;

  // Measure the stage so the SVG is drawn 1:1 (readable labels at 390px and on desktop).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0) setWidth(clamp(w, 300, 1100));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Start when scrolled into view; track visibility to pause the loop off-screen.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        setVisible(e.isIntersecting);
        if (e.isIntersecting && e.intersectionRatio >= 0.3 && autoPlay && !autoStarted.current && !window.matchMedia(RM_QUERY).matches) {
          autoStarted.current = true;
          setHasPlayed(true);
          setRun({ status: "playing", elapsed: 0 });
        }
      },
      { threshold: [0, 0.3, 0.6] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [autoPlay]);

  // The one animation loop.
  useEffect(() => {
    if (!playing || !visible) return;
    let raf = 0;
    let last = -1;
    const tick = (ts: number) => {
      const dt = last < 0 ? 0 : Math.min(0.064, (ts - last) / 1000);
      last = ts;
      setRun((r) => {
        if (r.status !== "playing") return r;
        const e = r.elapsed + dt;
        return e >= total ? { status: "done", elapsed: total } : { status: "playing", elapsed: e };
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, visible, total]);

  const replay = () => {
    autoStarted.current = true;
    setHasPlayed(true);
    setRun({ status: "playing", elapsed: 0 });
  };
  const skip = () => setRun({ status: "done", elapsed: total });

  const steps = timeline.steps;
  const current = playing ? currentStep(steps, t) : null;
  const doneCount = steps.filter((s) => stepDone(s, t)).length;
  const progress = playing ? clamp(t / total, 0, 1) : 1;
  const { bias, meta } = analysis;
  const nearestSup = analysis.zones.find((z) => z.kind === "support");
  const nearestRes = analysis.zones.find((z) => z.kind === "resistance");
  const ariaLabel = [
    `${meta.name}(${meta.pairLabel}) 일봉 차트 구조 분석.`,
    `결론 ${bias.label}, 점수 ${fmtScore(bias.score)}.`,
    nearestSup ? `가까운 지지 ${fmtAxisPrice(nearestSup.low, meta)}~${fmtAxisPrice(nearestSup.high, meta)}.` : "",
    nearestRes ? `가까운 저항 ${fmtAxisPrice(nearestRes.low, meta)}~${fmtAxisPrice(nearestRes.high, meta)}.` : "",
    analysis.summary[0],
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className={`card overflow-hidden p-0 sm:p-0 ${className}`} aria-label={`${meta.name} 차트 분석`}>
      <div className={`${styles.stage} text-white`}>
        {/* header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold tracking-tight text-white/90">
              <span
                aria-hidden="true"
                className={`inline-block h-1.5 w-1.5 rounded-full ${playing ? styles.live : ""}`}
                style={{ background: playing ? STAGE.up : "#34d399" }}
              />
              자동 분석 시연
            </span>
            <p className="truncate text-sm font-bold">{meta.name} 차트 구조 분석</p>
          </div>
          <p className="num text-[11px] text-white/60">
            {meta.pairLabel} · 일봉 · {fmtKstDay(analysis.asOf)} 기준
          </p>
        </div>

        {/* chart */}
        <div ref={wrapRef} className={`relative mt-2 ${styles.grid}`}>
          <StageSvg geom={geom} script={script} t={t} uid={uid} compact={compact} ariaLabel={ariaLabel} />
        </div>

        {/* progress + ticker + controls */}
        <div className="px-4 pt-2 pb-4 sm:px-5">
          <div className="relative h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
            <div
              className="absolute inset-y-0 left-0 w-full origin-left rounded-full"
              style={{ transform: `scaleX(${progress})`, background: "linear-gradient(90deg,#fb923c,#facc15,#ffffff)" }}
            />
            {playing && <div className={`absolute inset-y-0 w-1/4 bg-white/40 ${styles.scan}`} />}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="num min-h-5 text-sm font-semibold" aria-live="polite" aria-atomic="true">
              {playing ? (
                <>
                  분석 중… <span style={{ color: current?.role.color }}>{current ? current.role.name : "준비"}</span>{" "}
                  <span className="text-white/50">
                    ({doneCount}/{steps.length})
                  </span>
                </>
              ) : (
                <>
                  분석 완료 · <span style={{ color: sideColor(bias.side) }}>{bias.label}</span>
                </>
              )}
            </p>
            {!reduced && (
              <div className="flex gap-2">
                {playing ? (
                  <button type="button" className="btn border border-white/25 bg-white/10 text-white hover:bg-white/20" onClick={skip}>
                    결과 바로 보기
                  </button>
                ) : (
                  <button type="button" className="btn border border-white/25 bg-white/10 text-white hover:bg-white/20" onClick={replay}>
                    {hasPlayed || !autoPlay ? "다시 분석 보기" : "분석 과정 보기"}
                  </button>
                )}
              </div>
            )}
          </div>
          {!compact && (
            <ol className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-2" aria-label="분석 단계">
              {steps.map((s) => {
                const done = stepDone(s, t);
                const active = current === s;
                return (
                  <li
                    key={s.role.key}
                    className={`flex min-w-0 items-center gap-2 transition-opacity duration-300 ${done || active ? "opacity-100" : "opacity-35"}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-[#0b1427] ${active ? styles.live : ""}`}
                      style={{ background: s.skipped ? "#64748b" : s.role.color }}
                    >
                      {done ? "✓" : s.role.n}
                    </span>
                    <span className={`truncate ${s.skipped ? "text-white/50" : "text-white/85"}`}>
                      <span className="sr-only">{done ? "완료: " : "대기: "}</span>
                      {s.doneText}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      <ResultPanel analysis={analysis} revealed={!playing} compact={compact} uid={uid} />

      <div className="border-t border-line px-4 py-3 text-[11px] leading-5 text-muted sm:px-5">
        <p>※ {ANALYSIS_NOTES[0]} · 지지·저항은 과거에 가격이 돌아섰던 구간이며, 같은 결과를 보장하지 않습니다.</p>
        <p>※ {ANALYSIS_NOTES[1]}</p>
      </div>
      {footer && <div className="border-t border-line px-4 py-3 sm:px-5">{footer}</div>}
    </section>
  );
}

/**
 * The chart stage at time `t` (seconds; Infinity = final drawn state, no cursors).
 * Pure render of geometry + script — exported for previews and tests.
 */
export function StageSvg({
  geom,
  script,
  t,
  uid,
  compact = false,
  ariaLabel,
}: {
  geom: Geometry;
  script: Script;
  t: number;
  uid: string;
  compact?: boolean;
  ariaLabel: string;
}) {
  const playing = Number.isFinite(t);
  const traceMark = script.marks.find((m) => m.kind === "trace");
  const traceP = traceMark && traceMark.kind === "trace" ? markProgress(t, traceMark.t0, traceMark.dur) : 1;
  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${geom.width} ${geom.height}`}
      className="block h-auto w-full select-none"
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      <defs>
        <linearGradient id={`${uid}-area`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.18" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${uid}-reveal`}>
          <rect x="0" y="0" width={geom.plot.left + (geom.plot.right - geom.plot.left) * traceP + 2} height={geom.height} />
        </clipPath>
        <filter id={`${uid}-shadow`} x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.6" floodColor="#000" floodOpacity="0.55" />
        </filter>
        <filter id={`${uid}-glow`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <StageBase geom={geom} />
      {/* price: dim guide underneath, bright traced line + area on top */}
      <path d={geom.linePath} fill="none" stroke="#ffffff" strokeOpacity={0.16} strokeWidth={1.2} />
      <path d={geom.areaPath} fill={`url(#${uid}-area)`} clipPath={`url(#${uid}-reveal)`} />
      <path
        d={geom.linePath}
        fill="none"
        stroke="#f1f5f9"
        strokeWidth={compact ? 1.6 : 1.8}
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - traceP}
        filter={playing ? `url(#${uid}-glow)` : undefined}
      />
      <g>{script.marks.map((m, i) => renderMark(m, i, t, compact))}</g>
      {playing && (
        <g>
          {script.cursors.map((c) => (
            <Cursor key={c.role.key} track={c} t={t} width={geom.width} shadowId={`${uid}-shadow`} compact={compact} />
          ))}
        </g>
      )}
    </svg>
  );
}

/* ───────────────────────────── helpers ───────────────────────────── */

function stepDone(s: Step, t: number): boolean {
  return s.skipped ? t >= s.start : t >= s.end;
}

function currentStep(steps: Step[], t: number): Step | null {
  let cur: Step | null = null;
  for (const s of steps) if (!s.skipped && t >= s.start && t < s.end) cur = s;
  return cur;
}

const StageBase = memo(function StageBase({ geom }: { geom: Geometry }) {
  const { plot } = geom;
  return (
    <g aria-hidden="true">
      {geom.yTicks.map((tk) => (
        <g key={tk.value}>
          <line x1={plot.left} x2={plot.right} y1={tk.pos} y2={tk.pos} stroke="#ffffff" strokeOpacity={0.07} />
          <text x={plot.right + 6} y={tk.pos + 3.5} fontSize={10} fill="#ffffff" fillOpacity={0.5}>
            {tk.label}
          </text>
        </g>
      ))}
      <line x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} stroke="#ffffff" strokeOpacity={0.15} />
      {geom.xTicks.map((tk) => (
        <g key={tk.value}>
          <line x1={tk.pos} x2={tk.pos} y1={plot.bottom} y2={plot.bottom + 4} stroke="#ffffff" strokeOpacity={0.3} />
          <text x={tk.pos} y={plot.bottom + 16} fontSize={10} textAnchor="middle" fill="#ffffff" fillOpacity={0.5}>
            {tk.label}
          </text>
        </g>
      ))}
    </g>
  );
});

const INK = "#0b1427";

function renderMark(m: Mark, i: number, t: number, compact: boolean): ReactNode {
  if (m.kind === "trace") return null;
  if (m.kind === "ripple") {
    if (!Number.isFinite(t) || t < m.t0 || t > m.t0 + 0.7) return null;
    const u = (t - m.t0) / 0.7;
    return <circle key={i} cx={m.x} cy={m.y} r={3 + 20 * u} fill="none" stroke={m.color} strokeWidth={2 * (1 - u) + 0.3} opacity={1 - u} />;
  }
  if (t < m.t0) return null;
  switch (m.kind) {
    case "line": {
      const p = markProgress(t, m.t0, m.dur);
      return (
        <line
          key={i}
          x1={m.x1}
          y1={m.y1}
          x2={m.x1 + (m.x2 - m.x1) * p}
          y2={m.y1 + (m.y2 - m.y1) * p}
          stroke={m.color}
          strokeWidth={m.width}
          strokeDasharray={m.dash}
          strokeOpacity={m.opacity ?? 1}
          strokeLinecap="round"
        />
      );
    }
    case "rect": {
      const p = markProgress(t, m.t0, m.dur);
      const w = m.grow === "fade" ? m.w : m.w * p;
      const h = m.grow === "drag" ? m.h * p : m.h;
      const o = m.grow === "fade" ? p : 1;
      return (
        <rect
          key={i}
          x={m.x}
          y={m.y}
          width={Math.max(0, w)}
          height={Math.max(0, h)}
          fill={m.fill}
          fillOpacity={m.fillOpacity * o}
          stroke={m.stroke}
          strokeOpacity={m.stroke ? 0.55 * o : undefined}
          strokeWidth={m.stroke ? 1 : undefined}
          rx={2}
        />
      );
    }
    case "dot": {
      const s = easeOutBack(markProgress(t, m.t0, 0.35));
      return (
        <circle
          key={i}
          cx={0}
          cy={0}
          r={m.r}
          transform={`translate(${m.x},${m.y}) scale(${Math.max(0, s)})`}
          fill={INK}
          stroke={m.color}
          strokeWidth={2}
        />
      );
    }
    case "cross": {
      const s = easeOutBack(markProgress(t, m.t0, 0.3));
      return (
        <path
          key={i}
          d="M-3,-3L3,3M3,-3L-3,3"
          transform={`translate(${m.x},${m.y}) scale(${Math.max(0, s)})`}
          stroke={m.color}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      );
    }
    case "pulse":
      return <circle key={i} cx={m.x} cy={m.y} r={5} fill={m.color} className={styles.pulse} />;
    case "tag": {
      const s = easeOutBack(markProgress(t, m.t0, 0.35));
      const size = m.size ?? (compact ? 9.5 : 10.5);
      const w = textWidth(m.text, size);
      const ax = m.anchor === "middle" ? -w / 2 : m.anchor === "end" ? -w : 0;
      return (
        <g key={i} transform={`translate(${m.x},${m.y}) scale(${Math.max(0, s)})`}>
          {m.filled && <rect x={ax - 5} y={-size - 1} width={w + 10} height={size + 7} rx={(size + 7) / 2} fill={m.color} />}
          <text
            x={0}
            y={0}
            fontSize={size}
            fontWeight={700}
            textAnchor={m.anchor}
            fill={m.filled ? INK : m.color}
            stroke={m.filled ? undefined : INK}
            strokeWidth={m.filled ? undefined : 3}
            paintOrder="stroke"
            strokeLinejoin="round"
          >
            {m.text}
          </text>
          {m.strike && <line x1={ax - 2} x2={ax + w + 2} y1={-size * 0.35} y2={-size * 0.35} stroke={m.color} strokeWidth={1.4} />}
        </g>
      );
    }
  }
}

function Cursor({
  track,
  t,
  width,
  shadowId,
  compact,
}: {
  track: CursorTrack;
  t: number;
  width: number;
  shadowId: string;
  compact: boolean;
}) {
  const st = cursorAt(track, t);
  if (!st) return null;
  const { role } = track;
  const size = compact ? 9 : 9.5;
  const label = role.name;
  const w = textWidth(label, size) + 12;
  const flip = st.x > width - w - 24;
  return (
    <g transform={`translate(${st.x.toFixed(1)},${st.y.toFixed(1)})`} opacity={st.opacity}>
      <g transform={`scale(${st.pressed ? 0.85 : 1})`}>
        <path
          d="M0,0 L0,16.5 L4.3,12.7 L7.3,19.2 L10.1,18 L7.2,11.7 L12.8,11.5 Z"
          fill={role.color}
          stroke={INK}
          strokeWidth={1.3}
          strokeLinejoin="round"
          filter={`url(#${shadowId})`}
        />
      </g>
      <g transform={`translate(${flip ? -w - 4 : 11},${17})`}>
        <rect width={w} height={size + 6} rx={(size + 6) / 2} fill={role.color} />
        <text x={6} y={size + 1.5} fontSize={size} fontWeight={700} fill={INK}>
          {label}
        </text>
      </g>
    </g>
  );
}

/* ───────────────────────────── result panel ───────────────────────────── */

const ResultPanel = memo(function ResultPanel({
  analysis,
  revealed,
  compact,
  uid,
}: {
  analysis: ChartAnalysis;
  revealed: boolean;
  compact: boolean;
  uid: string;
}) {
  const { bias, meta } = analysis;
  const supports = analysis.zones.filter((z) => z.kind === "support").slice(0, compact ? 1 : 2);
  const resistances = analysis.zones.filter((z) => z.kind === "resistance").slice(0, compact ? 1 : 2);
  const reasons = bias.reasons.slice(0, compact ? 2 : 4);
  return (
    <div className="relative">
      <div
        className={`space-y-4 p-4 transition-[opacity,filter] duration-700 sm:p-5 ${revealed ? "opacity-100" : "pointer-events-none opacity-30 blur-[2px]"}`}
      >
        <div className={`grid gap-4 ${compact ? "" : "sm:grid-cols-[220px_1fr]"}`}>
          <div className="flex flex-col items-center rounded-xl bg-bg px-3 pt-3 pb-2 text-center">
            <p className="text-xs font-semibold text-muted">현재 구조는 어느 쪽?</p>
            <BiasGauge bias={bias} settled={revealed} size={compact ? 170 : 196} id={`${uid}-gauge`} />
            <p className={`mt-1 text-xl font-extrabold ${biasToneClass(bias.side)}`}>{bias.label}</p>
            <p className="num text-xs text-muted">구조 점수 {fmtScore(bias.score)} / ±100</p>
          </div>
          <div className="min-w-0 space-y-3">
            {reasons.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted">판단 근거</p>
                <ul className="space-y-1.5 text-sm">
                  {reasons.map((r, i) => (
                    <li key={i} className="flex gap-2">
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          r.sign > 0 ? "bg-up-soft text-up" : r.sign < 0 ? "bg-down-soft text-down" : "bg-bg text-muted"
                        }`}
                      >
                        {r.sign > 0 ? "+" : r.sign < 0 ? "−" : "·"}
                      </span>
                      <span className="text-sub">
                        <span className="sr-only">{r.sign > 0 ? "상승 쪽 근거: " : r.sign < 0 ? "하락 쪽 근거: " : "참고: "}</span>
                        {r.text}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">가까운 지지·저항 (현재가 {fmtAxisPrice(analysis.price, meta)})</p>
              <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
                {resistances.map((z, i) => (
                  <ZoneRow key={`r${i}`} z={z} meta={meta} />
                ))}
                {supports.map((z, i) => (
                  <ZoneRow key={`s${i}`} z={z} meta={meta} />
                ))}
                {!supports.length && !resistances.length && <li className="text-muted">가까운 구간이 없습니다</li>}
              </ul>
            </div>
          </div>
        </div>

        {!compact && (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-line border-l-4 border-l-up bg-surface p-3">
              <p className="text-xs font-bold text-up">위로 올라선다면</p>
              <p className="mt-1 text-sm leading-6 text-sub">{analysis.scenarios.up}</p>
            </div>
            <div className="rounded-xl border border-line border-l-4 border-l-down bg-surface p-3">
              <p className="text-xs font-bold text-down">아래로 내려간다면</p>
              <p className="mt-1 text-sm leading-6 text-sub">{analysis.scenarios.down}</p>
            </div>
          </div>
        )}

        <div className="rounded-xl bg-accent-soft p-3">
          <p className="text-xs font-bold text-premium">3줄 요약</p>
          <ol className="mt-1 space-y-1 text-sm leading-6 text-ink">
            {(compact ? analysis.summary.slice(0, 2) : analysis.summary).map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="num shrink-0 font-bold text-premium">{i + 1}.</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </div>

        {!compact && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">매일 새 종가가 반영되면 분석이 다시 그려집니다. 내일의 구조도 확인해 보세요.</p>
            <ShareButton title={`${meta.name} 차트 구조 분석 · ${bias.label}`} text={analysis.summary[0]} label="분석 결과 공유" />
          </div>
        )}

        {!compact && (
          <details className="rounded-xl border border-line p-3 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-ink">
              용어 풀이 (BOS · CHoCH · 유동성 · OTE)
            </summary>
            <dl className="mt-2 space-y-2 text-sub">
              <div>
                <dt className="font-semibold text-ink">스윙 고점·저점 (HH·LH·HL·LL)</dt>
                <dd>
                  앞뒤 며칠보다 높거나 낮았던 종가. 직전보다 높은 고점(HH)·저점(HL)이면 상승 구조, 낮은 고점(LH)·저점(LL)이면 하락 구조로
                  봅니다.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">BOS · CHoCH</dt>
                <dd>BOS는 추세 방향으로 직전 스윙을 넘어선 것, CHoCH는 처음으로 추세 반대 방향 스윙을 넘어선 것(성격 변화)입니다.</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">유동성</dt>
                <dd>
                  거의 같은 높이의 고점·저점이 두 번 이상 나온 자리. 주문이 몰려 있을 수 있는 가격대로 보며, 이미 넘어선 곳은
                  &lsquo;스윕&rsquo;으로 표시합니다.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">균형가 · 프리미엄 · 디스카운트</dt>
                <dd>최근 거래 범위의 50% 가격이 균형가이고, 그 위를 프리미엄(상대적으로 비싼 쪽), 아래를 디스카운트(싼 쪽)라 부릅니다.</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">OTE</dt>
                <dd>최근 한 번의 움직임을 62~79% 되돌린 가격대. ICT 이론에서 되돌림을 관찰하는 구간입니다.</dd>
              </div>
            </dl>
          </details>
        )}
      </div>
      {!revealed && (
        <div className="pointer-events-none absolute inset-0 flex items-start justify-center pt-10" aria-hidden="true">
          <span className="rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-white shadow">분석이 끝나면 결과가 나타납니다</span>
        </div>
      )}
    </div>
  );
});

function ZoneRow({ z, meta }: { z: PriceZone; meta: ChartAnalysis["meta"] }) {
  const isSup = z.kind === "support";
  return (
    <li className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-2">
      <span
        className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${isSup ? "bg-down-soft text-down" : "bg-up-soft text-up"}`}
      >
        {isSup ? "지지" : "저항"}
      </span>
      <span className="num min-w-0 flex-1 truncate text-ink">
        {fmtAxisPrice(z.low, meta)}~{fmtAxisPrice(z.high, meta)}
      </span>
      <span className="num shrink-0 text-xs text-muted">{fmtPct(z.distancePct, 1)}</span>
      <span className="shrink-0 text-[10px] tracking-tighter text-accent" title={`강도 ${z.strength}/3`}>
        <span aria-hidden="true">{"●".repeat(z.strength) + "○".repeat(3 - z.strength)}</span>
        <span className="sr-only">강도 {z.strength}/3</span>
      </span>
    </li>
  );
}

/* ───────────────────────────── fallback ───────────────────────────── */

function InsufficientCard({ analysis, footer, className = "" }: { analysis: ChartAnalysis; footer?: ReactNode; className?: string }) {
  const { meta } = analysis;
  return (
    <section className={`card ${className}`} aria-label={`${meta.name} 차트 분석`}>
      <div className={`${styles.stage} flex flex-col items-center gap-2 rounded-xl px-4 py-10 text-center text-white`}>
        <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold">자동 분석 시연</span>
        <p className="text-base font-bold">{meta.name} 차트 분석을 준비하고 있어요</p>
        <p className="max-w-sm text-sm leading-6 text-white/70">
          구조를 읽기에 일봉 데이터가 아직 충분하지 않습니다. 종가가 더 쌓이면 지지·저항과 시장 구조를 자동으로 그려 드릴게요.
        </p>
        <Link href={meta.marketHref} className="btn mt-2 border border-white/25 bg-white/10 text-white hover:bg-white/20">
          {meta.name} 시세 보기
        </Link>
      </div>
      <p className="mt-3 text-[11px] leading-5 text-muted">
        ※ {ANALYSIS_NOTES[0]} · {ANALYSIS_NOTES[1]}
      </p>
      {footer && <div className="mt-3 border-t border-line pt-3">{footer}</div>}
    </section>
  );
}
