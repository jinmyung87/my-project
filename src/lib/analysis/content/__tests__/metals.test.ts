import { describe, expect, it } from "vitest";
import { DON_GRAMS, SILVER_RETAIL, TROY_OZ_GRAMS } from "../../../data/universe";
import type { Quote } from "../../../types";
import {
  METALS_LINKS,
  SILVER_WEIGHTS,
  annualVol,
  assembleMetals,
  buildMetalView,
  buildMetalsHubContent,
  buildPgmContent,
  buildSilverContent,
  buildSilverWeightContent,
  buildSilverWeightView,
  goldVsSilverLine,
  gramsText,
  krwPerGramOf,
  metalReturns,
  metalsSitemapEntries,
  pgmMetaLead,
  retailRange,
  silverMetaLead,
  silverWeightBySlug,
  silverWeightDescription,
  silverWeightH1,
  silverWeightLinks,
  silverWeightTitle,
  wonRound,
  type MetalKey,
  type MetalsData,
} from "../metals";
import { STATUS, quote, series, type Scenario } from "./gold-fx.fixtures";

const SCENARIOS: Scenario[] = ["up", "down", "flat"];
const BAD = /NaN|Infinity|undefined|은\(는\)|이\(가\)|을\(를\)|과\(와\)|null|실시간/;
const CHG: Record<Scenario, number> = { up: 1.2, down: -1.2, flat: 0 };
const START: Record<Scenario, number> = { up: 0.8, down: 1.25, flat: 1 };
const PRICES: Record<MetalKey, number> = { gold: 2650, silver: 31.5, platinum: 980, palladium: 1020 };

function q(key: MetalKey, s: Scenario, withHistory = true): Quote {
  const p = PRICES[key];
  return quote(key, key, p, CHG[s], "USD", withHistory ? series(370, p * START[s], p, s === "flat" ? 0 : key === "gold" ? 0.004 : 0.012) : undefined);
}

function make(s: Scenario, opts: { missing?: MetalKey[]; withHistory?: boolean } = {}): MetalsData {
  const wh = opts.withHistory ?? true;
  const usdkrw = quote("usdkrw", "원/달러 환율", 1400, CHG[s] / 3, "KRW", wh ? series(370, 1400, 1400, 0) : undefined);
  const quotes: Partial<Record<MetalKey, Quote>> = {};
  for (const k of ["gold", "silver", "platinum", "palladium"] as MetalKey[]) if (!opts.missing?.includes(k)) quotes[k] = q(k, s, wh);
  const d = assembleMetals({ usdkrw, quotes, status: STATUS });
  if (!d) throw new Error("assemble failed");
  return d;
}

function allText(c: { summary: readonly string[]; faq: { q: string; a: string }[]; insights?: { title: string; body: string }[]; impacts?: { title: string; body: string; metric?: string; audience: string }[]; notes?: { title: string; body: string }[] }): string {
  return [
    ...c.summary,
    ...c.faq.flatMap((f) => [f.q, f.a]),
    ...(c.insights ?? []).flatMap((i) => [i.title, i.body]),
    ...(c.notes ?? []).flatMap((i) => [i.title, i.body]),
    ...(c.impacts ?? []).flatMap((i) => [i.audience, i.title, i.body, i.metric ?? ""]),
  ].join("\n");
}

