import { describe, expect, it } from "vitest";
import { DON_GRAMS as UNIVERSE_DON_GRAMS } from "@/lib/data/universe";
import type { Coin, FxRate } from "@/lib/types";
import {
  DON_GRAMS,
  amountToInput,
  convertWeight,
  exchangeQuote,
  fmtQty,
  fmtSignedMoney,
  fmtTrim,
  formatAmountInput,
  fxDigits,
  fxSplit,
  goldEstimate,
  kimchiPremiumPct,
  kimchiQuote,
  mapCaret,
  parseAmount,
  preferentialRate,
  recoveryPct,
  returnQuote,
  roundSig,
  toDon,
  toExchangeRates,
  toKimchiCoins,
  type ExchangeRateInput,
} from "../calc";

const USD: ExchangeRateInput = { code: "USD", name: "미국 달러", flag: "🇺🇸", unit: 1, price: 1318, cashSpread: 0.0175, wireSpread: 0.01 };
const JPY: ExchangeRateInput = { code: "JPY", name: "일본 엔", flag: "🇯🇵", unit: 100, price: 818, cashSpread: 0.0175, wireSpread: 0.01 };

describe("amount inputs", () => {
  it("groups thousands and keeps one decimal point", () => {
    expect(formatAmountInput("1000000")).toBe("1,000,000");
    expect(formatAmountInput("1,0000")).toBe("10,000");
    expect(formatAmountInput("1234.567", 2)).toBe("1,234.56");
    expect(formatAmountInput("1.2.3", 3)).toBe("1.23");
    expect(formatAmountInput(".", 2)).toBe("0.");
    expect(formatAmountInput("0.5", 2)).toBe("0.5");
    expect(formatAmountInput("1234.5", 0)).toBe("1,234"); // integer field: fraction dropped, never merged
    expect(formatAmountInput("1234.", 0)).toBe("1,234"); // a typed dot is ignored
    expect(formatAmountInput("007")).toBe("7");
    expect(formatAmountInput("00")).toBe("0");
    expect(formatAmountInput("1,000원")).toBe("1,000");
    expect(formatAmountInput("abc")).toBe("");
    expect(formatAmountInput("")).toBe("");
  });

  it("parses formatted text", () => {
    expect(parseAmount("1,234.5")).toBe(1234.5);
    expect(parseAmount("0.")).toBe(0);
    expect(parseAmount(".5")).toBe(0.5);
    expect(parseAmount("")).toBeNaN();
    expect(parseAmount("원")).toBeNaN();
  });

  it("formats numbers for inputs without trailing zeros", () => {
    expect(amountToInput(1_000_000)).toBe("1,000,000");
    expect(amountToInput(0.0157, 8)).toBe("0.0157");
    expect(amountToInput(3.75, 3)).toBe("3.75");
    expect(amountToInput(1.5, 0)).toBe("2");
    expect(amountToInput(0, 3)).toBe("0");
    expect(amountToInput(Number.NaN)).toBe("");
  });

  it("keeps the caret after the same digit", () => {
    // typed "5" after "1,000" → raw "1,0005,000"? (caret after the 5th digit) → "10,005,000"
    expect(mapCaret("1,0005,000", 6, "10,005,000")).toBe(6);
    expect(mapCaret("12345", 5, "12,345")).toBe(6);
    expect(mapCaret("12345", 0, "12,345")).toBe(0);
  });

  it("rounds to significant digits", () => {
    expect(roundSig(70_077_700, 2)).toBe(70_000_000);
    expect(roundSig(74.03, 2)).toBe(74);
    expect(roundSig(0.015697, 2)).toBe(0.016);
    expect(roundSig(0, 2)).toBe(0);
  });
});

describe("display helpers", () => {
  it("trims zeros and signs money", () => {
    expect(fmtTrim(2.8125, 2)).toBe("2.81");
    expect(fmtTrim(3, 2)).toBe("3");
    expect(fmtQty(0.015697)).toBe("0.015697");
    expect(fmtQty(14858.72)).toBe("14,858.7");
    expect(fmtSignedMoney(12_300.4, "KRW")).toBe("+12,300원");
    expect(fmtSignedMoney(-45.1, "USD")).toBe("-$45.10");
    expect(fmtSignedMoney(-0.2, "KRW")).toBe("0원");
  });
});

