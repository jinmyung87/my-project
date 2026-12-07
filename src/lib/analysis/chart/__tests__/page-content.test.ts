import { describe, expect, it } from "vitest";
import type { Point } from "@/lib/types";
import type { ChartAnalysis, ChartAssetMeta, PriceZone } from "../contracts";
import { analyzeChart } from "../engine";
import { diffAnalyses, diffZones } from "../diff";
import {
  analysisDescription,
  analysisDigest,
  analysisFaq,
  analysisH1,
  analysisKeywords,
  analysisTitle,
  HUB_FAQ,
  groupByBias,
  nearestZone,
  READING_GUIDE,
  sameBiasAssets,
  subj,
} from "../page-content";

const DAY = 86400;
const T0 = Date.UTC(2026, 0, 5) / 1000;
const TAU = 2 * Math.PI;
const series = (n: number, f: (i: number) => number): Point[] => Array.from({ length: n }, (_, i) => [T0 + i * DAY, f(i)] as Point);
const wave = (i: number) => 1 + 0.03 * Math.sin((TAU * i) / 20);

const BTC: ChartAssetMeta = { id: "bitcoin", name: "비트코인", pairLabel: "BTC/USD", currency: "USD", digits: 0, marketHref: "/bitcoin" };
const KOSPI: ChartAssetMeta = { id: "kospi", name: "코스피", pairLabel: "코스피 지수", currency: "", digits: 2, marketHref: "/stocks" };
const ETH: ChartAssetMeta = { id: "ethereum", name: "이더리움", pairLabel: "ETH/KRW", currency: "KRW", digits: 0, marketHref: "/crypto/ethereum" };

const UP = series(250, (i) => 100 * Math.exp(0.004 * i) * wave(i));
const DOWN = series(250, (i) => 100 * Math.exp(-0.004 * i) * wave(i));
const RANGE = series(250, (i) => 100 * (1 + 0.05 * Math.sin((TAU * i) / 25) + 0.004 * Math.sin(i * 1.7)));

const BANNED = ["매수", "매도", "사세요", "진입", "손절", "익절", "목표가", "수익 보장", "확실", "반드시", "추천 종목", "적중", "정확도"];