describe("conversions", () => {
  it("converts USD/oz to KRW per gram, 돈, kg", () => {
    expect(krwPerGramOf(TROY_OZ_GRAMS, 1000)).toBeCloseTo(1000, 6);
    const d = make("flat");
    const s = d.metals.silver!;
    expect(s.krwPerGram).toBeCloseTo((31.5 * 1400) / TROY_OZ_GRAMS, 6);
    expect(s.krwPerDon).toBeCloseTo(s.krwPerGram * DON_GRAMS, 6);
    expect(s.krwPerKg).toBeCloseTo(s.krwPerGram * 1000, 6);
    expect(s.krwPerOz).toBeCloseTo(31.5 * 1400, 6);
    expect(d.goldSilverRatio).toBeCloseTo(2650 / 31.5, 6);
    expect(d.ratioHistory.length).toBeGreaterThan(200);
    expect(s.gramHistory.at(-1)![1]).toBeCloseTo(s.krwPerGram, 6);
  });

  it("combines metal and FX daily change multiplicatively", () => {
    const d = make("up");
    const s = d.metals.silver!;
    expect(s.krwChangePct).toBeCloseTo(((1 + 1.2 / 100) * (1 + 0.4 / 100) - 1) * 100, 6);
  });

  it("returns null without an exchange rate and lists missing metals", () => {
    expect(assembleMetals({ usdkrw: undefined, quotes: {}, status: STATUS })).toBeNull();
    const d = make("up", { missing: ["platinum", "palladium"] });
    expect(d.missing).toEqual(["platinum", "palladium"]);
    expect(d.metals.platinum).toBeUndefined();
  });

  it("formats grams and rounds estimate ranges", () => {
    expect(gramsText(3.75)).toBe("3.75g");
    expect(gramsText(1000)).toBe("1kg");
    expect(gramsText(37.5)).toBe("37.5g");
    expect(wonRound(1_234_567)).toBe("1,235,000원");
    expect(wonRound(12_345_678)).toBe("12,350,000원");
    expect(wonRound(5_678)).toBe("5,680원");
  });

  it("computes annualized volatility only with enough history", () => {
    expect(annualVol(series(30, 1, 1.1))).toBeUndefined();
    expect(annualVol(series(300, 1, 1.1, 0.01))).toBeGreaterThan(0);
  });
});

describe("retail ranges", () => {
  it("applies the silver multipliers (VAT + premium, buy-back)", () => {
    const r = retailRange(1_000_000, SILVER_RETAIL);
    expect(r.buyLow).toBeCloseTo(1_000_000 * SILVER_RETAIL.buyLow);
    expect(r.sellHigh).toBeCloseTo(1_000_000 * SILVER_RETAIL.sellHigh);
    expect(r.buyLow).toBeGreaterThanOrEqual(1_100_000); // at least VAT 10%
    expect(r.sellHigh).toBeLessThan(1_000_000);
    expect(r.sellLow).toBeLessThan(r.sellHigh);
    expect(r.buyLow).toBeLessThan(r.buyHigh);
  });
});

describe("silver weight slugs", () => {
  it("parses known slugs and rejects unknown ones", () => {
    expect(silverWeightBySlug("kg-1")?.grams).toBe(1000);
    expect(silverWeightBySlug("DON-1")?.grams).toBe(DON_GRAMS);
    expect(silverWeightBySlug("don-10")?.grams).toBeCloseTo(37.5);
    expect(silverWeightBySlug("gram-100")?.grams).toBe(100);
    expect(silverWeightBySlug("kg-2")).toBeUndefined();
    expect(silverWeightBySlug("")).toBeUndefined();
    expect(new Set(SILVER_WEIGHTS.map((w) => w.slug)).size).toBe(SILVER_WEIGHTS.length);
  });

  it("links and sitemap entries cover every page", () => {
    const paths = metalsSitemapEntries().map((e) => e.path);
    for (const p of ["/precious-metals", "/silver", "/platinum", "/palladium", ...SILVER_WEIGHTS.map((w) => `/silver/${w.slug}`)]) expect(paths).toContain(p);
    expect(new Set(paths).size).toBe(paths.length);
    for (const e of metalsSitemapEntries()) expect(e.priority).toBeGreaterThan(0);
    expect(METALS_LINKS.map((l) => l.href)).toContain("/silver");
    expect(silverWeightLinks()).toHaveLength(SILVER_WEIGHTS.length);
  });
});

