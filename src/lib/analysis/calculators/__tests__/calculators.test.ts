import { describe, expect, it } from "vitest";
import {
  averageCost,
  compoundGrowth,
  dcaGrowth,
  dividendIncome,
  doublingYears,
  investmentForMonthlyDividend,
  leverageLiquidation,
  lossPctFromPrices,
  marginPnlPct,
  monthlyForTarget,
  moveToBreakEvenPct,
  qtyForTargetAvg,
  recoveryNeededPct,
  tradeProfit,
  tradingFees,
  usStockTrade,
  yearsToRecover,
} from "../math";
import { CALCULATORS, CALCULATOR_LINKS, calculatorBySlug, calculatorSitemapEntries } from "../index";
import { HUB_FAQ, buildCalculatorContent, recoveryTable } from "../content";

describe("averageCost / 물타기", () => {
  it("weights by quantity and skips invalid rows", () => {
    const r = averageCost([
      { price: 70_000, qty: 10 },
      { price: 56_000, qty: 10 },
      { price: 0, qty: 5 },
      { price: NaN, qty: 1 },
    ])!;
    expect(r.avgPrice).toBe(63_000);
    expect(r.totalQty).toBe(20);
    expect(r.lots).toHaveLength(2);
  });
  it("adds fees to the fee-inclusive average", () => {
    const r = averageCost([{ price: 10_000, qty: 10 }], 1)!;
    expect(r.avgPriceWithFee).toBeCloseTo(10_100);
  });
  it("returns null with no valid rows", () => {
    expect(averageCost([{ price: 0, qty: 0 }])).toBeNull();
    expect(averageCost([])).toBeNull();
  });
  it("solves the quantity for a target average", () => {
    const r = qtyForTargetAvg({ holdQty: 20, holdAvg: 50_000, buyPrice: 40_000, targetAvg: 45_000 });
    expect(r).toEqual({ kind: "ok", qty: 20, amount: 800_000, newQty: 40 });
    expect(qtyForTargetAvg({ holdQty: 20, holdAvg: 50_000, buyPrice: 46_000, targetAvg: 45_000 })).toEqual({ kind: "unreachable", reason: "price-above-target" });
    expect(qtyForTargetAvg({ holdQty: 20, holdAvg: 50_000, buyPrice: 52_000, targetAvg: 55_000 })).toEqual({ kind: "unreachable", reason: "price-below-target" });
    expect(qtyForTargetAvg({ holdQty: 20, holdAvg: 50_000, buyPrice: 40_000, targetAvg: 50_000 }).kind).toBe("already");
    expect(qtyForTargetAvg({ holdQty: 0, holdAvg: 50_000, buyPrice: 40_000, targetAvg: 45_000 }).kind).toBe("unreachable");
    // averaging up (불타기)
    const up = qtyForTargetAvg({ holdQty: 10, holdAvg: 100, buyPrice: 200, targetAvg: 150 });
    expect(up.kind === "ok" && up.qty).toBe(10);
  });
  it("break-even move", () => {
    expect(moveToBreakEvenPct(56_000, 70_000)).toBeCloseTo(25);
    expect(moveToBreakEvenPct(0, 1)).toBeNull();
  });
});

