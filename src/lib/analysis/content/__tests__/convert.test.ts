import { describe, expect, it } from "vitest";
import { CURRENCIES } from "../../../data/universe";
import {
  FX_AMOUNTS,
  GOLD_WEIGHTS,
  KRW_AMOUNTS,
  amountPath,
  buildFxAmountContent,
  buildFxAmountView,
  buildGoldWeightContent,
  buildGoldWeightView,
  convertSitemapEntries,
  fxAmountDescription,
  fxAmountH1,
  fxAmountKeywords,
  fxAmountParams,
  fxAmountTitle,
  fxLabel,
  gj,
  goldWeightBySlug,
  goldWeightDescription,
  goldWeightH1,
  goldWeightTitle,
  koNum,
  krwLabel,
  parseAmountSlug,
  popularConvertLinks,
  type FxAmountTarget,
} from "../convert";
import { BANNED, makeFx, makeGold, type Scenario } from "./gold-fx.fixtures";

const SCENARIOS: Scenario[] = ["up", "down", "flat"];
const BAD = /NaN|Infinity|undefined|은\(는\)|이\(가\)|을\(를\)|실시간|null/;

function text(c: { summary: string[]; notes: { title: string; body: string }[]; faq: { q: string; a: string }[] }): string {
  return [...c.summary, ...c.notes.flatMap((n) => [n.title, n.body]), ...c.faq.flatMap((f) => [f.q, f.a])].join("\n");
}

const def = (code: string) => CURRENCIES.find((c) => c.code === code)!;

describe("amount lists & URL parsing", () => {
  it("lists are ascending, unique, positive integers and every currency has amounts", () => {
    for (const c of CURRENCIES) expect(FX_AMOUNTS[c.code]?.length ?? 0).toBeGreaterThan(0);
    for (const list of [...Object.values(FX_AMOUNTS), ...Object.values(KRW_AMOUNTS)]) {
      for (let i = 0; i < list.length; i++) {
        expect(Number.isInteger(list[i]) && list[i] > 0).toBe(true);
        if (i) expect(list[i]).toBeGreaterThan(list[i - 1]);
      }
    }
  });

  it("parses canonical slugs only", () => {
    expect(parseAmountSlug("usd", "100")).toMatchObject({ kind: "fx", amount: 100 });
    expect(parseAmountSlug("jpy", "1000")).toMatchObject({ kind: "fx", amount: 1000 });
    expect(parseAmountSlug("vnd", "1000000")).toMatchObject({ kind: "fx", amount: 1000000 });
    expect(parseAmountSlug("usd", "krw-500000")).toMatchObject({ kind: "krw", amount: 500000 });
    for (const [c, s] of [
      ["usd", "123"],
      ["usd", "0100"],
      ["usd", "100.0"],
      ["usd", "1,000"],
      ["USD", "100"],
      ["xxx", "100"],
      ["usd", "krw-123"],
      ["chf", "krw-100000"],
      ["usd", "-100"],
      ["usd", "krw-"],
    ]) {
      expect(parseAmountSlug(c, s)).toBeNull();
    }
  });

  it("static params round-trip through the parser and paths are unique", () => {
    const params = fxAmountParams();
    expect(params.length).toBeGreaterThan(150);
    const paths = new Set<string>();
    for (const p of params) {
      const t = parseAmountSlug(p.currency, p.amount);
      expect(t).not.toBeNull();
      paths.add(amountPath(t!.def, t!.kind, t!.amount));
    }
    expect(paths.size).toBe(params.length);
  });

  it("sitemap lists every fx + gold URL once", () => {
    const e = convertSitemapEntries();
    expect(e.length).toBe(fxAmountParams().length + GOLD_WEIGHTS.length);
    expect(new Set(e.map((x) => x.path)).size).toBe(e.length);
    expect(e.some((x) => x.path === "/exchange/usd/100")).toBe(true);
    expect(e.some((x) => x.path === "/gold/don-3" && x.kind === "gold")).toBe(true);
    for (const l of popularConvertLinks()) expect(e.some((x) => x.path === l.href)).toBe(true);
  });
});

