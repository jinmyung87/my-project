import { describe, expect, it } from "vitest";
import type { Coin } from "../../../types";
import { ALTSEASON_HIGH, altSeasonPhase, computeAltSeason, isPeggedOrDerivative, shareOfFirst } from "../altseason";
import { HEAT_DOWN, HEAT_NEUTRAL, HEAT_UP, contrastRatio, heatColor, heatIntensity } from "../color";
import { breadth, coinTiles, labelLevel, placeTiles, weightedChange, type HeatTile } from "../tiles";
import { squarify, toPercent } from "../treemap";

const EPS = 1e-6;

function overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

describe("squarify", () => {
  const cases: Array<[number[], number, number]> = [
    [[6, 6, 4, 3, 2, 2, 1], 6, 4],
    [[100, 1, 1, 1, 1], 960, 520],
    [[55, 12, 5, 4, 3, 2, 2, 1, 1, 1, 0.5, 0.5, 0.3, 0.2, 0.1], 360, 480],
    [Array.from({ length: 50 }, (_, i) => 1000 / (i + 1) ** 1.3), 960, 520],
    [[1], 10, 10],
  ];
  it.each(cases)("areas are proportional, inside the box, non-overlapping and tile it (%#)", (values, W, H) => {
    const rects = squarify(values, W, H);
    expect(rects).toHaveLength(values.length);
    const total = values.reduce((s, v) => s + v, 0);
    let area = 0;
    rects.forEach((r, i) => {
      expect(r.x).toBeGreaterThanOrEqual(-EPS);
      expect(r.y).toBeGreaterThanOrEqual(-EPS);
      expect(r.x + r.w).toBeLessThanOrEqual(W + EPS);
      expect(r.y + r.h).toBeLessThanOrEqual(H + EPS);
      const expected = (values[i] / total) * W * H;
      expect(Math.abs(r.w * r.h - expected) / expected).toBeLessThan(1e-6);
      area += r.w * r.h;
    });
    expect(Math.abs(area - W * H) / (W * H)).toBeLessThan(1e-6);
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j])).toBeLessThan(1e-6);
  });

  it("keeps input order and gives zero rects to non-positive values", () => {
    const r = squarify([0, 5, -1, NaN, 5], 10, 10);
    expect(r[0].w * r[0].h).toBe(0);
    expect(r[2].w * r[2].h).toBe(0);
    expect(r[3].w * r[3].h).toBe(0);
    expect(r[1].w * r[1].h).toBeCloseTo(50, 6);
    expect(r[4].w * r[4].h).toBeCloseTo(50, 6);
  });

  it("produces reasonably square tiles for equal values", () => {
    const r = squarify(Array(16).fill(1), 400, 400);
    for (const t of r) expect(Math.max(t.w / t.h, t.h / t.w)).toBeLessThan(2.01);
  });

  it("handles empty / degenerate input", () => {
    expect(squarify([], 10, 10)).toEqual([]);
    expect(squarify([1, 2], 0, 10).every((r) => r.w === 0 && r.h === 0)).toBe(true);
  });

  it("toPercent maps to 0–100", () => {
    expect(toPercent({ x: 480, y: 0, w: 480, h: 260 }, 960, 520)).toEqual({ x: 50, y: 0, w: 50, h: 50 });
  });
});

describe("heatColor", () => {
  it("is neutral at 0, red for up, blue for down, intensity grows with magnitude and clamps", () => {
    expect(heatColor(0, 5).tone).toBe("flat");
    expect(heatColor(0, 5).bg).toBe(`#${HEAT_NEUTRAL.map((v) => v.toString(16).padStart(2, "0")).join("")}`);
    expect(heatColor(10, 5).bg).toBe(`#${HEAT_UP.map((v) => v.toString(16).padStart(2, "0")).join("")}`);
    expect(heatColor(-10, 5).bg).toBe(`#${HEAT_DOWN.map((v) => v.toString(16).padStart(2, "0")).join("")}`);
    expect(heatColor(2, 5).tone).toBe("up");
    expect(heatColor(-2, 5).tone).toBe("down");
    expect(heatIntensity(1, 5)).toBeLessThan(heatIntensity(3, 5));
    expect(heatIntensity(50, 5)).toBe(1);
    // red channel dominates for up, blue for down
    const up = heatColor(4, 5).bg;
    const down = heatColor(-4, 5).bg;
    expect(parseInt(up.slice(1, 3), 16)).toBeGreaterThan(parseInt(up.slice(5, 7), 16));
    expect(parseInt(down.slice(5, 7), 16)).toBeGreaterThan(parseInt(down.slice(1, 3), 16));
  });

  it("text contrast is at least 4.5:1 across the whole scale", () => {
    for (let p = -12; p <= 12; p += 0.25) {
      const c = heatColor(p, 8);
      expect(contrastRatio(c.bg, c.fg)).toBeGreaterThanOrEqual(4.5);
    }
    const none = heatColor(undefined, 8);
    expect(none.tone).toBe("none");
    expect(contrastRatio(none.bg, none.fg)).toBeGreaterThanOrEqual(4.5);
  });
});

function coin(p: Partial<Coin> & { id: string; symbol: string; rank: number }): Coin {
  return {
    name: p.symbol,
    nameKo: p.symbol,
    priceUsd: 1,
    priceKrw: 1400,
    marketCapUsd: 1e9 / p.rank,
    volumeUsd: 1,
    change24h: 1,
    change7d: 3,
    change30d: 5,
    ...p,
  } as Coin;
}

