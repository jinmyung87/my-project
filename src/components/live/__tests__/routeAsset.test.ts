import { describe, expect, it } from "vitest";
import { alertTargetForWatchId, assetForPath, fmtBandTa, tickerTitle } from "../format";
import type { QuotesPayload } from "../types";

const data: QuotesPayload = {
  v: 1,
  asOf: 0,
  stale: false,
  q: {
    "coin:bitcoin": { n: "비트코인", p: 64_500_000, c: 1.2, cur: "KRW", href: "/bitcoin" },
    "coin:ethereum": { n: "이더리움", p: 1_972_000, c: -0.5, cur: "KRW", href: "/crypto/ethereum" },
    gold: { n: "금 1돈", p: 612_345.6, c: 0, cur: "KRW", href: "/gold" },
    "gold:intl": { n: "국제 금", p: 3774.5, c: 0.3, cur: "USD", href: "/gold" },
    "fx:usd": { n: "원/달러", p: 1312.48, c: -0.42, cur: "KRW", href: "/exchange" },
    "fx:jpy": { n: "일본 엔", p: 816.7, c: -0.16, cur: "KRW", href: "/exchange/jpy" },
    "index:kospi": { n: "코스피", p: 5223.94, c: 0.8, cur: "pt", href: "/stocks" },
  },
  ta: {
    gold: { n: "국제 금", b: "중립", s: 0, side: "neutral", px: 3774.5, cur: "USD", d: 1 },
  },
};

describe("assetForPath", () => {
  it.each([
    ["/bitcoin", "coin:bitcoin"],
    ["/bitcoin/", "coin:bitcoin"],
    ["/crypto/ethereum", "coin:ethereum"],
    ["/gold", "gold"],
    ["/exchange", "fx:usd"],
    ["/exchange/jpy", "fx:jpy"],
    ["/stocks", "index:kospi"],
    ["/analysis/bitcoin", "coin:bitcoin"],
    ["/analysis/gold", "gold:intl"],
    ["/analysis/usdkrw", "fx:usd"],
    ["/analysis/kosdaq", "index:kosdaq"],
    ["/analysis/solana", "coin:solana"],
  ])("%s → %s", (path, key) => {
    expect(assetForPath(path)?.key).toBe(key);
  });

  it.each(["/", "/crypto", "/analysis", "/analysis/<x>", "/premium", "/crypto/<script>", "/a/b/c", ""])("%s → null", (path) => {
    expect(assetForPath(path)).toBeNull();
  });
});

describe("tickerTitle", () => {
  it("formats the bitcoin page like the spec", () => {
    expect(tickerTitle("/bitcoin", data, "시세나침반")).toBe("₩64,500,000 ▲1.20% · 비트코인 시세 | 시세나침반");
  });
  it("uses the quote / analysis name when the route has no fixed label", () => {
    expect(tickerTitle("/crypto/ethereum", data, "S")).toBe("₩1,972,000 ▼0.50% · 이더리움 시세 | S");
    expect(tickerTitle("/exchange/jpy", data, "S")).toBe("₩816.70 ▼0.16% · 일본 엔 환율 | S");
    expect(tickerTitle("/analysis/gold", data, "S")).toBe("$3,774.50 ▲0.30% · 국제 금 차트 분석 | S");
  });
  it("returns null without data or for unknown assets", () => {
    expect(tickerTitle("/bitcoin", null, "S")).toBeNull();
    expect(tickerTitle("/crypto/unknown-coin", data, "S")).toBeNull();
    expect(tickerTitle("/premium", data, "S")).toBeNull();
  });
});

describe("alertTargetForWatchId / fmtBandTa", () => {
  it("maps watch ids", () => {
    expect(alertTargetForWatchId("analysis:bitcoin")).toEqual({ key: "coin:bitcoin", ta: "bitcoin" });
    expect(alertTargetForWatchId("gold")).toEqual({ key: "gold", ta: "gold" });
    expect(alertTargetForWatchId("fx:jpy")).toEqual({ key: "fx:jpy" });
    expect(alertTargetForWatchId("stock:005930")).toBeNull();
    expect(alertTargetForWatchId("analysis:solana")).toEqual({ key: "coin:solana", ta: "solana" });
    expect(alertTargetForWatchId("analysis:<x>")).toBeNull();
  });
  it("formats bands", () => {
    expect(fmtBandTa([58_460, 58_900], { cur: "USD", d: 0 })).toBe("$58,460~$58,900");
    expect(fmtBandTa([1320, 1323.5], { cur: "KRW", d: 2 })).toBe("1,320.00~1,323.50원");
  });
});