describe.each(SCENARIOS)("content builders (%s)", (s) => {
  it("silver hub content is complete and clean", () => {
    const d = make(s);
    const c = buildSilverContent(d)!;
    expect(c.summary).toHaveLength(3);
    expect(c.faq.length).toBeGreaterThanOrEqual(5);
    const t = allText(c);
    expect(t).not.toMatch(BAD);
    expect(t).toContain("추정");
    if (s === "flat") expect(c.summary[0]).toContain("거의 변동이 없습니다");
    if (s === "up") expect(c.summary[0]).toContain("올랐습니다");
    if (s === "down") expect(c.summary[0]).toContain("내렸습니다");
    expect(silverMetaLead(d)).not.toMatch(BAD);
  });

  it("silver weight pages are unique and clean", () => {
    const d = make(s);
    const firstNotes = new Set<string>();
    for (const w of SILVER_WEIGHTS) {
      const v = buildSilverWeightView(d, w)!;
      expect(v.intl).toBeCloseTo(d.metals.silver!.krwPerGram * w.grams, 6);
      expect(v.goldHref).toMatch(/^\/gold\//);
      const c = buildSilverWeightContent(d, v)!;
      const t = allText(c);
      expect(t).not.toMatch(BAD);
      firstNotes.add(c.notes[0].body);
      for (const str of [silverWeightH1(w, v), silverWeightTitle(w, v), silverWeightDescription(w, v), silverWeightH1(w, null)]) expect(str).not.toMatch(BAD);
      expect(v.compare.map((r) => r.label)).toEqual(["전일", "1개월 전", "1년 전"]);
    }
    expect(firstNotes.size).toBe(SILVER_WEIGHTS.length);
  });

  it.each(["platinum", "palladium"] as const)("%s content is clean", (key) => {
    const d = make(s);
    const c = buildPgmContent(d, key)!;
    expect(c.summary).toHaveLength(3);
    expect(allText(c)).not.toMatch(BAD);
    expect(pgmMetaLead(d, key)).not.toMatch(BAD);
  });

  it("hub content compares gold vs silver returns", () => {
    const d = make(s);
    const rows = metalReturns(d);
    expect(rows.map((r) => r.key)).toEqual(["gold", "silver", "platinum", "palladium"]);
    const line = goldVsSilverLine(rows)!;
    expect(line).toContain("금");
    const c = buildMetalsHubContent(d);
    expect(allText(c)).not.toMatch(BAD);
    if (s === "flat") expect(line).toContain("거의 같았습니다");
  });
});

describe("missing data", () => {
  it("platinum/palladium builders return null when missing; hub still builds", () => {
    const d = make("up", { missing: ["platinum", "palladium"] });
    expect(buildMetalView(d, "platinum")).toBeNull();
    expect(buildPgmContent(d, "palladium")).toBeNull();
    expect(pgmMetaLead(d, "platinum")).toBeNull();
    const c = buildMetalsHubContent(d);
    expect(allText(c)).not.toMatch(BAD);
    expect(c.summary[0]).not.toContain("백금");
  });

  it("silver missing → silver builders return null", () => {
    const d = make("down", { missing: ["silver"] });
    expect(buildSilverContent(d)).toBeNull();
    expect(buildSilverWeightView(d, SILVER_WEIGHTS[0])).toBeNull();
    expect(d.goldSilverRatio).toBeUndefined();
    expect(allText(buildMetalsHubContent(d))).not.toMatch(BAD);
  });

  it("gold missing → silver content still works without gold comparisons", () => {
    const d = make("up", { missing: ["gold"] });
    const c = buildSilverContent(d)!;
    expect(allText(c)).not.toMatch(BAD);
    expect(allText(buildPgmContent(d, "platinum")!)).not.toMatch(BAD);
    const v = buildSilverWeightView(d, SILVER_WEIGHTS[3])!;
    expect(v.goldValue).toBeUndefined();
    expect(allText(buildSilverWeightContent(d, v)!)).not.toMatch(BAD);
  });

  it("spot-only silver (no history) renders without period comparisons", () => {
    const usdkrw = quote("usdkrw", "원/달러 환율", 1400, 0.2, "KRW");
    const silver: Quote = { key: "silver", symbol: "XAG", name: "국제 은", price: 31.5, change: 0, changePct: 0, currency: "USD", time: STATUS.fetchedAt };
    const d = assembleMetals({ usdkrw, quotes: { silver }, status: STATUS })!;
    expect(d.metals.silver!.spotOnly).toBe(true);
    const c = buildSilverContent(d)!;
    const t = allText(c);
    expect(t).not.toMatch(BAD);
    expect(c.summary[0]).toContain("계산하지 못했습니다");
    const v = buildSilverWeightView(d, SILVER_WEIGHTS[0])!;
    expect(v.compare).toHaveLength(0);
    expect(allText(buildSilverWeightContent(d, v)!)).not.toMatch(BAD);
    expect(metalReturns(d)).toHaveLength(0);
    expect(allText(buildMetalsHubContent(d))).not.toMatch(BAD);
  });
});
