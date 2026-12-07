/**
 * Hand-made ChartAnalysis fixture: 비트코인 (BTC/USD), 200 daily closes ending 2026-12-07 (KST).
 * The close path is built from the swing anchors below (piecewise-linear + a small deterministic wiggle),
 * so swings, structure events, zones, liquidity and the dealing range are consistent with the line.
 * Used by the component tests and as a preview. Not real market data.
 */
import type { ChartAnalysis, PriceZone, SwingPoint } from "@/lib/analysis/chart/contracts";
import type { Point } from "@/lib/types";

const DAY = 86400;
/** 2026-12-07T00:00:00Z = 2026-12-07 09:00 KST */
const END = Date.UTC(2026, 11, 7) / 1000;
const N = 200;
const START = END - (N - 1) * DAY;
const tOf = (i: number) => START + i * DAY;

/** [day index, close] swing anchors (first and last are the window ends, not swings). */
const ANCHORS: [number, number][] = [
  [0, 88000],
  [14, 96500],
  [26, 90500],
  [42, 104000],
  [55, 97000],
  [70, 109500],
  [84, 97300],
  [97, 106000],
  [110, 93500],
  [124, 101500],
  [136, 89800],
  [150, 98800],
  [162, 90100],
  [176, 104500],
  [188, 99200],
  [199, 102800],
];

function buildPoints(): Point[] {
  const out: Point[] = [];
  for (let a = 0; a < ANCHORS.length - 1; a++) {
    const [i0, p0] = ANCHORS[a];
    const [i1, p1] = ANCHORS[a + 1];
    for (let i = i0; i < i1; i++) {
      const u = (i - i0) / (i1 - i0);
      const s = u * u * (3 - 2 * u); // smoothstep: rounded turns
      const base = p0 + (p1 - p0) * (0.35 * u + 0.65 * s);
      const env = Math.sin(Math.PI * u);
      const wiggle = base * env * (0.006 * Math.sin(i * 2.3) + 0.004 * Math.sin(i * 0.9 + 1));
      out.push([tOf(i), Math.round(base + wiggle)]);
    }
  }
  const [iLast, pLast] = ANCHORS[ANCHORS.length - 1];
  out.push([tOf(iLast), pLast]);
  return out;
}

const points = buildPoints();
const price = points[points.length - 1][1];
const prev = points[points.length - 2][1];

const SWING_LABELS: Record<number, SwingPoint["label"]> = {
  42: "HH",
  55: "HL",
  70: "HH",
  84: "HL",
  97: "LH",
  110: "LL",
  124: "LH",
  136: "LL",
  150: "LH",
  162: "HL",
  176: "HH",
  188: "HL",
};

const swings: SwingPoint[] = ANCHORS.slice(1, -1).map(([i, p], k) => ({
  t: tOf(i),
  price: p,
  kind: k % 2 === 0 ? "high" : "low",
  label: SWING_LABELS[i],
}));

function zone(kind: PriceZone["kind"], low: number, high: number, touches: number, strength: 1 | 2 | 3, lastDay: number): PriceZone {
  const mid = (low + high) / 2;
  return { kind, low, high, mid, touches, strength, lastT: tOf(lastDay), distancePct: (mid / price - 1) * 100 };
}

const zones: PriceZone[] = [
  zone("resistance", 104000, 104500, 2, 2, 176),
  zone("resistance", 105600, 106000, 1, 1, 97),
  zone("support", 98800, 99500, 2, 2, 188),
  zone("support", 96500, 97300, 3, 2, 84),
  zone("resistance", 109200, 109800, 1, 1, 70),
  zone("support", 89800, 90500, 3, 3, 162),
].sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct));

const rangeHigh = 104500;
const rangeLow = 90100;
const leg = rangeHigh - rangeLow;

export const SAMPLE_ANALYSIS: ChartAnalysis = {
  meta: {
    id: "bitcoin",
    name: "비트코인",
    pairLabel: "BTC/USD",
    currency: "USD",
    digits: 0,
    marketHref: "/bitcoin",
  },
  asOf: END,
  points,
  price,
  changePct: (price / prev - 1) * 100,
  swings,
  trend: "up",
  events: [
    { kind: "CHoCH", direction: "down", t: tOf(106), level: 97300, swingT: tOf(84) },
    { kind: "BOS", direction: "down", t: tOf(132), level: 93500, swingT: tOf(110) },
    { kind: "CHoCH", direction: "up", t: tOf(171), level: 98800, swingT: tOf(150) },
    { kind: "BOS", direction: "up", t: tOf(173), level: 101500, swingT: tOf(124) },
  ],
  zones,
  liquidity: [
    { kind: "buy-side", price: 104250, ts: [tOf(42), tOf(176)], swept: false },
    { kind: "sell-side", price: 89950, ts: [tOf(136), tOf(162)], swept: false },
    { kind: "sell-side", price: 97150, ts: [tOf(55), tOf(84)], swept: true },
  ],
  range: {
    high: rangeHigh,
    low: rangeLow,
    highT: tOf(176),
    lowT: tOf(162),
    eq: (rangeHigh + rangeLow) / 2,
    position: (price - rangeLow) / leg,
    zone: "premium",
    ote: { low: rangeHigh - 0.79 * leg, high: rangeHigh - 0.62 * leg, legDirection: "up" },
  },
  bias: {
    score: 34,
    side: "up",
    label: "약한 상승 우위",
    reasons: [
      { text: "최근 CHoCH와 BOS가 모두 위쪽으로 나와 구조가 상승으로 바뀌었습니다", sign: 1 },
      { text: "스윙 저점이 90,100 → 99,200달러로 높아지고 있습니다(HL)", sign: 1 },
      { text: "현재가가 거래 범위 상단 88% 지점(프리미엄)이라 가격 부담이 있는 위치입니다", sign: -1 },
      { text: "바로 위 104,000~104,500달러에 저항 구간과 같은 고점(유동성)이 겹쳐 있습니다", sign: -1 },
      { text: "분석 구간 앞부분은 LH·LL이 이어진 하락 구조였습니다", sign: 0 },
    ],
  },
  scenarios: {
    up: "종가가 104,500달러(저항 구간·같은 고점) 위로 올라서면 위쪽 유동성을 넘어서는 것이라 상승 구조가 한층 뚜렷해집니다.",
    down: "종가가 99,200달러(최근 HL) 아래로 내려가면 상승 전환이 흔들리고, 93,100~95,600달러 OTE 구간이 다음 관찰 지점이 됩니다.",
  },
  summary: [
    "12월 7일 기준 비트코인 종가는 102,800달러로, 상승 CHoCH 이후 고점과 저점이 함께 높아지는 구조입니다.",
    "현재가는 거래 범위 상단(프리미엄)에 있고, 바로 위 104,000달러대에 저항과 같은 고점이 겹쳐 있습니다.",
    "구조 점수 +34로 '약한 상승 우위'이며, 99,200달러 지지 유지 여부가 다음 관찰 포인트입니다.",
  ],
};

/** Same asset with too little data: the component must show the friendly fallback. */
export const INSUFFICIENT_ANALYSIS: ChartAnalysis = {
  ...SAMPLE_ANALYSIS,
  points: SAMPLE_ANALYSIS.points.slice(-12),
  swings: [],
  events: [],
  zones: [],
  liquidity: [],
  range: null,
  bias: { score: 0, side: "neutral", label: "중립", reasons: [] },
  insufficient: true,
};