function clean(s: string) {
  for (const w of BANNED) expect(s, `banned "${w}" in: ${s}`).not.toContain(w);
  expect(s).not.toMatch(/NaN|undefined|Infinity|null|\[object/);
  expect(s).not.toMatch(/은\(는\)|이\(가\)|을\(를\)/);
}

const zone = (kind: PriceZone["kind"], low: number, high: number, strength: 1 | 2 | 3 = 1): PriceZone => ({
  kind,
  low,
  high,
  mid: (low + high) / 2,
  touches: strength,
  strength,
  lastT: T0,
  distancePct: 0,
});

describe("subj", () => {
  it("picks 이/가", () => {
    expect(subj("비트코인")).toBe("비트코인이");
    expect(subj("코스피")).toBe("코스피가");
    expect(subj("S&P 500")).toBe("S&P 500이");
  });
});

describe("page text", () => {
  for (const [label, pts, meta] of [
    ["up", UP, BTC],
    ["down", DOWN, KOSPI],
    ["range", RANGE, ETH],
  ] as const) {
    it(`is clean and uses live numbers (${label})`, () => {
      const a = analyzeChart(pts, meta);
      expect(a.insufficient).toBeFalsy();
      const faq = analysisFaq(a);
      expect(faq.length).toBeGreaterThanOrEqual(4);
      expect(faq[0].q).toBe(`${meta.name} 지지선은 어디인가요?`);
      const desc = analysisDescription(a, meta);
      const strings = [analysisTitle(meta), analysisH1(meta, a.asOf), desc, ...faq.flatMap((f) => [f.q, f.a])];
      strings.forEach(clean);
      expect(analysisH1(meta, a.asOf)).toMatch(/^.+ 차트 분석 — 지지선·저항선 \(\d+월 \d+일\)$/);
      expect(desc).toContain(`${a.bias.score > 0 ? "+" : ""}${a.bias.score}점`);
      const s = nearestZone(a, "support");
      if (s) expect(s.kind).toBe("support");
      expect(faq[2].a).toContain("매매를 권유하지 않습니다");
    });
  }

  it("handles missing data", () => {
    clean(analysisDescription(null, BTC));
    expect(analysisH1(BTC, null)).toBe("비트코인 차트 분석 — 지지선·저항선");
  });

  it("keywords target the asset", () => {
    const k = analysisKeywords(BTC);
    expect(k).toContain("비트코인 지지선");
    expect(k).toContain("비트코인 저항선");
    expect(k).toContain("비트코인 차트 분석");
  });

  it("evergreen texts are clean", () => {
    [...HUB_FAQ.flatMap((f) => [f.q, f.a]), ...READING_GUIDE.flatMap((g) => [g.term, ...g.body])].forEach(clean);
  });

  it("digest lists every sufficient asset", () => {
    const list = [analyzeChart(UP, BTC), analyzeChart(DOWN, KOSPI), analyzeChart(series(10, () => 5), ETH)];
    const d = analysisDigest(list);
    expect(d?.lines).toHaveLength(2);
    d?.lines.forEach(clean);
    expect(analysisDigest([])).toBeNull();
  });
});

describe("diffZones", () => {
  it("detects new, gone, flipped and strength changes", () => {
    const prev = [zone("support", 90, 92, 1), zone("support", 80, 81, 2), zone("resistance", 110, 112, 2)];
    const cur = [zone("resistance", 90.5, 92.5, 1), zone("support", 80, 81, 3), zone("support", 70, 71, 1)];
    const ch = diffZones(prev, cur);
    expect(ch.map((c) => c.type)).toEqual(["flipped", "new", "gone", "stronger"]);
    expect(ch[0]).toMatchObject({ kind: "resistance", fromKind: "support" });
    expect(ch[3]).toMatchObject({ fromStrength: 2, toStrength: 3 });
  });

  it("is empty when nothing changed", () => {
    const z = [zone("support", 90, 92), zone("resistance", 100, 101)];
    expect(diffZones(z, z)).toEqual([]);
  });
});

describe("diffAnalyses", () => {
  it("compares with the analysis one bar earlier", () => {
    const cur = analyzeChart(UP, BTC);
    const prev = analyzeChart(UP.slice(0, -1), BTC);
    const d = diffAnalyses(prev, cur);
    expect(d).not.toBeNull();
    expect(d!.prevAsOf).toBeLessThan(d!.curAsOf);
    expect(d!.lines[0]).toMatch(/^우위 (변화|유지): /);
    expect(d!.bias.delta).toBe(cur.bias.score - prev.bias.score);
    d!.lines.forEach(clean);
  });

  it("reports a bias label change", () => {
    const cur = analyzeChart(UP, BTC);
    const prev: ChartAnalysis = { ...cur, asOf: cur.asOf - DAY, bias: { ...cur.bias, score: 0, label: "중립", side: "neutral" } };
    const d = diffAnalyses(prev, cur)!;
    expect(d.bias.changed).toBe(cur.bias.label !== "중립");
    if (d.bias.changed) expect(d.lines[0]).toBe(`우위 변화: 중립 → ${cur.bias.label} (점수 0 → ${cur.bias.score > 0 ? "+" : ""}${cur.bias.score})`);
  });

  it("returns null for invalid pairs", () => {
    const a = analyzeChart(UP, BTC);
    expect(diffAnalyses(null, a)).toBeNull();
    expect(diffAnalyses(a, a)).toBeNull();
    expect(diffAnalyses(analyzeChart(UP.slice(0, -1), KOSPI), a)).toBeNull();
    expect(diffAnalyses(analyzeChart(series(10, () => 5), BTC), a)).toBeNull();
  });

  it("lists events confirmed after the previous bar", () => {
    const cur = analyzeChart(UP, BTC);
    const lastEv = cur.events[cur.events.length - 1];
    if (!lastEv) return;
    const prev: ChartAnalysis = { ...cur, asOf: lastEv.t - 1, events: cur.events.slice(0, -1) };
    const d = diffAnalyses(prev, cur)!;
    expect(d.newEvents.length).toBeGreaterThanOrEqual(1);
    expect(d.lines.some((l) => l.startsWith("새 구조 신호"))).toBe(true);
  });
});

describe("coin-group page content", () => {
  const SOL: ChartAssetMeta = { id: "solana", name: "솔라나", pairLabel: "SOL/KRW (업비트)", currency: "KRW", digits: 0, marketHref: "/crypto/solana", group: "coin", symbol: "SOL" };
  const ADA: ChartAssetMeta = { id: "cardano", name: "에이다", pairLabel: "ADA/KRW (업비트)", currency: "KRW", digits: 1, marketHref: "/crypto/cardano", group: "coin", symbol: "ADA" };

  it("title / H1 / keywords carry Korean name + symbol", () => {
    expect(analysisTitle(SOL)).toContain("솔라나 지지선·저항선 오늘 — SOL 차트 분석");
    const a = analyzeChart(series(200, (i) => 200_000 * Math.exp(0.003 * i) * wave(i)), SOL);
    const h1 = analysisH1(SOL, a.asOf);
    expect(h1.startsWith("솔라나 지지선·저항선 오늘 — SOL 차트 분석 (")).toBe(true);
    clean(h1);
    const kw = analysisKeywords(SOL);
    for (const k of ["솔라나 지지선", "솔라나 저항선", "SOL 차트 분석", "SOL support resistance", "SOL chart analysis"]) expect(kw).toContain(k);
    // core asset titles unchanged
    expect(analysisTitle(BTC)).toBe("비트코인 지지선·저항선 오늘 — 차트 분석·ICT 구조·상승/하락 우위 진단");
  });

  it("coin FAQ has live numbers and clean particles", () => {
    const a = analyzeChart(series(200, (i) => 600 * Math.exp(-0.002 * i) * wave(i)), ADA);
    const faq = analysisFaq(a);
    const item = faq.find((f) => f.q.includes("ADA"));
    expect(item?.a).toContain("KRW-ADA");
    expect(item?.a).toContain("200개");
    for (const f of faq) {
      clean(f.q);
      clean(f.a);
    }
    expect(faq.some((f) => f.q.includes("에이다는 상승 우위"))).toBe(true);
  });

  it("same-bias strip and bias groups", () => {
    const up1 = analyzeChart(UP, BTC);
    const up2 = analyzeChart(UP, SOL);
    const down = analyzeChart(DOWN, ADA);
    expect(sameBiasAssets(up1, [up1, up2, down]).map((x) => x.meta.id)).toEqual(up1.bias.side === up2.bias.side ? ["solana"] : []);
    const g = groupByBias([up1, up2, down]);
    expect(g.up.length + g.neutral.length + g.down.length).toBe(3);
    expect(g.down.every((x) => x.bias.side === "down")).toBe(true);
  });
});