describe("growth", () => {
  it("yearly compounding of a lump sum matches the closed form", () => {
    const r = compoundGrowth({ principal: 10_000_000, monthly: 0, annualPct: 5, years: 10, compounding: "yearly" })!;
    expect(r.value).toBeCloseTo(10_000_000 * 1.05 ** 10, 0);
    expect(r.rows).toHaveLength(10);
    expect(r.simpleValue).toBeCloseTo(15_000_000, 0);
  });
  it("monthly deposits with 0% equal the sum", () => {
    const r = compoundGrowth({ principal: 0, monthly: 100_000, annualPct: 0, years: 2, compounding: "monthly" })!;
    expect(r.value).toBeCloseTo(2_400_000);
    expect(r.gain).toBeCloseTo(0);
  });
  it("monthly compounding beats yearly at the same nominal rate", () => {
    const m = compoundGrowth({ principal: 1_000_000, monthly: 0, annualPct: 5, years: 1, compounding: "monthly" })!;
    expect(m.value).toBeCloseTo(1_000_000 * (1 + 0.05 / 12) ** 12, 2);
  });
  it("returns null without money, clamps years", () => {
    expect(compoundGrowth({ principal: 0, monthly: 0, annualPct: 5, years: 10, compounding: "monthly" })).toBeNull();
    expect(compoundGrowth({ principal: 1, monthly: 0, annualPct: 5, years: 500, compounding: "monthly" })!.rows).toHaveLength(50);
  });
  it("dca + target inverse are consistent", () => {
    const need = monthlyForTarget({ target: 100_000_000, annualPct: 6, years: 10 })!;
    const v = dcaGrowth({ monthly: need, annualPct: 6, years: 10 })!;
    expect(v.value).toBeCloseTo(100_000_000, 0);
    expect(monthlyForTarget({ target: 1_200_000, annualPct: 0, years: 1 })).toBeCloseTo(100_000);
    expect(monthlyForTarget({ target: 100, annualPct: 5, years: 10, initial: 1_000 })).toBe(0);
  });
  it("rule of 72", () => {
    const d = doublingYears(8)!;
    expect(d.rule72).toBe(9);
    expect(d.exact).toBeCloseTo(9.006, 2);
    expect(doublingYears(0)).toBeNull();
  });
});

describe("dividend", () => {
  it("amount mode with 15.4% tax", () => {
    const r = dividendIncome({ mode: "amount", investment: 50_000_000, yieldPct: 4, frequency: "quarterly" })!;
    expect(r.grossYear).toBe(2_000_000);
    expect(r.taxYear).toBeCloseTo(308_000);
    expect(r.netPerPayout).toBeCloseTo(423_000);
    expect(r.overThreshold).toBe(false);
  });
  it("shares mode and threshold flag", () => {
    const r = dividendIncome({ mode: "shares", shares: 10_000, dps: 3_000, price: 60_000, frequency: "yearly" })!;
    expect(r.grossYear).toBe(30_000_000);
    expect(r.yieldPct).toBeCloseTo(5);
    expect(r.overThreshold).toBe(true);
    expect(dividendIncome({ mode: "shares", shares: 0, dps: 1, frequency: "yearly" })).toBeNull();
  });
  it("investment for a monthly target", () => {
    expect(investmentForMonthlyDividend({ monthlyNet: 846_000, yieldPct: 10 })).toBeCloseTo(120_000_000, 0);
    expect(investmentForMonthlyDividend({ monthlyNet: 1, yieldPct: 0 })).toBeNull();
  });
});

describe("loss recovery", () => {
  it("needed gain", () => {
    expect(recoveryNeededPct(50)).toBeCloseTo(100);
    expect(recoveryNeededPct(30)).toBeCloseTo(42.857, 2);
    expect(recoveryNeededPct(100)).toBeNull();
    expect(recoveryNeededPct(-1)).toBeNull();
  });
  it("years and prices", () => {
    expect(yearsToRecover(50, 100)).toBeCloseTo(1);
    expect(yearsToRecover(50, 0)).toBeNull();
    expect(lossPctFromPrices(100, 70)).toBeCloseTo(30);
    expect(lossPctFromPrices(100, 120)).toBe(0);
  });
});

