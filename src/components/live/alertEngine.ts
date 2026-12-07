/**
 * Browser condition alerts — pure evaluation (no React, no storage, no clock: `now` is passed in).
 * Unit-tested in __tests__/alertEngine.test.ts.
 *
 * De-duplication: each condition fires once per crossing. After it fires it is "disarmed" and re-arms only when
 * the value moves back past the threshold by a small hysteresis margin. A condition that is already true when it
 * is created does not fire until it has been false once (no surprise notification right after saving).
 * Copy rule: descriptive only — never buy/sell wording.
 */
import type { ChartAssetId } from "@/lib/analysis/chart/contracts";
import { fmtPct, isNum } from "@/lib/format";
import { fmtBandTa, fmtLive } from "./format";
import { taHref, type LiveQuote, type QuotesPayload } from "./types";

export type AlertKind = "above" | "below" | "move" | "kimchi" | "zone" | "bias";

interface Base {
  id: string;
  kind: AlertKind;
  /** epoch ms */
  createdAt: number;
  enabled: boolean;
  /** undefined until first evaluation; false after firing until the value moves back */
  armed?: boolean;
  lastFiredAt?: number;
  fireCount?: number;
}
export interface PriceAlert extends Base {
  kind: "above" | "below";
  key: string;
  value: number;
}
export interface MoveAlert extends Base {
  kind: "move";
  key: string;
  /** absolute % (e.g. 3 = ±3%) */
  pct: number;
}
export interface KimchiAlert extends Base {
  kind: "kimchi";
  /** BTC 김프 ≥ pct */
  pct: number;
}
export interface ZoneAlert extends Base {
  kind: "zone";
  asset: ChartAssetId;
}
export interface BiasAlert extends Base {
  kind: "bias";
  asset: ChartAssetId;
  /** label the user last saw (baseline); set on first evaluation */
  label?: string;
}
export type AlertCondition = PriceAlert | MoveAlert | KimchiAlert | ZoneAlert | BiasAlert;

/** Draft from the form (id / timestamps are added by the store). */
export type AlertDraft =
  | { kind: "above" | "below"; key: string; value: number }
  | { kind: "move"; key: string; pct: number }
  | { kind: "kimchi"; pct: number }
  | { kind: "zone"; asset: ChartAssetId }
  | { kind: "bias"; asset: ChartAssetId };

export interface AlertFire {
  id: string;
  title: string;
  body: string;
  /** internal page to open on click */
  href: string;
  /** Notification tag (replaces an older notification of the same condition) */
  tag: string;
}

/** Max saved conditions per browser. */
export const MAX_ALERTS = 20;
/** Max notifications from one evaluation (protects against a flood after a long sleep). */
export const MAX_FIRES_PER_RUN = 3;
/** A condition never fires twice within this window, even if it re-armed. */
export const FIRE_COOLDOWN_MS = 5 * 60_000;
/** Hysteresis for re-arming price conditions (0.1%) and percentage conditions (0.1 %p). */
export const REARM_PRICE = 0.001;
export const REARM_PCT = 0.1;

const josaI = (name: string) => {
  const last = name.charCodeAt(name.length - 1);
  if (last < 0xac00 || last > 0xd7a3) return `${name}이(가)`;
  return (last - 0xac00) % 28 ? `${name}이` : `${name}가`;
};

function quoteOf(data: QuotesPayload, key: string): LiveQuote | undefined {
  const q = data.q[key];
  return q && isNum(q.p) ? q : undefined;
}

interface State {
  /** condition currently true */
  active: boolean;
  /** condition is clearly false (beyond hysteresis) → may re-arm */
  clear: boolean;
  fire?: Omit<AlertFire, "id" | "tag">;
}

