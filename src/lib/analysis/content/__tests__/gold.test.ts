import { describe, expect, it } from "vitest";
import { DON_GRAMS } from "../../../data/universe";
import {
  GOLD_INVEST_AS_OF,
  GOLD_INVEST_METHODS,
  buildGoldContent,
  buildGoldView,
  goldDecomposition,
  goldDrivers,
  goldMetaLead,
  goldPurityRows,
  longGoldStats,
  thinHistory,
} from "../gold";
import { BANNED, allText, makeFx, makeGold, quote, series, type Scenario } from "./gold-fx.fixtures";

const SCENARIOS: Scenario[] = ["up", "down", "flat"];

function inputOf(s: Scenario) {
  const fx = makeFx(s);
  return { gold: makeGold(s), dxy: fx.dxy, us10y: fx.us10y, vix: quote("vix", "VIX 공포지수", 17.3, -2.1, "pt"), long: series(2600, 1200, 2650) };
}

describe("goldDecomposition", () => {
  it("parts add up to the total in % and in KRW", () => {
    const gold = makeGold("up", { fxChangePct: -0.3 });
    const d = goldDecomposition(gold);
    expect(d.asset + d.fx + d.cross).toBeCloseTo(d.total, 10);
    expect(d.total).toBeCloseTo(gold.donChangePct, 10);
    expect(d.assetKrw + d.fxKrw + d.crossKrw).toBeCloseTo(d.totalKrw, 6); // KRW parts sum exactly once the cross term is included
    expect(d.body).toContain("합계");
    expect(d.headline).toBe("국제 금값 상승분을 환율 하락이 일부 상쇄했습니다");
    expect(d.formula).toContain("국제 금값 +0.80%");
    expect(d.formula).toContain("환율 -0.30%");
  });

  it("names the larger driver, or says nothing moved", () => {
    expect(goldDecomposition(makeGold("down", { fxChangePct: -0.1 })).headline).toBe("국제 금값 하락의 영향이 더 컸습니다");
    expect(goldDecomposition(makeGold("flat", { fxChangePct: 0.9 })).headline).toBe("원/달러 환율 상승의 영향이 더 컸습니다");
    expect(goldDecomposition(makeGold("up", { fxChangePct: -1.5 })).headline).toBe("환율 하락이 국제 금값 상승보다 크게 작용했습니다");
    expect(goldDecomposition(makeGold("flat", { fxChangePct: 0 })).headline).toBe("국제 금값과 환율 모두 큰 변동이 없었습니다");
  });
});

describe("goldPurityRows", () => {
  it("scales 18K / 14K by gold content", () => {
    const gold = makeGold("up");
    const rows = goldPurityRows(gold);
    expect(rows.map((r) => r.purity)).toEqual(["24K", "18K", "14K"]);
    expect(rows[0].intl).toBeCloseTo(gold.krwPerDon, 6);
    expect(rows[1].intl).toBeCloseTo(gold.krwPerDon * 0.75, 6);
    expect(rows[2].sellHigh).toBeCloseTo(gold.retail.sellHigh * 0.585, 6);
    for (const r of rows) expect(r.sellHigh).toBeLessThan(r.buyLow);
  });
});

describe("goldDrivers", () => {
  it("lists live values for the drivers that exist", () => {
    const rows = goldDrivers(inputOf("up"));
    expect(rows.map((r) => r.key)).toEqual(["dxy", "us10y", "vix", "corr"]);
    expect(rows[0].value).toBe("104.20");
    expect(rows[1].value).toBe("4.25%");
    expect(rows[2].note).toContain("20 미만");
    expect(goldDrivers({ gold: makeGold("up") })).toEqual([]);
  });

  it("describes the VIX level", () => {
    const high = goldDrivers({ gold: makeGold("up"), vix: quote("vix", "VIX", 34, 12, "pt") });
    expect(high[0].note).toContain("30 이상");
  });
});

describe("longGoldStats / thinHistory", () => {
  it("finds the period high and the drawdown from it", () => {
    const pts = series(2600, 1200, 2650, 0);
    pts[2000] = [pts[2000][0], 3000];
    const s = longGoldStats(pts)!;
    expect(s.high).toBe(3000);
    expect(s.fromHigh).toBeCloseTo((2650 / 3000 - 1) * 100, 6);
    expect(s.years).toBeGreaterThan(7);
    expect(s.ret5y).toBeDefined();
    expect(longGoldStats(null)).toBeNull();
    expect(longGoldStats(series(100, 1, 2))).toBeNull();
  });

  it("thins old points but keeps recent ones and the last point", () => {
    const pts = series(2600, 1200, 2650, 0);
    const thin = thinHistory(pts);
    expect(thin.length).toBeLessThan(pts.length * 0.6);
    expect(thin.at(-1)).toEqual(pts.at(-1));
    expect(thin.slice(-700)).toEqual(pts.slice(-700));
    expect(thinHistory([])).toEqual([]);
  });
});