describe("exchange", () => {
  it("applies the preferential-rate formula", () => {
    expect(preferentialRate(1300, 0.0175, 0, 1)).toBeCloseTo(1322.75, 6);
    expect(preferentialRate(1300, 0.0175, 50, 1)).toBeCloseTo(1311.375, 6);
    expect(preferentialRate(1300, 0.0175, 100, -1)).toBe(1300);
    expect(preferentialRate(1300, 0.0175, 50, -1)).toBeCloseTo(1288.625, 6);
    expect(preferentialRate(1300, 0.0175, 150, 1)).toBe(1300); // clamped to 100%
  });

  it("converts KRW → USD cash at the applied rate", () => {
    const q = exchangeQuote({ rate: USD, mode: "cashBuy", preferencePct: 50, amount: 1_000_000, amountSide: "krw" });
    expect(q).not.toBeNull();
    const rate = 1318 * (1 + 0.0175 * 0.5);
    expect(q!.rate).toBeCloseTo(rate, 9);
    expect(q!.fx).toBeCloseTo(1_000_000 / rate, 9);
    expect(q!.krw).toBe(1_000_000);
    // savings vs 0% = foreign amount × (rate0 − rate); cost vs 기준율 = foreign × (rate − base)
    expect(q!.savingsKrw).toBeCloseTo((1_000_000 / rate) * (1318 * 1.0175 - rate), 6);
    expect(q!.costKrw).toBeCloseTo((1_000_000 / rate) * (rate - 1318), 6);
    expect(q!.spreadApplied).toBeCloseTo(0.00875, 9);
  });

  it("handles currencies quoted per 100 units (JPY)", () => {
    const q = exchangeQuote({ rate: JPY, mode: "cashBuy", preferencePct: 0, amount: 1_000_000, amountSide: "krw" });
    const rate = 818 * 1.0175;
    expect(q!.fx).toBeCloseTo((1_000_000 / rate) * 100, 6); // ≈ 120,148 JPY
    const back = exchangeQuote({ rate: JPY, mode: "cashBuy", preferencePct: 0, amount: q!.fx, amountSide: "fx" });
    expect(back!.krw).toBeCloseTo(1_000_000, 6);
    expect(q!.savingsKrw).toBe(0);
  });

  it("selling cash and sending money use the right side and spread", () => {
    const sell = exchangeQuote({ rate: USD, mode: "cashSell", preferencePct: 0, amount: 1000, amountSide: "fx" });
    expect(sell!.rate).toBeCloseTo(1318 * (1 - 0.0175), 9);
    expect(sell!.krw).toBeCloseTo(1000 * 1318 * (1 - 0.0175), 6);
    const send = exchangeQuote({ rate: USD, mode: "wireSend", preferencePct: 100, amount: 1000, amountSide: "fx" });
    expect(send!.rate).toBe(1318);
    expect(send!.costKrw).toBe(0);
    expect(exchangeQuote({ rate: USD, mode: "cashBuy", preferencePct: 0, amount: Number.NaN, amountSide: "krw" })).toBeNull();
    expect(exchangeQuote({ rate: { ...USD, price: 0 }, mode: "cashBuy", preferencePct: 0, amount: 1, amountSide: "krw" })).toBeNull();
  });

  it("maps FxRate rows to light props", () => {
    const row = {
      code: "JPY",
      unit: 100,
      price: 818,
      history: [[1, 2]],
      def: { name: "일본 엔", flag: "🇯🇵", cashSpread: 0.0175, wireSpread: 0.01 },
    } as unknown as FxRate;
    const bad = { ...row, code: "XXX", price: Number.NaN } as unknown as FxRate;
    expect(toExchangeRates([row, bad])).toEqual([JPY]);
    expect(fxDigits("JPY")).toBe(0);
    expect(fxDigits("USD")).toBe(2);
  });
});

describe("gold", () => {
  const retail = { buyLow: 1130, buyHigh: 1190, sellLow: 920, sellHigh: 990 };

  it("converts weights (1돈 = 3.75g)", () => {
    expect(DON_GRAMS).toBe(UNIVERSE_DON_GRAMS);
    expect(toDon(3.75, "g")).toBe(1);
    expect(convertWeight(2, "don", "g")).toBe(7.5);
    expect(convertWeight(37.5, "g", "don")).toBe(10);
    expect(convertWeight(5, "g", "g")).toBe(5);
  });

  it("24K 1돈 equals the data-layer ranges", () => {
    const e = goldEstimate({ krwPerDon: 1000, retail, weight: 1, unit: "don", purity: "24K" });
    expect(e).toMatchObject({ intlValue: 1000, buyLow: 1130, buyHigh: 1190, sellLow: 920, sellHigh: 990, grams: 3.75 });
    expect(e!.spreadKrw).toBeCloseTo(1160 - 955, 9);
    expect(e!.roundTripPct).toBeCloseTo(((1160 - 955) / 1160) * 100, 9);
    expect(e!.mult.sellLow).toBeCloseTo(0.92, 9);
  });

  it("scales by weight and purity", () => {
    const e = goldEstimate({ krwPerDon: 1000, retail, weight: 7.5, unit: "g", purity: "18K" }); // 2돈 × 75%
    expect(e!.don).toBe(2);
    expect(e!.intlValue).toBeCloseTo(1500, 9);
    expect(e!.sellHigh).toBeCloseTo(990 * 1.5, 9);
    expect(e!.fineGrams).toBeCloseTo(5.625, 9);
    const k14 = goldEstimate({ krwPerDon: 1000, retail, weight: 1, unit: "don", purity: "14K" });
    expect(k14!.buyLow).toBeCloseTo(1130 * 0.585, 9);
    expect(goldEstimate({ krwPerDon: 0, retail, weight: 1, unit: "don", purity: "24K" })).toBeNull();
  });
});