describe("labels", () => {
  it("uses search-style numbers", () => {
    expect(koNum(1000)).toBe("1000");
    expect(koNum(10000)).toBe("1만");
    expect(koNum(1000000)).toBe("100만");
    expect(koNum(100000000)).toBe("1억");
    expect(fxLabel(def("USD"), 100)).toBe("100달러");
    expect(fxLabel(def("JPY"), 1000)).toBe("1000엔");
    expect(fxLabel(def("VND"), 1000000)).toBe("100만동");
    expect(krwLabel(500000)).toBe("50만원");
    expect(fxAmountH1({ kind: "fx", def: def("USD"), amount: 100 })).toBe("100달러 한국돈 얼마? — 오늘 원화 환산");
    expect(fxAmountH1({ kind: "krw", def: def("JPY"), amount: 500000 })).toBe("50만원 엔화로 얼마? — 오늘 엔화 환산");
    expect(fxAmountKeywords({ kind: "fx", def: def("JPY"), amount: 10000 })).toContain("10000엔 한국돈");
  });

  it("gold particles read latin units", () => {
    expect(gj("금 1kg", "은/는")).toBe("금 1kg은");
    expect(gj("금 100g", "을/를")).toBe("금 100g을");
    expect(gj("금 반돈", "은/는")).toBe("금 반돈은");
    expect(gj("18K 금 1돈", "을/를")).toBe("18K 금 1돈을");
  });
});

describe("fx amount content", () => {
  const targets: FxAmountTarget[] = [
    { kind: "fx", def: def("USD"), amount: 1 },
    { kind: "fx", def: def("USD"), amount: 100 },
    { kind: "fx", def: def("USD"), amount: 10000 },
    { kind: "fx", def: def("JPY"), amount: 100 },
    { kind: "fx", def: def("JPY"), amount: 1000 },
    { kind: "fx", def: def("JPY"), amount: 1000000 },
    { kind: "fx", def: def("VND"), amount: 1000000 },
    { kind: "fx", def: def("THB"), amount: 1000 },
    { kind: "fx", def: def("EUR"), amount: 100 },
    { kind: "krw", def: def("USD"), amount: 500000 },
    { kind: "krw", def: def("USD"), amount: 100000000 },
    { kind: "krw", def: def("JPY"), amount: 10000 },
    { kind: "krw", def: def("VND"), amount: 1000000 },
    { kind: "krw", def: def("EUR"), amount: 10000000 },
  ];

  for (const s of SCENARIOS) {
    for (const withHistory of [true, false]) {
      it(`clean, compliant text — ${s}${withHistory ? "" : " (no history)"}`, () => {
        const fx = makeFx(s, { withHistory });
        for (const t of targets) {
          const rate = fx.rates.find((r) => r.code === t.def.code)!;
          const v = buildFxAmountView(fx, rate, t);
          const c = buildFxAmountContent(fx, v);
          const all = [text(c), fxAmountTitle(v, t), fxAmountDescription(v, t), fxAmountTitle(null, t), fxAmountDescription(null, t)].join("\n");
          expect(all).not.toMatch(BAD);
          expect(all).not.toMatch(BANNED[0]);
          expect(all).toContain("추정");
          expect(c.summary).toHaveLength(3);
          expect(c.faq.length).toBeGreaterThanOrEqual(4);
          if (withHistory && rate.history) expect(v.compare.length).toBeGreaterThan(0);
          else expect(v.compare.length).toBe(0);
        }
      });
    }
  }

  it("computes the numbers (fx and krw directions)", () => {
    const fx = makeFx("up");
    const usd = fx.rates.find((r) => r.code === "USD")!;
    const v = buildFxAmountView(fx, usd, { kind: "fx", def: def("USD"), amount: 100 });
    expect(v.base).toBeCloseTo(140000, 6);
    expect(v.cashBuy).toBeGreaterThan(v.pref50);
    expect(v.pref50).toBeGreaterThan(v.pref90);
    expect(v.pref90).toBeGreaterThan(v.base);
    expect(v.cashSell).toBeLessThan(v.base);
    expect(v.rows.filter((r) => r.current)).toHaveLength(1);
    expect(v.others.some((o) => o.path === "/exchange/eur/100")).toBe(true);

    const jpy = fx.rates.find((r) => r.code === "JPY")!;
    const j = buildFxAmountView(fx, jpy, { kind: "fx", def: def("JPY"), amount: 1000 });
    expect(j.base).toBeCloseTo(9300, 6);

    const k = buildFxAmountView(fx, usd, { kind: "krw", def: def("USD"), amount: 500000 });
    expect(k.base).toBeCloseTo(500000 / 1400, 6);
    expect(k.cashBuy).toBeLessThan(k.pref50);
    expect(k.pref90).toBeLessThan(k.base);
  });

  it("writes amount-specific notes", () => {
    const fx = makeFx("down");
    const pick = (code: string, kind: "fx" | "krw", amount: number) => {
      const rate = fx.rates.find((r) => r.code === code)!;
      return text(buildFxAmountContent(fx, buildFxAmountView(fx, rate, { kind, def: def(code), amount })));
    };
    expect(pick("JPY", "fx", 100)).toContain("100엔 단위로 고시");
    expect(pick("USD", "fx", 200)).toContain("직구");
    expect(pick("USD", "fx", 1)).toContain("동전");
    expect(pick("USD", "fx", 10000)).toContain("송금");
    expect(pick("VND", "fx", 1000000)).toContain("환전 경로");
    expect(pick("USD", "krw", 100000000)).toContain("1만 달러");
  });
});

