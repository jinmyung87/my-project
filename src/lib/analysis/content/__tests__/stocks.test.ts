import { describe, expect, it } from "vitest";
import type { Point, Quote, StockData, StockQuote } from "../../../types";
import { buildIndexProfile, buildStocksContent, josa, krBreadth, laggedSeries, overnightCorrelation, seriesWithQuote, vixRegime } from "../stocks";

const DAY = 86400;
const T0 = Date.UTC(2026, 0, 5) / 1000;

function series(n: number, drift: number, phase = 0, base = 100): Point[] {
  return Array.from({ length: n }, (_, i) => [T0 + i * DAY, base * Math.exp(drift * i + 0.01 * Math.sin(i * 1.3 + phase))] as Point);
}

function quote(key: string, name: string, changePct: number, history: Point[], currency = "pt", timeShift = 0): Quote {
  const price = history[history.length - 1][1];
  return { key, symbol: key, name, price, change: (price * changePct) / 100, changePct, currency, time: history[history.length - 1][0] + timeShift, history };
}

function kr(code: string, name: string, sector: string, changePct: number, cap: number): StockQuote {
  return { key: code, symbol: `${code}.KS`, name, price: 70000, change: 0, changePct, currency: "KRW", time: T0, market: "KR", marketCapKrw: cap, mcapEstimated: true, sector, exchange: "KOSPI" };
}

function make(dir: number): StockData {
  const drift = dir * 0.002;
  const kospiH = series(260, drift, 0, 2600);
  const soxH = series(260, drift, 0.4, 5000);
  const us = { ...kr("AAPL", "애플", "", dir * 0.8, 5e15), market: "US" as const, currency: "USD", price: 300 };
  return {
    indices: [
      quote("kospi", "코스피", dir * 1.2, kospiH, "pt", 3600),
      quote("kosdaq", "코스닥", dir * 0.9, series(260, drift, 1, 800)),
      quote("spx", "S&P 500", dir * 0.7, series(260, drift, 2, 6000)),
      quote("nasdaq", "나스닥", dir * 1.1, series(260, drift, 3, 20000)),
      quote("sox", "필라델피아 반도체", dir * 2.1, soxH),
      quote("vix", "VIX 공포지수", -dir * 5, series(260, 0, 5, 18)),
    ],
    kr: [
      kr("005930", "삼성전자", "반도체", dir * 1.5, 4e14),
      kr("000660", "SK하이닉스", "반도체", dir * 2.5, 2e14),
      kr("105560", "KB금융", "금융", dir * 0.4, 5e13),
      kr("055550", "신한지주", "금융", dir * 0.2, 4e13),
      kr("005380", "현대차", "자동차", -dir * 0.3, 6e13),
    ],
    us: [us],
    usGainers: [],
    usLosers: [],
    usActives: [],
    macro: {
      usdkrw: quote("usdkrw", "원/달러 환율", -dir * 0.4, series(260, -drift / 2, 4, 1400), "KRW"),
      us10y: { ...quote("us10y", "미 국채 10년물 금리", dir * 0.5, series(260, 0, 6, 4.2), "%"), change: dir * 0.03 },
      dxy: quote("dxy", "달러인덱스", -dir * 0.2, series(260, 0, 7, 100)),
    },
    status: { source: "test", fetchedAt: T0 + 260 * DAY, stale: false },
  };
}

const allText = (c: ReturnType<typeof buildStocksContent>) =>
  [...c.summary, ...c.insights.flatMap((i) => [i.title, i.body]), ...c.impacts.flatMap((i) => [i.audience, i.title, i.body, i.metric ?? ""]), ...c.faq.flatMap((f) => [f.q, f.a])].join("\n");

describe("josa", () => {
  it("picks the particle by final consonant", () => {
    expect(josa("코스피", "은/는")).toBe("코스피는");
    expect(josa("코스닥", "은/는")).toBe("코스닥은");
    expect(josa("삼성전자", "이/가")).toBe("삼성전자가");
    expect(josa("S&P 500", "은/는")).toBe("S&P 500은");
    expect(josa("NAVER", "과/와")).toBe("NAVER과(와)");
  });
});

