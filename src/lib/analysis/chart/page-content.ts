/**
 * Text builders for the /analysis pages (hub, per-asset page, OG image, RSS). Pure functions of ChartAnalysis.
 * Descriptive "구조 진단" only: no buy/sell wording, no targets, no hit-rate claims.
 */
import type { FaqItem } from "../contracts";
import { fmtPct } from "../../format";
import { topic } from "../signal";
import type { ChartAnalysis, ChartAssetMeta, PriceZone } from "./contracts";
import { fmtBand, fmtLevel, monthDay } from "./engine";

export const NOT_ADVICE = "과거 가격 패턴으로 본 구조 진단이며, 앞으로의 가격을 예측하거나 매매를 권유하지 않습니다.";

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** "가/이" subject particle (Hangul batchim, digits read in Korean, a few Latin endings). */
export function subj(word: string): string {
  const w = word.trim();
  const ch = w.slice(-1);
  const code = ch.charCodeAt(0);
  let batchim: boolean;
  if (code >= 0xac00 && code <= 0xd7a3) batchim = (code - 0xac00) % 28 !== 0;
  else if (/[0-9]/.test(ch)) batchim = "013678".includes(ch);
  else if (/[a-z]/i.test(ch)) batchim = "lmnr".includes(ch.toLowerCase());
  else return `${w}이(가)`;
  return `${w}${batchim ? "이" : "가"}`;
}

/** Nearest zone of a kind (zones are already sorted by |distance| in the engine; re-sort to be safe). */
export function nearestZone(a: ChartAnalysis, kind: PriceZone["kind"]): PriceZone | undefined {
  return a.zones.filter((z) => z.kind === kind).sort((x, y) => Math.abs(x.distancePct) - Math.abs(y.distancePct))[0];
}

export function zonesOf(a: ChartAnalysis, kind: PriceZone["kind"]): PriceZone[] {
  return a.zones.filter((z) => z.kind === kind).sort((x, y) => Math.abs(x.distancePct) - Math.abs(y.distancePct));
}

/** "$88,100~$89,500 (-2.1%)" */
export function zoneText(z: PriceZone, meta: ChartAssetMeta): string {
  return `${fmtBand(z.low, z.high, meta)} (${fmtPct(z.distancePct, 1)})`;
}

export const scoreText = (score: number) => `${signed(Math.round(score))}점`;

/* ───────────────────────────── metadata ───────────────────────────── */

const isCoin = (meta: ChartAssetMeta) => meta.group === "coin" && Boolean(meta.symbol);

export function analysisTitle(meta: ChartAssetMeta): string {
  if (isCoin(meta)) return `${meta.name} 지지선·저항선 오늘 — ${meta.symbol} 차트 분석·상승/하락 우위 진단`;
  return `${meta.name} 지지선·저항선 오늘 — 차트 분석·ICT 구조·상승/하락 우위 진단`;
}

export function analysisH1(meta: ChartAssetMeta, asOf: number | null | undefined): string {
  if (isCoin(meta)) {
    const base = `${meta.name} 지지선·저항선 오늘 — ${meta.symbol} 차트 분석`;
    return asOf ? `${base} (${monthDay(asOf)})` : base;
  }
  return asOf ? `${meta.name} 차트 분석 — 지지선·저항선 (${monthDay(asOf)})` : `${meta.name} 차트 분석 — 지지선·저항선`;
}

export function analysisKeywords(meta: ChartAssetMeta): string[] {
  const n = meta.name;
  const base = [
    `${n} 지지선`,
    `${n} 저항선`,
    `${n} 차트 분석`,
    `${n} 차트`,
    `${n} 기술적 분석`,
    `${n} 전망`,
    `${n} ICT`,
  ];
  const sym = meta.symbol;
  const symbolWords = sym
    ? [
        `${sym} 지지선`,
        `${sym} 저항선`,
        `${sym} 차트 분석`,
        `${sym} 차트`,
        `${sym} chart analysis`,
        `${sym} support resistance`,
        `${sym}/KRW`,
        ...(meta.group === "coin" ? [`${n} 코인 차트`, `${n} 시세 차트`] : []),
      ]
    : [];
  return [...base, ...symbolWords, "지지선 저항선", "ICT 이론", "BOS CHoCH", "유동성 스윕", "프리미엄 디스카운트", "OTE"];
}

/* ───────────────────────────── navigation helpers ───────────────────────────── */

/** The asset after `id` in `list` (wraps around to the first). null when the list has no other asset. */
export function nextAsset<T extends { id: string }>(list: readonly T[], id: string): T | null {
  if (!list.length) return null;
  const i = list.findIndex((m) => m.id === id);
  if (i < 0) return list[0];
  if (list.length === 1) return null;
  return list[(i + 1) % list.length];
}