/** Evaluate one condition against the payload. undefined = data missing → leave the condition untouched. */
function stateOf(c: AlertCondition, data: QuotesPayload): State | undefined {
  switch (c.kind) {
    case "above":
    case "below": {
      const q = quoteOf(data, c.key);
      if (!q || !isNum(c.value) || c.value <= 0) return undefined;
      const up = c.kind === "above";
      const active = up ? q.p >= c.value : q.p <= c.value;
      const clear = up ? q.p < c.value * (1 - REARM_PRICE) : q.p > c.value * (1 + REARM_PRICE);
      const level = fmtLive({ p: c.value, cur: q.cur });
      return {
        active,
        clear,
        fire: {
          title: `${q.n} ${level} ${up ? "도달" : "하회"}`,
          body: `${josaI(q.n)} ${level} ${up ? "이상으로 올라섰습니다" : "이하로 내려왔습니다"} (현재 ${fmtLive(q)}) — 시세 보기`,
          href: q.href,
        },
      };
    }
    case "move": {
      const q = quoteOf(data, c.key);
      if (!q || !isNum(q.c) || !isNum(c.pct) || c.pct <= 0) return undefined;
      const abs = Math.abs(q.c);
      return {
        active: abs >= c.pct,
        clear: abs < Math.max(0, c.pct - REARM_PCT),
        fire: {
          title: `${q.n} ${q.c > 0 ? "상승" : "하락"} ${fmtPct(q.c, 2)}`,
          body: `${josaI(q.n)} 오늘 ${fmtPct(q.c, 2)} 움직여 설정한 ±${c.pct}%를 넘었습니다 (현재 ${fmtLive(q)}) — 시세 보기`,
          href: q.href,
        },
      };
    }
    case "kimchi": {
      const q = quoteOf(data, "kimchi:btc");
      if (!q || !isNum(c.pct)) return undefined;
      return {
        active: q.p >= c.pct,
        clear: q.p < c.pct - REARM_PCT,
        fire: {
          title: `비트코인 김프 ${fmtPct(q.p, 2)}`,
          body: `비트코인 김치 프리미엄이 설정한 ${fmtPct(c.pct, 1)} 이상인 ${fmtPct(q.p, 2)}입니다 — 김프 보기`,
          href: "/bitcoin#kimchi",
        },
      };
    }
    case "zone": {
      const ta = data.ta[c.asset];
      if (!ta || !isNum(ta.px)) return undefined;
      const px = ta.px;
      const inside = (b?: [number, number]) => Boolean(b && px >= Math.min(b[0], b[1]) && px <= Math.max(b[0], b[1]));
      const inSup = inside(ta.sup);
      const inRes = !inSup && inside(ta.res);
      const band = inSup ? ta.sup : inRes ? ta.res : undefined;
      return {
        active: inSup || inRes,
        clear: !inSup && !inRes,
        fire: band
          ? {
              title: `${ta.n} ${inSup ? "지지" : "저항"} 구간 진입`,
              body: `${josaI(ta.n)} ${inSup ? "지지" : "저항"} 구간(${fmtBandTa(band, ta)})에 들어왔습니다 — 분석 보기`,
              href: taHref(c.asset),
            }
          : undefined,
      };
    }
    case "bias":
      return undefined; // handled separately (label change, not a threshold)
  }
}

/**
 * Evaluate all conditions. Returns the updated list (same object for untouched conditions) and the fires,
 * at most MAX_FIRES_PER_RUN. `changed` tells the caller whether to persist.
 */