describe("alt season", () => {
  const btc = coin({ id: "bitcoin", symbol: "BTC", rank: 1, change30d: -10, marketCapUsd: 1e12 });
  const alts = Array.from({ length: 40 }, (_, i) => coin({ id: `alt${i}`, symbol: `ALT${i}`, rank: i + 2, change30d: i < 30 ? -5 : -20 }));
  const stables = [
    coin({ id: "tether", symbol: "USDT", rank: 3, isStable: true, change24h: 0, change7d: 0, change30d: 0 }),
    coin({ id: "figure-heloc", symbol: "FIGR_HELOC", name: "Figure Heloc", rank: 8, change7d: -3.8, change30d: -0.03 }),
    coin({ id: "tether-gold", symbol: "XAUT", rank: 9, change30d: 4 }),
    coin({ id: "quiet", symbol: "QQQ", name: "Some Peg", rank: 10, change24h: 0.01, change7d: 0.1, change30d: 0.2 }),
  ];

  it("counts alts beating BTC over 30 days, excluding stables / pegs / derivatives", () => {
    const r = computeAltSeason([btc, ...alts, ...stables]);
    expect(r).not.toBeNull();
    expect(r!.total).toBe(40);
    expect(r!.outperformers).toHaveLength(30);
    expect(r!.index).toBe(75);
    expect(r!.phase).toBe("alt");
    expect(r!.excluded.map((e) => e.symbol).sort()).toEqual(["FIGR_HELOC", "QQQ", "USDT", "XAUT"]);
    expect(r!.outperformers.every((x) => x.diff > 0)).toBe(true);
    expect(r!.underperformers.every((x) => x.diff <= 0)).toBe(true);
  });

  it("limits to the top N alts by rank", () => {
    const many = Array.from({ length: 80 }, (_, i) => coin({ id: `a${i}`, symbol: `A${i}`, rank: i + 2, change30d: i < 50 ? -20 : 50 }));
    const r = computeAltSeason([btc, ...many]);
    expect(r!.total).toBe(50);
    expect(r!.index).toBe(0);
    expect(r!.phase).toBe("btc");
  });

  it("returns null without BTC 30d or with too few alts", () => {
    expect(computeAltSeason([coin({ id: "bitcoin", symbol: "BTC", rank: 1, change30d: undefined }), ...alts])).toBeNull();
    expect(computeAltSeason([btc, ...alts.slice(0, 5)])).toBeNull();
  });

  it("phase thresholds and helpers", () => {
    expect(altSeasonPhase(ALTSEASON_HIGH)).toBe("alt");
    expect(altSeasonPhase(50)).toBe("neutral");
    expect(altSeasonPhase(25)).toBe("btc");
    expect(isPeggedOrDerivative(coin({ id: "x", symbol: "WBTC", rank: 5 }))).toBe(true);
    expect(isPeggedOrDerivative(coin({ id: "ondo", symbol: "ONDO", name: "Ondo", rank: 5, change30d: -30 }))).toBe(false);
    expect(shareOfFirst([60, 30, 10])).toBeCloseTo(60, 6);
  });
});

describe("tiles", () => {
  it("coinTiles excludes stables, sorts by rank, links bitcoin to /bitcoin", () => {
    const t = coinTiles([coin({ id: "tether", symbol: "USDT", rank: 3, isStable: true }), coin({ id: "ethereum", symbol: "ETH", rank: 2 }), coin({ id: "bitcoin", symbol: "BTC", rank: 1 })], 1400, 50);
    expect(t.map((x) => x.href)).toEqual(["/bitcoin", "/crypto/ethereum"]);
    expect(t[0].priceText).not.toMatch(/NaN|undefined/);
  });

  it("placeTiles assigns percent rects and label levels", () => {
    const tiles: HeatTile[] = [80, 10, 5, 3, 1, 0.5, 0.1].map((w, i) => ({ key: `k${i}`, name: `종목${i}`, short: `S${i}`, href: "/stocks", weight: w, changes: { "1d": i - 3 }, priceText: "1원", capText: "1조원" }));
    const placed = placeTiles(tiles, ["1d"]);
    expect(placed).toHaveLength(7);
    for (const p of placed) {
      expect(p.d.x + p.d.w).toBeLessThanOrEqual(100.001);
      expect(p.m.y + p.m.h).toBeLessThanOrEqual(100.001);
    }
    expect(placed[0].dLabel).toBe("full");
    expect(placed[6].mLabel).toBe("none");
    expect(placed[0].title).toContain("전일 대비");
  });

  it("labelLevel hides labels on tiny tiles", () => {
    expect(labelLevel(200, 100, "비트코인")).toBe("full");
    expect(labelLevel(20, 10, "비트코인")).toBe("none");
  });

  it("breadth and weightedChange", () => {
    const tiles: HeatTile[] = [
      { key: "a", name: "a", short: "a", href: "/", weight: 3, changes: { "24h": 2 }, priceText: "", capText: "" },
      { key: "b", name: "b", short: "b", href: "/", weight: 1, changes: { "24h": -2 }, priceText: "", capText: "" },
      { key: "c", name: "c", short: "c", href: "/", weight: 1, changes: { "24h": 0 }, priceText: "", capText: "" },
      { key: "d", name: "d", short: "d", href: "/", weight: 1, changes: {}, priceText: "", capText: "" },
    ];
    expect(breadth(tiles, "24h")).toEqual({ up: 1, down: 1, flat: 1, total: 3 });
    expect(weightedChange(tiles, "24h")).toBeCloseTo((3 * 2 - 2) / 5, 9);
    expect(weightedChange(tiles, "7d")).toBeNull();
  });
});
