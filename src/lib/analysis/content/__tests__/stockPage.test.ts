import { describe, expect, it } from "vitest";
import {
  buildStockPageContent,
  particle,
  periodReturns,
  position52,
  relativePerformance,
  returnOverDays,
  stockH1,
  stockMetaDescription,
  type StockPageInput,
} from "../stockPage";
import type { Point } from "../../../types";

const DAY = 86400;
const T0 = 1_765_000_000; // fixed epoch (no clock)

/** n daily points ending at T0, value = f(i) */
function series(n: number, f: (i: number) => number): Point[] {
  return Array.from({ length: n }, (_, i) => [T0 - (n - 1 - i) * DAY, f(i)] as Point);
}

const BAD = ["NaN", "Infinity", "undefined", "은(는)", "이(가)", "을(를)", "추천", "목표가", "매수하세요", "매도하세요"];

function allText(c: ReturnType<typeof buildStockPageContent>): string {
  return [
    c.h1,
    ...c.summary,
    c.rangeSentence,
    c.relativeSentence,
    ...c.insights.flatMap((i) => [i.title, i.body]),
    ...c.impacts.flatMap((i) => [i.title, i.body, i.metric ?? ""]),
    ...c.faq.flatMap((f) => [f.q, f.a]),
    c.signal.summary,
  ].join("\n");
}

function krInput(over: Partial<StockPageInput> = {}): StockPageInput {
  const history = series(370, (i) => 50_000 + i * 100);
  return {
    name: "삼성전자",
    ticker: "005930",
    market: "KR",
    sector: "반도체",
    currency: "KRW",
    price: history.at(-1)![1],
    change: 900,
    changePct: 1.2,
    time: T0,
    history,
    high52: 90_000,
    low52: 50_000,
    marketCapKrw: 5e14,
    mcapEstimated: true,
    index: { name: "코스피", changePct: 0.4, history: series(370, (i) => 2500 + i) },
    peers: [{ name: "SK하이닉스", changePct: 2 }],
    ...over,
  };
}

function usInput(over: Partial<StockPageInput> = {}): StockPageInput {
  const history = series(260, (i) => 200 - i * 0.3);
  return {
    name: "엔비디아",
    ticker: "NVDA",
    market: "US",
    sector: "반도체",
    currency: "USD",
    price: history.at(-1)![1],
    change: -3,
    changePct: -2.5,
    time: T0,
    history,
    high52: 200,
    low52: 120,
    marketCapUsd: 3e12,
    marketCapKrw: 3e12 * 1400,
    usdkrw: 1400,
    usdkrwChangePct: 0.3,
    index: { name: "나스닥", changePct: -1, history: series(260, (i) => 18000 + i) },
    peers: [
      { name: "AMD", changePct: -1 },
      { name: "TSMC", changePct: 0.5 },
    ],
    ...over,
  };
}

describe("particle", () => {
  it("handles Hangul, Latin, digits and symbols without the 은(는) form", () => {
    expect(particle("삼성전자", "은/는")).toBe("삼성전자는");
    expect(particle("SK하이닉스", "이/가")).toBe("SK하이닉스가");
    expect(particle("코스닥", "과/와")).toBe("코스닥과");
    expect(particle("코스피", "과/와")).toBe("코스피와");
    expect(particle("AMD", "은/는")).toBe("AMD는");
    expect(particle("ASML", "은/는")).toBe("ASML은");
    expect(particle("NAVER", "은/는")).toBe("NAVER는");
    expect(particle("알파벳(구글)", "은/는")).toBe("알파벳(구글)은");
    expect(particle("185,200원", "으로/로")).toBe("185,200원으로");
    expect(particle("$130.87", "으로/로")).toBe("$130.87로");
    expect(particle("43", "으로/로")).toBe("43으로");
    expect(particle("42", "으로/로")).toBe("42로");
    expect(particle("서울", "으로/로")).toBe("서울로");
    expect(particle("+5%", "은/는")).toBe("+5%는");
  });
});

describe("period returns", () => {
  it("computes 1w/1m/3m/1y from calendar-day lookbacks", () => {
    const pts = series(400, (i) => 100 + i);
    const r = periodReturns(pts);
    const last = 100 + 399;
    expect(r.map((p) => p.key)).toEqual(["1w", "1m", "3m", "1y"]);
    expect(r[0].pct).toBeCloseTo((last / (last - 7) - 1) * 100, 6);
    expect(r[3].pct).toBeCloseTo((last / (last - 365) - 1) * 100, 6);
  });

  it("uses the first point when the series starts just after the 1y target, undefined when far off", () => {
    const pts = series(360, (i) => 100 + i); // starts 359 days back
    expect(returnOverDays(pts, 365)).toBeCloseTo((459 / 100 - 1) * 100, 6);
    const short = series(60, () => 10);
    expect(returnOverDays(short, 365)).toBeUndefined();
    expect(returnOverDays(short, 30)).toBe(0);
    expect(returnOverDays([], 7)).toBeUndefined();
    expect(returnOverDays([[T0, 0] as Point, [T0 + DAY, 5] as Point], 1)).toBeUndefined();
  });
});