describe("buildGoldContent", () => {
  for (const s of SCENARIOS) {
    it(`is complete and truthful when the market is ${s}`, () => {
      const input = inputOf(s);
      const view = buildGoldView(input);
      const c = buildGoldContent(input, view);
      expect(c.summary).toHaveLength(3);
      expect(c.impacts).toHaveLength(4);
      expect(c.faq.length).toBeGreaterThanOrEqual(5);
      expect(c.insights.length).toBeGreaterThanOrEqual(6);
      const text = allText(c);
      expect(text).not.toMatch(/undefined|NaN|Infinity|null/);
      for (const re of BANNED) expect(text).not.toMatch(re);

      const donText = `${Math.round(input.gold.krwPerDon).toLocaleString("ko-KR")}원`;
      expect(c.summary[0]).toContain(donText);
      expect(c.summary[2]).toContain("추정");
      expect(c.faq[0].a).toContain(`${DON_GRAMS}g`);
      expect(c.faq[1].a).toContain(donText);
      expect(c.faq[1].a).toContain("2026.12.07");

      if (s === "up") {
        expect(c.summary[0]).toContain("올랐습니다");
        expect(c.impacts[0].sentiment).toBe("positive"); // seller
        expect(c.impacts[1].sentiment).toBe("negative"); // buyer
        expect(c.impacts[0].title).toContain("높습니다");
      } else if (s === "down") {
        expect(c.summary[0]).toContain("내렸습니다");
        expect(c.impacts[0].sentiment).toBe("negative");
        expect(c.impacts[1].sentiment).toBe("positive");
        expect(c.impacts[1].title).toContain("덜 듭니다");
      } else {
        expect(c.summary[0]).toContain("거의 변동이 없습니다");
        expect(c.impacts[0].sentiment).toBe("neutral");
        expect(c.impacts[0].title).toContain("거의 같습니다");
      }
      // investor and FX cards never take a side
      expect(c.impacts[2].sentiment).toBe("neutral");
      expect(c.impacts[3].sentiment).toBe("neutral");
    });
  }

  it("works with gold data only (no drivers, no long history, no silver, no price history)", () => {
    const gold = makeGold("up", { withHistory: false, silver: false });
    const view = buildGoldView({ gold });
    expect(view.meter).toBeNull();
    expect(view.signal.enoughData).toBe(false);
    expect(view.long).toBeNull();
    expect(view.drivers).toEqual([]);
    const c = buildGoldContent({ gold }, view);
    expect(c.summary).toHaveLength(3);
    expect(c.insights).toHaveLength(1);
    expect(c.insights[0].kind).toBe("why");
    expect(c.impacts[0].sentiment).toBe("neutral");
    expect(allText(c)).not.toMatch(/undefined|NaN|Infinity/);
  });

  it("meta lead carries the latest price and date", () => {
    const gold = makeGold("down");
    const lead = goldMetaLead(gold);
    expect(lead).toContain("2026.12.07");
    expect(lead).toContain(`${Math.round(gold.krwPerDon).toLocaleString("ko-KR")}원`);
    expect(lead).toContain("추정");
  });
});

describe("금 투자 방법 비교", () => {
  it("covers the four methods with every column filled and a 기준일", () => {
    expect(GOLD_INVEST_METHODS.map((m) => m.key)).toEqual(["krx", "bar", "etf", "banking"]);
    for (const m of GOLD_INVEST_METHODS) {
      for (const v of [m.name, m.unit, m.cost, m.vat, m.tax, m.note]) expect(v.length).toBeGreaterThanOrEqual(2);
      for (const re of BANNED) expect(`${m.cost}${m.note}${m.tax}`).not.toMatch(re);
    }
    expect(GOLD_INVEST_AS_OF).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("M11 review fixes", () => {
  it("measures the distance from the long-run high with the live price, never above 0", () => {
    const long = series(2600, 1200, 2650, 0);
    const base = longGoldStats(long)!;
    const live = longGoldStats(long, base.high * 0.9)!;
    expect(live.fromHigh).toBeCloseTo(-10, 6);
    expect(longGoldStats(long, base.high * 1.05)!.fromHigh).toBe(0);
  });

  it("first summary line is a dated direct answer", () => {
    for (const s of SCENARIOS) {
      expect(buildGoldContent(inputOf(s)).summary[0]).toMatch(/^\d{4}\.\d{2}\.\d{2} 기준 순금 1돈\(3\.75g\)의 국제시세 환산가는 [\d,]+원/);
    }
  });
});