/** Other sufficient analyses on the same bias side as `a`, strongest-first (by |score|), at most `limit`. */
export function sameBiasAssets(a: ChartAnalysis, all: readonly ChartAnalysis[], limit = 6): ChartAnalysis[] {
  return all
    .filter((x) => x.meta.id !== a.meta.id && !x.insufficient && x.bias.side === a.bias.side)
    .sort((x, y) => Math.abs(y.bias.score) - Math.abs(x.bias.score))
    .slice(0, limit);
}

export const BIAS_SIDE_LABEL: Record<ChartAnalysis["bias"]["side"], string> = { up: "상승 우위", neutral: "중립", down: "하락 우위" };

/** Sufficient analyses split by bias side, each sorted by score (up: highest first, down: lowest first, neutral: by |score|). */
export function groupByBias(list: readonly ChartAnalysis[]): Record<ChartAnalysis["bias"]["side"], ChartAnalysis[]> {
  const ok = list.filter((a) => !a.insufficient);
  return {
    up: ok.filter((a) => a.bias.side === "up").sort((x, y) => y.bias.score - x.bias.score),
    neutral: ok.filter((a) => a.bias.side === "neutral").sort((x, y) => Math.abs(x.bias.score) - Math.abs(y.bias.score)),
    down: ok.filter((a) => a.bias.side === "down").sort((x, y) => x.bias.score - y.bias.score),
  };
}

export function analysisDescription(a: ChartAnalysis | null, meta: ChartAssetMeta): string {
  if (!a || a.insufficient) {
    return `${meta.name} 일봉 종가로 지지선·저항선, BOS·CHoCH, 유동성, 프리미엄/디스카운트를 자동으로 그려 보는 차트 구조 진단입니다.`;
  }
  const s = nearestZone(a, "support");
  const r = nearestZone(a, "resistance");
  const parts = [
    `${monthDay(a.asOf)} 일봉 종가 기준 ${meta.name} ${fmtLevel(a.price, meta)}`,
    s ? `지지선 ${zoneText(s, meta)}` : "",
    r ? `저항선 ${zoneText(r, meta)}` : "",
  ].filter(Boolean);
  return `${parts.join(", ")}. 구조 점수 ${scoreText(a.bias.score)}(${a.bias.label}) — BOS·CHoCH, 유동성, 프리미엄/디스카운트로 본 ICT 구조 진단.`;
}

/* ───────────────────────────── FAQ ───────────────────────────── */

const EVENT_GENERIC =
  "BOS(Break of Structure)는 추세 방향으로 직전 스윙 고점(상승 추세)이나 저점(하락 추세)을 종가가 넘어선 것으로, 구조가 이어진다는 신호로 봅니다. CHoCH(Change of Character)는 그동안의 추세와 반대 방향으로 처음 스윙을 넘어선 것으로, 구조의 성격이 바뀌기 시작했다는 신호로 봅니다.";