describe("52-week position", () => {
  it("maps price into 0–100 and clamps", () => {
    expect(position52(75, 50, 100)).toBe(50);
    expect(position52(50, 50, 100)).toBe(0);
    expect(position52(120, 50, 100)).toBe(100);
    expect(position52(10, 50, 100)).toBe(0);
  });
  it("is undefined for unusable ranges", () => {
    expect(position52(75, 100, 100)).toBeUndefined();
    expect(position52(75, undefined, 100)).toBeUndefined();
    expect(position52(Number.NaN, 50, 100)).toBeUndefined();
    expect(position52(75, 0, 100)).toBeUndefined();
  });
});

describe("relative performance", () => {
  it("returns stock − index in %p for 1m/3m/1y", () => {
    const s = series(400, (i) => 100 + i);
    const idx = series(400, () => 50);
    const rel = relativePerformance(s, idx);
    expect(rel.map((r) => r.key)).toEqual(["1m", "3m", "1y"]);
    expect(rel[0].index).toBe(0);
    expect(rel[0].diff).toBeCloseTo(rel[0].stock as number, 9);
    expect(relativePerformance(s, undefined)[0].diff).toBeUndefined();
  });
});

describe("buildStockPageContent", () => {
  it("KR up day: H1, 3 lines, FAQ with live numbers, 추정 market cap", () => {
    const input = krInput();
    const c = buildStockPageContent(input);
    expect(c.hasData).toBe(true);
    expect(c.h1).toMatch(/^삼성전자 주가 — 오늘 [\d,]+원$/);
    expect(c.summary).toHaveLength(3);
    expect(c.summary[0]).toContain("올랐습니다");
    expect(c.summary[0]).toContain("삼성전자 주가는");
    expect(c.faq.some((f) => f.q.includes("시가총액") && f.a.includes("추정"))).toBe(true);
    expect(c.faq.some((f) => f.q.includes("전망") && f.a.includes("제공하지 않습니다"))).toBe(true);
    expect(c.impacts).toHaveLength(0);
    for (const b of BAD) expect(allText(c)).not.toContain(b);
  });

  it("US down day: KRW conversion in H1, impact card, no NaN", () => {
    const c = buildStockPageContent(usInput());
    expect(c.h1).toMatch(/^엔비디아 주가 \(NVDA\) — 오늘 \$[\d,.]+ \(원화 약 [\d,]+원\)$/);
    expect(c.summary[0]).toContain("내렸습니다");
    expect(c.impacts).toHaveLength(1);
    expect(c.faq.some((f) => f.q.includes("원화로"))).toBe(true);
    expect(c.insights.find((i) => i.kind === "why")?.title).toContain("약했던");
    for (const b of BAD) expect(allText(c)).not.toContain(b);
  });

  it("flat day and ticker == name (AMD) keeps the H1 short", () => {
    const c = buildStockPageContent(usInput({ name: "AMD", ticker: "AMD", changePct: 0, change: 0 }));
    expect(c.h1.startsWith("AMD 주가 — 오늘 $")).toBe(true);
    expect(c.summary[0]).toContain("보합");
    for (const b of BAD) expect(allText(c)).not.toContain(b);
  });

  it("missing data: friendly text, no numbers invented", () => {
    const c = buildStockPageContent(krInput({ price: undefined, change: undefined, changePct: undefined, time: undefined, history: [], high52: undefined, low52: undefined, marketCapKrw: undefined, index: null, peers: [] }));
    expect(c.hasData).toBe(false);
    expect(c.h1).toBe("삼성전자 주가");
    expect(c.summary).toHaveLength(3);
    expect(c.faq.length).toBeGreaterThan(0);
    expect(c.insights).toHaveLength(0);
    for (const b of BAD) expect(allText(c)).not.toContain(b);
    expect(stockMetaDescription(krInput({ price: undefined }), c)).toContain("삼성전자(005930)");
  });

  it("short history (3 months): no 1y return, still truthful", () => {
    const history = series(60, (i) => 100 + (i % 5));
    const c = buildStockPageContent(krInput({ history, price: history.at(-1)![1], high52: undefined, low52: undefined }));
    expect(c.periods.find((p) => p.key === "1y")?.pct).toBeUndefined();
    expect(c.rangeSentence).toBe("52주 범위 데이터가 없습니다.");
    for (const b of BAD) expect(allText(c)).not.toContain(b);
  });

  it("price at the 52-week high", () => {
    const c = buildStockPageContent(krInput({ price: 90_000, high52: 90_000, low52: 50_000 }));
    expect(c.pos52).toBe(100);
    expect(c.rangeSentence).toContain("최고가와 같은 수준");
  });

  it("stockH1 without usdkrw omits the KRW part", () => {
    expect(stockH1({ name: "테슬라", ticker: "TSLA", market: "US", currency: "USD", price: 368.12 })).toBe("테슬라 주가 (TSLA) — 오늘 $368.12");
  });

  it("meta description contains price and 1y return", () => {
    const input = krInput();
    const d = stockMetaDescription(input, buildStockPageContent(input));
    expect(d).toContain("삼성전자(005930)");
    expect(d).toContain("1년");
    expect(d).not.toMatch(/NaN|undefined/);
  });
});