describe("laggedSeries / overnightCorrelation", () => {
  it("pairs each base day with the lead value of a strictly earlier day", () => {
    const base: Point[] = [[T0 + DAY, 1], [T0 + 2 * DAY, 2]];
    const lead: Point[] = [[T0 + 3600, 10], [T0 + DAY + 3600, 20], [T0 + 2 * DAY + 3600, 30]];
    expect(laggedSeries(base, lead)).toEqual([[T0 + DAY, 10], [T0 + 2 * DAY, 20]]);
  });
  it("is ≈1 when the base series copies yesterday's lead move, undefined without data", () => {
    const lead = series(120, 0.001);
    const base = lead.slice(0, -1).map(([t, v]) => [t + DAY, v * 3] as Point);
    expect(overnightCorrelation(base, lead) as number).toBeGreaterThan(0.99);
    expect(overnightCorrelation(undefined, lead)).toBeUndefined();
    expect(overnightCorrelation(base.slice(0, 5), lead)).toBeUndefined();
  });
});

describe("vixRegime", () => {
  it("maps levels to zones", () => {
    expect(vixRegime(12).label).toBe("낮은 변동성");
    expect(vixRegime(17).label).toBe("평균 수준");
    expect(vixRegime(24).label).toBe("경계 구간");
    expect(vixRegime(35).label).toBe("공포 구간");
  });
});

describe("buildIndexProfile", () => {
  it("describes 52주 위치·변동성 with numbers", () => {
    const p = buildIndexProfile("코스피", series(260, 0.002, 0, 2600));
    expect(p.signal.enoughData).toBe(true);
    expect(p.items.map((i) => i.label)).toEqual(expect.arrayContaining(["52주 범위 내 위치", "52주 최고", "52주 최저", "변동성 (60거래일, 연환산)", "최근 20거래일"]));
    expect(p.sentence).toContain("코스피는 최근 1년 범위의");
    expect(p.sentence).toMatch(/연환산 \d+\.\d%/);
  });
  it("adds max drawdown only for multi-year history and handles missing data", () => {
    const long = buildIndexProfile("S&P 500", series(1500, 0.0005));
    expect(long.items.some((i) => i.label.startsWith("최대 낙폭"))).toBe(true);
    expect(buildIndexProfile("코스피", series(260, 0.001)).items.some((i) => i.label.startsWith("최대 낙폭"))).toBe(false);
    for (const empty of [null, undefined, [] as Point[], series(5, 0)]) {
      const p = buildIndexProfile("코스피", empty);
      expect(p.items).toEqual([]);
      expect(p.sentence).toContain("부족");
    }
  });
});

describe("seriesWithQuote", () => {
  const DAY = 86400;
  const base: Point[] = [
    [10 * DAY, 100],
    [11 * DAY, 110],
  ];
  it("replaces the last close on the same day and appends on a later day", () => {
    expect(seriesWithQuote(base, { price: 105, time: 11 * DAY + 3600 })).toEqual([
      [10 * DAY, 100],
      [11 * DAY + 3600, 105],
    ]);
    expect(seriesWithQuote(base, { price: 120, time: 12 * DAY + 60 })).toEqual([...base, [12 * DAY + 60, 120]]);
  });
  it("leaves the series alone for missing, stale or invalid quotes", () => {
    expect(seriesWithQuote(base, undefined)).toBe(base);
    expect(seriesWithQuote(base, { price: 90, time: 9 * DAY })).toBe(base);
    expect(seriesWithQuote(base, { price: 0, time: 12 * DAY })).toBe(base);
    expect(seriesWithQuote(base, { price: Number.NaN, time: 12 * DAY })).toBe(base);
    expect(seriesWithQuote(null, { price: 100, time: 12 * DAY })).toEqual([]);
  });
  it("makes the 52-week figures use the live price", () => {
    const hist = series(260, 0.001, 0, 2600);
    const last = hist[hist.length - 1];
    const live = seriesWithQuote(hist, { price: last[1] * 0.9, time: last[0] + DAY });
    expect(buildIndexProfile("코스피", live).signal.stats.price).toBeCloseTo(last[1] * 0.9, 6);
  });
});

describe("index profile wording", () => {
  it("uses a real particle instead of 은(는) in the trend summary", () => {
    for (const name of ["코스피", "S&P 500"]) {
      const p = buildIndexProfile(name, series(260, 0.002, 0, 2600));
      expect(p.signal.summary).not.toContain("은(는)");
    }
    expect(buildIndexProfile("코스피", series(260, 0.002, 0, 2600)).signal.summary).toContain("코스피는");
  });
});