describe("trades and fees", () => {
  it("profit with fees and tax", () => {
    const r = tradeProfit({ buyPrice: 10_000, sellPrice: 11_000, qty: 10, buyFeePct: 0.1, sellFeePct: 0.1, sellTaxPct: 0.2 })!;
    expect(r.profit).toBeCloseTo(110_000 - 110 - 220 - 100_000 - 100);
    expect(r.breakEvenPrice).toBeCloseTo((10_000 * 1.001) / (1 - 0.003));
    expect(tradeProfit({ buyPrice: 0, sellPrice: 1, qty: 1 })).toBeNull();
  });
  it("fees default the sell amount to the buy amount", () => {
    const r = tradingFees({ buyAmount: 1_000_000, feePct: 0.05 })!;
    expect(r.total).toBeCloseTo(1_000);
    expect(r.roundTripPct).toBeCloseTo(0.1);
  });
  it("us stock splits price and fx effects", () => {
    const r = usStockTrade({ buyPrice: 100, sellPrice: 110, qty: 10, buyFx: 1_300, sellFx: 1_400 })!;
    expect(r.usdProfit).toBeCloseTo(100);
    expect(r.priceEffectKrw + r.fxEffectKrw).toBeCloseTo(r.krwProfit);
    expect(r.fxEffectKrw).toBeCloseTo(1_100 * 100);
    expect(r.taxEstimate).toBe(0); // under 250만원
    const big = usStockTrade({ buyPrice: 100, sellPrice: 140, qty: 300, buyFx: 1_400, sellFx: 1_400 })!;
    expect(big.taxEstimate).toBeCloseTo((16_800_000 - 2_500_000) * 0.22);
    const offset = usStockTrade({ buyPrice: 100, sellPrice: 140, qty: 300, buyFx: 1_400, sellFx: 1_400, otherGainKrw: -20_000_000 })!;
    expect(offset.taxEstimate).toBe(0);
  });
});

describe("leverage", () => {
  it("approximate liquidation", () => {
    const l = leverageLiquidation({ entry: 100, leverage: 10, side: "long", margin: 10, mmrPct: 0.5 })!;
    expect(l.liquidationPrice).toBeCloseTo(90.5);
    expect(l.positionSize).toBe(100);
    const s = leverageLiquidation({ entry: 100, leverage: 10, side: "short", margin: 10, mmrPct: 0.5 })!;
    expect(s.liquidationPrice).toBeCloseTo(109.5);
    expect(leverageLiquidation({ entry: 0, leverage: 10, side: "long", margin: 1 })).toBeNull();
    expect(marginPnlPct("long", 10, -20)).toBe(-100);
    expect(marginPnlPct("short", 10, -2)).toBe(20);
  });
});

describe("registry + content", () => {
  it("has ~10 unique calculators with sitemap entries and links", () => {
    expect(CALCULATORS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(CALCULATORS.map((c) => c.slug)).size).toBe(CALCULATORS.length);
    const entries = calculatorSitemapEntries();
    expect(entries[0].path).toBe("/calculators");
    expect(entries).toHaveLength(CALCULATORS.length + 1);
    expect(entries.every((e) => e.changeFrequency === "monthly" && e.priority > 0 && e.priority <= 1)).toBe(true);
    expect(CALCULATOR_LINKS.length).toBeGreaterThan(CALCULATORS.length);
    for (const c of CALCULATORS) {
      expect(c.h1).toContain(c.name.replace(/^(주식 )/, ""));
      for (const r of c.related) expect(calculatorBySlug(r)).toBeDefined();
    }
  });

  it("every page's copy is free of NaN/Infinity/undefined, double particles and advice words", () => {
    const bad = /NaN|Infinity|undefined|은\(는\)|이\(가\)|을\(를\)|목표가|매수 추천|수익 보장|익절/;
    for (const c of CALCULATORS) {
      const content = buildCalculatorContent(c.slug);
      const text = JSON.stringify(content);
      expect(text, c.slug).not.toMatch(bad);
      expect(content.examples.length).toBeGreaterThanOrEqual(2);
      expect(content.faq.length).toBeGreaterThanOrEqual(3);
      expect(content.formulas.length).toBeGreaterThanOrEqual(1);
      expect(`${c.title}${c.h1}${c.description}`).not.toMatch(bad);
    }
    expect(JSON.stringify(HUB_FAQ)).not.toMatch(bad);
    expect(recoveryTable().every((r) => Number.isFinite(r.need))).toBe(true);
  });
});