describe("kimchi premium", () => {
  const btc = { symbol: "BTC", nameKo: "비트코인", globalKrw: 61_000_000, upbitKrw: 63_440_000 };

  it("computes quantities and the KRW gap", () => {
    expect(kimchiPremiumPct(btc.upbitKrw, btc.globalKrw)).toBeCloseTo(4, 9);
    const q = kimchiQuote(btc, 1_000_000)!;
    expect(q.qtyUpbit).toBeCloseTo(1_000_000 / 63_440_000, 12);
    expect(q.qtyGlobal).toBeCloseTo(1_000_000 / 61_000_000, 12);
    expect(q.qtyDiff).toBeGreaterThan(0);
    expect(q.diffKrw).toBeCloseTo(1_000_000 * (1 - 61_000_000 / 63_440_000), 6); // ≈ 38,462원 더 냄
  });

  it("reverse premium gives a negative gap", () => {
    const q = kimchiQuote({ ...btc, upbitKrw: 60_390_000 }, 1_000_000)!;
    expect(q.premiumPct).toBeCloseTo(-1, 9);
    expect(q.diffKrw).toBeLessThan(0);
    expect(q.qtyDiff).toBeLessThan(0);
    expect(kimchiQuote(btc, Number.NaN)).toBeNull();
  });

  it("maps Upbit-listed coins only", () => {
    const coins = [
      { symbol: "BTC", nameKo: "비트코인", priceKrw: 61_000_000, upbitKrw: 63_440_000 },
      { symbol: "BNB", nameKo: "BNB", priceKrw: 1_000_000 },
      { symbol: "ETH", nameKo: "이더리움", priceKrw: 1_900_000, upbitKrw: 1_977_000 },
    ] as unknown as Coin[];
    expect(toKimchiCoins(coins).map((c) => c.symbol)).toEqual(["BTC", "ETH"]);
    expect(toKimchiCoins(coins, 1)).toHaveLength(1);
  });
});

describe("returns", () => {
  it("computes P&L, return and break-even", () => {
    const q = returnQuote({ currentPrice: 63_707_000, avgPrice: 70_000_000, quantity: 0.5 })!;
    expect(q.invested).toBe(35_000_000);
    expect(q.value).toBe(31_853_500);
    expect(q.pnl).toBe(-3_146_500);
    expect(q.pnlPct).toBeCloseTo(-8.99, 2);
    expect(q.breakEvenPrice).toBe(70_000_000);
    expect(q.breakEvenMovePct).toBeCloseTo((70_000_000 / 63_707_000 - 1) * 100, 9);
  });

  it("includes buy and sell fees", () => {
    const q = returnQuote({ currentPrice: 110, avgPrice: 100, quantity: 10, feePct: 0.5 })!;
    expect(q.buyFee).toBeCloseTo(5, 9);
    expect(q.sellFee).toBeCloseTo(5.5, 9);
    expect(q.pnl).toBeCloseTo(1100 - 5.5 - 1000 - 5, 9);
    expect(q.pnlPct).toBeCloseTo((89.5 / 1005) * 100, 9);
    expect(q.breakEvenPrice).toBeCloseTo((100 * 1.005) / 0.995, 9);
    expect(q.breakEvenMovePct).toBeLessThan(0); // already above break-even
    expect(returnQuote({ currentPrice: 0, avgPrice: 1, quantity: 1 })).toBeNull();
    expect(returnQuote({ currentPrice: 1, avgPrice: 1, quantity: Number.NaN })).toBeNull();
  });

  it("recovery needed after a loss", () => {
    expect(recoveryPct(-20)).toBeCloseTo(25, 9);
    expect(recoveryPct(-50)).toBeCloseTo(100, 9);
    expect(recoveryPct(10)).toBe(0);
  });

  it("splits KRW P&L into asset and FX effects", () => {
    const q = returnQuote({ currentPrice: 110, avgPrice: 100, quantity: 10 })!;
    const s = fxSplit(q, 1300, 1400)!;
    expect(s.costKrw).toBe(1_300_000);
    expect(s.valueKrw).toBe(1_540_000);
    expect(s.pnlKrw).toBe(240_000);
    expect(s.assetPnlKrw + s.fxPnlKrw).toBeCloseTo(s.pnlKrw, 6);
    expect(s.assetPnlKrw).toBe(130_000);
    expect(s.fxChangePct).toBeCloseTo((1400 / 1300 - 1) * 100, 9);
    expect(fxSplit(q, Number.NaN, 1400)).toBeNull();
  });
});