export function analysisFaq(a: ChartAnalysis): FaqItem[] {
  const { meta } = a;
  const date = monthDay(a.asOf);
  const name = meta.name;
  const sups = zonesOf(a, "support");
  const ress = zonesOf(a, "resistance");
  const lows = a.points.length ? Math.min(...a.points.map((p) => p[1])) : a.price;
  const highs = a.points.length ? Math.max(...a.points.map((p) => p[1])) : a.price;

  const zoneAnswer = (zs: PriceZone[], kind: PriceZone["kind"]): string => {
    const word = kind === "support" ? "지지" : "저항";
    if (!zs.length) {
      return kind === "support"
        ? `${date} 일봉 종가 기준 ${topic(name)} 분석 기간(최근 ${a.points.length}개 일봉)의 저점권이라 아래쪽에 과거 가격이 멈췄던 지지 구간이 없습니다. 기간 중 가장 낮은 종가는 ${fmtLevel(lows, meta)}입니다.`
        : `${date} 일봉 종가 기준 ${topic(name)} 분석 기간(최근 ${a.points.length}개 일봉)의 고점권이라 위쪽에 과거 가격이 멈췄던 저항 구간이 없습니다. 기간 중 가장 높은 종가는 ${fmtLevel(highs, meta)}입니다.`;
    }
    const [z1, z2] = zs;
    const first = `${date} 일봉 종가 기준 ${name}의 가장 가까운 ${word} 구간은 ${fmtBand(z1.low, z1.high, meta)}로, 현재가 ${fmtLevel(a.price, meta)} 대비 ${fmtPct(z1.distancePct, 1)} 떨어져 있습니다. 과거 스윙 고점·저점이 ${z1.touches}번 모인 자리이며 강도는 ${z1.strength}/3입니다.`;
    const second = z2 ? ` 그다음 ${word} 구간은 ${zoneText(z2, meta)}입니다.` : "";
    return `${first}${second}\n${word} 구간은 과거에 가격이 돌아섰던 가격대를 정리한 것이며, 같은 자리에서 다시 멈춘다는 보장은 없습니다.`;
  };

  const reasons = a.bias.reasons.slice(0, 3).map((r) => r.text);
  const ev = a.events[a.events.length - 1];
  const evText = ev
    ? `\n${name} 차트에서 가장 최근 신호는 ${monthDay(ev.t)}의 ${ev.kind}(${ev.direction === "up" ? "상승" : "하락"} 쪽)로, 종가가 ${ev.direction === "up" ? "직전 고점" : "직전 저점"}(${fmtLevel(ev.level, meta)}) ${ev.direction === "up" ? "위로" : "아래로"} 마감했습니다.`
    : `\n최근 분석 기간의 ${name} 차트에서는 아직 BOS·CHoCH가 확인되지 않았습니다.`;

  return [
    { q: `${name} 지지선은 어디인가요?`, a: zoneAnswer(sups, "support") },
    { q: `${name} 저항선은 어디인가요?`, a: zoneAnswer(ress, "resistance") },
    {
      q: `지금 ${topic(name)} 상승 우위인가요, 하락 우위인가요?`,
      a: `${date} 기준 ${name}의 구조 점수는 ${scoreText(a.bias.score)}(범위 -100~+100)으로 '${a.bias.label}'입니다.${reasons.length ? `\n근거: ${reasons.join(" / ")}.` : ""}\n${NOT_ADVICE}`,
    },
    { q: "BOS·CHoCH란 무엇인가요?", a: `${EVENT_GENERIC}${evText}` },
    ...(meta.group === "coin" && meta.symbol
      ? [
          {
            q: `${name}(${meta.symbol}) 차트 분석은 어떤 가격으로 계산하나요?`,
            a: `업비트 원화마켓(KRW-${meta.symbol}) 일봉 종가 ${a.points.length}개를 썼습니다. ${date} 종가는 ${fmtLevel(a.price, meta)}이고, 분석 기간 중 가장 높은 종가는 ${fmtLevel(highs, meta)}, 가장 낮은 종가는 ${fmtLevel(lows, meta)}입니다. 해외 거래소 달러 가격과는 김치 프리미엄만큼 차이가 날 수 있습니다.`,
          },
        ]
      : []),
    {
      q: `${name} 차트 분석은 언제 갱신되나요?`,
      a: `매일 새 일봉 종가가 확정되면 지지·저항 구간과 구조를 다시 계산합니다. 지금 보이는 분석은 ${date} 일봉까지 반영했습니다. 고가·저가가 아닌 일봉 종가만 쓰는 근사 분석이어서 장중 움직임은 반영하지 않습니다.`,
    },
  ];
}

export const HUB_FAQ: FaqItem[] = [
  {
    q: "지지선과 저항선은 어떻게 정하나요?",
    a: "최근 약 1년(최대 250개 일봉)의 종가에서 앞뒤 며칠보다 높거나 낮았던 지점(스윙 고점·저점)을 찾고, 비슷한 높이에 여러 번 모인 스윙을 하나의 구간으로 묶습니다. 현재가보다 아래에 있으면 지지 구간, 위에 있으면 저항 구간이며, 여러 번 닿았고 최근에도 닿은 구간일수록 강도(1~3)가 높습니다.",
  },
  {
    q: "상승 우위·하락 우위는 어떻게 계산하나요?",
    a: "시장 구조(고점·저점의 방향과 최근 BOS·CHoCH) 35%, 최근 20일 흐름 20%, 거래 범위 안의 위치(프리미엄/디스카운트) 15%, 위아래 지지·저항까지의 거리 15%, 아직 건드리지 않은 유동성 15%를 합쳐 -100~+100 점수로 만듭니다. +40 이상은 상승 우위, +15 이상은 약한 상승 우위, -15~+15는 중립, -15 이하는 약한 하락 우위, -40 이하는 하락 우위로 표시합니다.",
  },
  {
    q: "ICT 이론이란 무엇인가요?",
    a: "ICT(Inner Circle Trader)는 시장 구조(BOS·CHoCH), 유동성(같은 높이의 고점·저점에 몰린 주문), 프리미엄/디스카운트(거래 범위의 위·아래 절반), OTE(되돌림 62~79% 구간) 같은 개념으로 차트를 읽는 방법론입니다. 이 페이지는 그 개념을 일봉 종가만으로 근사해 자동으로 그립니다.",
  },
  {
    q: "이 분석을 매매 판단에 그대로 써도 되나요?",
    a: `아니요. ${NOT_ADVICE} 규칙에 따라 자동으로 계산·작성되어 오류가 있을 수 있고, 고가·저가가 아닌 종가만 쓰기 때문에 장중 가격과 다를 수 있습니다.`,
  },
  {
    q: "얼마나 자주 갱신되나요?",
    a: "매일 새 일봉 종가가 확정되면 다시 계산합니다. 코인은 업비트·글로벌 일봉, 지수와 환율·금은 거래일 종가 기준이어서 휴장일에는 직전 거래일 분석이 유지됩니다. 각 자산 페이지의 '어제와 달라진 점'에서 직전 일봉 대비 변화를 확인할 수 있습니다.",
  },
];