export function evaluateAlerts(
  conditions: readonly AlertCondition[],
  data: QuotesPayload,
  now: number,
): { next: AlertCondition[]; fired: AlertFire[]; changed: boolean } {
  const fired: AlertFire[] = [];
  let changed = false;
  const next = conditions.map((c): AlertCondition => {
    if (!c.enabled) return c;

    if (c.kind === "bias") {
      const ta = data.ta[c.asset];
      if (!ta || !ta.b) return c;
      if (c.label === undefined) {
        changed = true;
        return { ...c, label: ta.b, armed: true };
      }
      if (ta.b === c.label) return c;
      const cooling = c.lastFiredAt !== undefined && now - c.lastFiredAt < FIRE_COOLDOWN_MS;
      if (cooling || fired.length >= MAX_FIRES_PER_RUN) return c;
      changed = true;
      fired.push({
        id: c.id,
        tag: `st-alert-${c.id}`,
        title: `${ta.n} 구조 진단 변경`,
        body: `${ta.n} 차트 구조가 '${c.label}'에서 '${ta.b}'(으)로 바뀌었습니다 — 분석 보기`,
        href: taHref(c.asset),
      });
      return { ...c, label: ta.b, lastFiredAt: now, fireCount: (c.fireCount ?? 0) + 1 };
    }

    const st = stateOf(c, data);
    if (!st) return c;

    if (c.armed === undefined) {
      // first look: arm only when currently false (no fire for a condition that is already true)
      changed = true;
      return { ...c, armed: !st.active };
    }
    if (!c.armed) {
      if (st.clear) {
        changed = true;
        return { ...c, armed: true };
      }
      return c;
    }
    if (!st.active || !st.fire) return c;
    const cooling = c.lastFiredAt !== undefined && now - c.lastFiredAt < FIRE_COOLDOWN_MS;
    if (cooling || fired.length >= MAX_FIRES_PER_RUN) return c;
    changed = true;
    fired.push({ id: c.id, tag: `st-alert-${c.id}`, ...st.fire });
    return { ...c, armed: false, lastFiredAt: now, fireCount: (c.fireCount ?? 0) + 1 };
  });
  return { next, fired, changed };
}

/** Human description for lists: "비트코인 64,000,000원 이상" */
export function describeAlert(c: AlertCondition | AlertDraft, data: QuotesPayload | null, names?: Record<string, string>): string {
  const nameOf = (key: string) => data?.q[key]?.n ?? names?.[key] ?? key;
  const taName = (a: ChartAssetId) => data?.ta[a]?.n ?? names?.[`ta:${a}`] ?? a;
  switch (c.kind) {
    case "above":
    case "below": {
      const cur = data?.q[c.key]?.cur ?? "";
      return `${nameOf(c.key)} ${fmtLive({ p: c.value, cur })} ${c.kind === "above" ? "이상" : "이하"}`;
    }
    case "move":
      return `${nameOf(c.key)} 오늘 등락 ±${c.pct}% 이상`;
    case "kimchi":
      return `비트코인 김프 ${c.pct}% 이상`;
    case "zone":
      return `${taName(c.asset)} 가까운 지지·저항 구간 진입`;
    case "bias":
      return `${taName(c.asset)} 구조 진단(상승·하락 우위) 변경`;
  }
}

/** Validate & normalise untrusted (localStorage) data. */
export function normalizeAlert(x: unknown): AlertCondition | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || !/^[\w-]{1,40}$/.test(o.id)) return null;
  const base = {
    id: o.id,
    createdAt: isNum(o.createdAt) ? o.createdAt : 0,
    enabled: o.enabled !== false,
    armed: typeof o.armed === "boolean" ? o.armed : undefined,
    lastFiredAt: isNum(o.lastFiredAt) ? o.lastFiredAt : undefined,
    fireCount: isNum(o.fireCount) ? o.fireCount : undefined,
  };
  const key = typeof o.key === "string" && /^[a-z]+(:[a-z0-9-]{1,64})?$/.test(o.key) ? o.key : null;
  const asset = typeof o.asset === "string" && /^[a-z0-9-]{1,64}$/.test(o.asset) ? (o.asset as ChartAssetId) : null;
  switch (o.kind) {
    case "above":
    case "below":
      return key && isNum(o.value) && o.value > 0 ? { ...base, kind: o.kind, key, value: o.value } : null;
    case "move":
      return key && isNum(o.pct) && o.pct > 0 && o.pct <= 100 ? { ...base, kind: "move", key, pct: o.pct } : null;
    case "kimchi":
      return isNum(o.pct) && Math.abs(o.pct) <= 100 ? { ...base, kind: "kimchi", pct: o.pct } : null;
    case "zone":
      return asset ? { ...base, kind: "zone", asset } : null;
    case "bias":
      return asset ? { ...base, kind: "bias", asset, label: typeof o.label === "string" ? o.label.slice(0, 30) : undefined } : null;
  }
  return null;
}