describe("gold weight content", () => {
  it("resolves slugs", () => {
    expect(goldWeightBySlug("don-3")?.don).toBe(3);
    expect(goldWeightBySlug("18k-don-1")?.purity).toBe("18K");
    expect(goldWeightBySlug("don-4")).toBeUndefined();
    expect(new Set(GOLD_WEIGHTS.map((w) => w.slug)).size).toBe(GOLD_WEIGHTS.length);
  });

  for (const s of SCENARIOS) {
    for (const withHistory of [true, false]) {
      it(`clean, compliant text — ${s}${withHistory ? "" : " (no history)"}`, () => {
        const gold = makeGold(s, { withHistory });
        for (const w of GOLD_WEIGHTS) {
          const v = buildGoldWeightView(gold, w)!;
          expect(v).not.toBeNull();
          const c = buildGoldWeightContent(gold, v);
          const all = [text(c), goldWeightH1(w, v), goldWeightTitle(w, v), goldWeightDescription(w, v), goldWeightTitle(w, null), goldWeightDescription(w, null)].join("\n");
          expect(all).not.toMatch(BAD);
          expect(all).not.toMatch(BANNED[0]);
          expect(all).toContain("추정");
          expect(v.sellLow).toBeLessThan(v.intl);
          expect(v.buyLow).toBeGreaterThan(v.intl);
        }
      });
    }
  }

  it("scales by weight and purity", () => {
    const gold = makeGold("up");
    const one = buildGoldWeightView(gold, goldWeightBySlug("don-1")!)!;
    const three = buildGoldWeightView(gold, goldWeightBySlug("don-3")!)!;
    const k18 = buildGoldWeightView(gold, goldWeightBySlug("18k-don-1")!)!;
    const ten = buildGoldWeightView(gold, goldWeightBySlug("don-10")!)!;
    expect(one.intl).toBeCloseTo(gold.krwPerDon, 6);
    expect(three.intl).toBeCloseTo(gold.krwPerDon * 3, 6);
    expect(k18.intl).toBeCloseTo(gold.krwPerDon * 0.75, 6);
    expect(ten.grams).toBeCloseTo(37.5, 9);
    expect(goldWeightH1(goldWeightBySlug("don-3")!, three)).toMatch(/^금 3돈 가격 오늘 — 국제시세 환산 [\d,]+원$/);
  });
});