/* ───────────────────────────── reading guide (evergreen) ───────────────────────────── */

export interface GuideItem {
  id: string;
  term: string;
  body: string[];
}

export const READING_GUIDE: GuideItem[] = [
  {
    id: "support-resistance",
    term: "지지선·저항선",
    body: [
      "지지선은 가격이 내려오다 멈추고 돌아섰던 가격대, 저항선은 올라가다 멈췄던 가격대입니다. 한 줄의 가격보다 폭이 있는 '구간'으로 보는 편이 현실에 가깝습니다.",
      "같은 구간에서 여러 번 돌아섰고 최근에도 닿았다면 강한 구간으로 봅니다. 지지 구간을 종가로 뚫고 내려가면 그 구간이 이후 저항으로 바뀌는 경우가 많고(역할 전환), 반대도 마찬가지입니다.",
    ],
  },
  {
    id: "structure",
    term: "시장 구조 · BOS · CHoCH",
    body: [
      "고점과 저점이 함께 높아지면(HH·HL) 상승 구조, 함께 낮아지면(LH·LL) 하락 구조, 방향이 섞이면 박스권으로 봅니다.",
      "BOS(구조 돌파)는 추세 방향으로 직전 스윙을 넘어선 것이고, CHoCH(성격 변화)는 추세와 반대 방향으로 처음 스윙을 넘어선 것입니다. CHoCH가 나왔다고 추세가 바로 바뀐다는 뜻은 아니며, 이후 고점·저점이 새 방향으로 이어지는지가 확인 과정입니다.",
    ],
  },
  {
    id: "liquidity",
    term: "유동성 (Buy-side · Sell-side)",
    body: [
      "거의 같은 높이의 고점이 두 번 이상 나오면 그 위에, 같은 높이의 저점이 반복되면 그 아래에 주문(손실 제한 주문 등)이 몰려 있을 가능성이 크다고 봅니다. 위쪽을 바이사이드, 아래쪽을 셀사이드 유동성이라 부릅니다.",
      "가격이 그 자리를 한 번 넘었다가 되돌아오는 것을 '스윕'이라고 합니다. 이 페이지는 이미 넘어선 자리를 스윕으로 표시하고, 아직 남은 자리만 우위 계산에 씁니다.",
    ],
  },
  {
    id: "premium-discount",
    term: "프리미엄 · 디스카운트 · 균형가",
    body: [
      "최근 스윙 고점과 저점 사이를 거래 범위로 보고, 그 50% 가격을 균형가라고 합니다. 균형가 위는 범위 안에서 상대적으로 비싼 프리미엄, 아래는 상대적으로 싼 디스카운트 구간입니다.",
      "같은 상승 구조라도 프리미엄 상단에 있으면 위로 남은 거리가 짧고, 디스카운트에 있으면 범위 안에서 위쪽 여지가 더 큽니다. 위치는 방향이 아니라 '범위 안의 자리'를 말해 줍니다.",
    ],
  },
  {
    id: "ote",
    term: "OTE (Optimal Trade Entry) 되돌림 구간",
    body: [
      "가장 최근의 한 번의 움직임(스윙 저점→고점 또는 고점→저점)을 62~79% 되돌린 가격대입니다. ICT 이론에서는 추세가 이어질 때 되돌림이 자주 멈추는 자리로 관찰합니다.",
      "되돌림이 이 구간을 넘어 움직임의 출발점까지 내려가면(또는 올라가면) 그 움직임의 구조가 약해진 것으로 봅니다.",
    ],
  },
];

/* ───────────────────────────── RSS ───────────────────────────── */

export function analysisDigest(list: ChartAnalysis[]): { asOf: number; title: string; lines: string[] } | null {
  const ok = list.filter((a) => !a.insufficient && a.asOf > 0);
  if (!ok.length) return null;
  const asOf = Math.max(...ok.map((a) => a.asOf));
  return {
    asOf,
    title: `${monthDay(asOf)} 차트 분석: ${ok.length}개 자산 지지선·저항선과 구조 진단`,
    lines: ok.map((a) => `${a.meta.name}: ${a.bias.label} (${scoreText(a.bias.score)}), ${monthDay(a.asOf)} 일봉 기준`),
  };
}
