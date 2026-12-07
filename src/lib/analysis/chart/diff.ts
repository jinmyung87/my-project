/**
 * "어제와 달라진 점" — compares today's chart analysis with the same engine run one daily bar earlier
 * (analyzeChart(series.slice(0, -1))). Pure and deterministic; only facts both analyses contain.
 * No hit-rate or accuracy claims: this lists what changed in the structure, nothing more.
 */
import type { ChartAnalysis, PriceZone, StructureEvent } from "./contracts";
import { fmtBand, fmtLevel, monthDay } from "./engine";

export type ZoneChangeType = "new" | "gone" | "flipped" | "stronger" | "weaker";

export interface ZoneChange {
  type: ZoneChangeType;
  /** kind today (for "gone": the kind it had yesterday) */
  kind: PriceZone["kind"];
  low: number;
  high: number;
  fromKind?: PriceZone["kind"];
  fromStrength?: number;
  toStrength?: number;
}

export interface AnalysisChange {
  prevAsOf: number;
  curAsOf: number;
  bias: { from: string; to: string; fromScore: number; toScore: number; changed: boolean; delta: number };
  trend: { from: ChartAnalysis["trend"]; to: ChartAnalysis["trend"]; changed: boolean };
  /** BOS/CHoCH confirmed by bars after the previous analysis */
  newEvents: StructureEvent[];
  zoneChanges: ZoneChange[];
  /** plain-Korean lines, most important first */
  lines: string[];
}

const TREND_KO: Record<ChartAnalysis["trend"], string> = { up: "상승 구조", down: "하락 구조", range: "박스권 구조" };
const KIND_KO: Record<PriceZone["kind"], string> = { support: "지지", resistance: "저항" };
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const overlaps = (a: PriceZone, b: PriceZone) => a.low <= b.high && b.low <= a.high;

export function diffZones(prev: PriceZone[], cur: PriceZone[]): ZoneChange[] {
  const out: ZoneChange[] = [];
  for (const p of prev) {
    const same = cur.find((c) => c.kind === p.kind && overlaps(c, p));
    if (same) {
      if (same.strength !== p.strength)
        out.push({ type: same.strength > p.strength ? "stronger" : "weaker", kind: same.kind, low: same.low, high: same.high, fromStrength: p.strength, toStrength: same.strength });
      continue;
    }
    const other = cur.find((c) => c.kind !== p.kind && overlaps(c, p));
    if (other) out.push({ type: "flipped", kind: other.kind, fromKind: p.kind, low: other.low, high: other.high });
    else out.push({ type: "gone", kind: p.kind, low: p.low, high: p.high });
  }
  for (const c of cur) {
    if (!prev.some((p) => overlaps(c, p))) out.push({ type: "new", kind: c.kind, low: c.low, high: c.high });
  }
  const order: Record<ZoneChangeType, number> = { flipped: 0, new: 1, gone: 2, stronger: 3, weaker: 4 };
  return out.sort((a, b) => order[a.type] - order[b.type]);
}

function zoneLine(z: ZoneChange, a: ChartAnalysis): string {
  const band = fmtBand(z.low, z.high, a.meta);
  switch (z.type) {
    case "flipped":
      return `${KIND_KO[z.fromKind ?? z.kind]} 구간 ${band} → ${KIND_KO[z.kind]} 구간으로 역할 변경 (종가가 ${z.kind === "resistance" ? "아래로 내려감" : "위로 올라섬"})`;
    case "new":
      return `가까운 ${KIND_KO[z.kind]} 구간에 ${band} 새로 포함`;
    case "gone":
      return `${KIND_KO[z.kind]} 구간 ${band} — 가까운 구간 목록에서 빠짐`;
    case "stronger":
    case "weaker":
      return `${KIND_KO[z.kind]} 구간 ${band} 강도 ${z.fromStrength}/3 → ${z.toStrength}/3`;
  }
}

function eventLine(e: StructureEvent, a: ChartAnalysis): string {
  const dir = e.direction === "up" ? "상승" : "하락";
  const what = e.direction === "up" ? `직전 고점 ${fmtLevel(e.level, a.meta)} 위로 마감` : `직전 저점 ${fmtLevel(e.level, a.meta)} 아래로 마감`;
  return `새 구조 신호: ${monthDay(e.t)} ${e.kind}(${dir} 쪽) — ${what}`;
}

/**
 * Compare two analyses of the same asset. null when either is insufficient, the assets differ,
 * or `prev` is not strictly older than `cur`.
 */
export function diffAnalyses(prev: ChartAnalysis | null | undefined, cur: ChartAnalysis | null | undefined): AnalysisChange | null {
  if (!prev || !cur || prev.insufficient || cur.insufficient) return null;
  if (prev.meta.id !== cur.meta.id || !(prev.asOf < cur.asOf)) return null;

  const bias = {
    from: prev.bias.label,
    to: cur.bias.label,
    fromScore: prev.bias.score,
    toScore: cur.bias.score,
    changed: prev.bias.label !== cur.bias.label,
    delta: cur.bias.score - prev.bias.score,
  };
  const trend = { from: prev.trend, to: cur.trend, changed: prev.trend !== cur.trend };
  const newEvents = cur.events.filter((e) => e.t > prev.asOf);
  const zoneChanges = diffZones(prev.zones, cur.zones);

  const lines: string[] = [];
  lines.push(
    bias.changed
      ? `우위 변화: ${bias.from} → ${bias.to} (점수 ${signed(bias.fromScore)} → ${signed(bias.toScore)})`
      : `우위 유지: ${bias.to} (점수 ${signed(bias.fromScore)} → ${signed(bias.toScore)})`,
  );
  if (trend.changed) lines.push(`구조 변화: ${TREND_KO[trend.from]} → ${TREND_KO[trend.to]}`);
  for (const e of newEvents) lines.push(eventLine(e, cur));
  for (const z of zoneChanges.slice(0, 4)) lines.push(zoneLine(z, cur));
  if (!trend.changed && !newEvents.length && !zoneChanges.length) lines.push("지지·저항 구간과 시장 구조는 직전 일봉 때와 같습니다.");

  return { prevAsOf: prev.asOf, curAsOf: cur.asOf, bias, trend, newEvents, zoneChanges, lines };
}