describe("krBreadth", () => {
  it("counts directions and averages sectors with ≥2 names", () => {
    const b = krBreadth(make(1).kr);
    expect(b).toMatchObject({ total: 5, up: 4, down: 1, flat: 0 });
    expect(b.sectors.map((s) => s.sector)).toEqual(["반도체", "금융"]);
    expect(krBreadth([])).toMatchObject({ total: 0, up: 0, down: 0, flat: 0, sectors: [], totalCapKrw: 0 });
  });
});

describe("buildStocksContent", () => {
  it.each([
    ["up", 1, "올랐습니다"],
    ["down", -1, "내렸습니다"],
    ["flat", 0, "보합"],
  ])("is direction-true when markets are %s", (_n, dir, word) => {
    const c = buildStocksContent(make(dir));
    const text = allText(c);
    expect(c.summary).toHaveLength(3);
    expect(c.insights.length).toBeGreaterThanOrEqual(5);
    expect(c.impacts.length).toBe(4);
    expect(c.faq.length).toBeGreaterThanOrEqual(7);
    const why = c.insights.find((i) => i.kind === "why");
    expect(why?.body).toContain(word);
    expect(why?.tone).toBe(dir > 0 ? "up" : dir < 0 ? "down" : "flat");
    if (dir !== 0) expect(why?.body).not.toContain(dir > 0 ? "내렸습니다" : "올랐습니다");
    expect(text).not.toMatch(/undefined|NaN|Infinity|null/);
    expect(text).not.toMatch(/매수하세요|매도하세요|사야 할|목표가|수익 보장/);
  });

  it("splits the KRW return of US stocks into index and FX parts", () => {
    const c = buildStocksContent(make(1));
    const us = c.impacts.find((i) => i.audience.includes("미국 주식"));
    // +0.7% index, −0.4% FX → +0.2972%
    expect(us?.metric).toBe("+0.30%");
    expect(us?.body).toContain("S&P 500 +0.70%");
    expect(us?.body).toContain("환율 -0.40%");
    expect(us?.sentiment).toBe("positive");
    expect(buildStocksContent(make(-1)).impacts.find((i) => i.audience.includes("미국 주식"))?.sentiment).toBe("negative");
  });

  it("says whether the US session came before or after the KOSPI print", () => {
    const before = buildStocksContent(make(1));
    expect(before.insights[0].body).toContain("직전 미국 장에서");
    const d = make(1);
    d.indices = d.indices.map((q) => (q.key === "sox" ? { ...q, time: q.time + 2 * DAY } : q));
    const after = buildStocksContent(d);
    expect(after.insights[0].body).toContain("코스피 마감 뒤 열린 미국 장에서");
    expect(after.summary[1]).not.toContain("같은 방향");
  });

  it("uses the long history for the trend score when given", () => {
    const d = make(1);
    const c = buildStocksContent(d, { kospiLong: series(1500, -0.002, 0, 2600), spxLong: null });
    expect(c.summary[2]).toMatch(/코스피 '(강한 하락 추세|하락 우위)'/);
  });

  it("returns a friendly fallback for null data", () => {
    for (const input of [null, undefined]) {
      const c = buildStocksContent(input);
      expect(c.summary[0]).toContain("불러오지 못했습니다");
      expect(c.insights).toEqual([]);
      expect(c.impacts).toEqual([]);
      expect(c.faq.length).toBeGreaterThanOrEqual(7);
      expect(allText(c)).not.toMatch(/undefined|NaN/);
    }
  });

  it("survives partial data (no indices, no macro extras, no KR list)", () => {
    const d = make(1);
    const c = buildStocksContent({ ...d, indices: [], kr: [], macro: { usdkrw: d.macro.usdkrw } });
    expect(c.summary[0]).toContain("불러오지 못했습니다");
    expect(c.insights.map((i) => i.kind)).toEqual(["driver"]);
    expect(allText(c)).not.toMatch(/undefined|NaN/);
    const noHistory = buildStocksContent({ ...d, indices: d.indices.map((q) => ({ ...q, history: undefined })) });
    expect(allText(noHistory)).not.toMatch(/undefined|NaN/);
  });
});
