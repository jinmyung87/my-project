import { describe, expect, it } from "vitest";
import { CURRENCIES } from "../../../data/universe";
import {
  breadthSentence,
  buildCurrencyContent,
  buildCurrencyView,
  buildFxContent,
  buildFxHubView,
  computeRangeMeter,
  currencyH1,
  currencyProfile,
  decomposeCross,
  decomposeUsdKrw,
  dirOf,
  fmtFx,
  fxMetaLead,
  josa,
  moveSentence,
  periodChanges,
  zoneOf,
} from "../fx";
import { BANNED, T_END, allText, fxRate, makeFx, series, type Scenario } from "./gold-fx.fixtures";

const SCENARIOS: Scenario[] = ["up", "down", "flat"];

describe("wording helpers", () => {
  it("josa picks the particle by final consonant", () => {
    expect(josa("엔화", "은/는")).toBe("엔화는");
    expect(josa("금값", "이/가")).toBe("금값이");
    expect(josa("파운드", "을/를")).toBe("파운드를");
    expect(josa("100엔", "은/는")).toBe("100엔은");
    expect(josa("1유로", "은/는")).toBe("1유로는");
    expect(josa("달러", "으로/로")).toBe("달러로");
    expect(josa("위안", "으로/로")).toBe("위안으로");
    expect(josa("베트남 동", "으로/로")).toBe("베트남 동으로");
  });

  it("describes up / down / flat moves", () => {
    expect(moveSentence(0.354)).toBe("0.35% 올랐습니다");
    expect(moveSentence(-1.2)).toBe("1.20% 내렸습니다");
    expect(moveSentence(0.01)).toBe("거의 변동이 없습니다");
    expect(moveSentence(undefined)).toBe("거의 변동이 없습니다");
    expect([dirOf(0.2), dirOf(-0.2), dirOf(0.04), dirOf(null)]).toEqual(["up", "down", "flat", "flat"]);
  });
});

describe("currency profiles", () => {
  it("covers every currency in the universe with an H1 that contains '환율'", () => {
    const h1s = CURRENCIES.map((c) => currencyH1(c));
    expect(new Set(h1s).size).toBe(CURRENCIES.length);
    for (const c of CURRENCIES) {
      const p = currencyProfile(c);
      expect(p.short.length).toBeGreaterThan(0);
      expect(p.background.length).toBeGreaterThan(20);
      expect(currencyH1(c)).toContain("환율");
      expect(p.travelKrw).toBeGreaterThan(0);
    }
    expect(currencyH1(CURRENCIES.find((c) => c.code === "JPY")!)).toBe("오늘 엔화 환율 (100엔)");
    expect(currencyH1(CURRENCIES.find((c) => c.code === "EUR")!)).toBe("오늘 유로 환율");
  });

  it("formats foreign amounts with the right unit and decimals", () => {
    const def = (code: string) => CURRENCIES.find((c) => c.code === code)!;
    expect(fmtFx(689.5, def("USD"))).toBe("$689.50");
    expect(fmtFx(52300.4, def("JPY"))).toBe("52,300엔");
    expect(fmtFx(612.3, def("EUR"))).toBe("612.30유로");
    expect(fmtFx(undefined, def("EUR"))).toBe("-");
  });
});

describe("computeRangeMeter", () => {
  it("returns null without enough history", () => {
    expect(computeRangeMeter(undefined)).toBeNull();
    expect(computeRangeMeter(series(30, 100, 110))).toBeNull();
  });

  it("places a rising series at the top and a falling one at the bottom", () => {
    const top = computeRangeMeter(series(300, 1000, 1400, 0))!;
    expect(top.position).toBeCloseTo(100, 5);
    expect(top.zone).toBe("top");
    expect(top.headline).toBe("최근 1년 최고치 — 1년 중 비싼 편");
    expect(top.high).toBe(1400);

    const bottom = computeRangeMeter(series(300, 1400, 1000, 0))!;
    expect(bottom.position).toBeCloseTo(0, 5);
    expect(bottom.headline).toBe("최근 1년 최저치 — 1년 중 싼 편");
  });

  it("describes an upper-range position like '상단 18%'", () => {
    // 0..100 ramp, then settle at 82
    const pts = series(200, 0.0001, 100, 0);
    pts.push([T_END + 86400, 82]);
    const m = computeRangeMeter(pts)!;
    expect(Math.round(m.position)).toBe(82);
    expect(m.band).toBe("상단 18%");
    expect(m.headline).toBe("최근 1년 범위 중 상단 18% 위치 — 1년 중 비싼 편");
    expect(m.detail).toContain("82%");
  });

  it("uses only the last 365 days", () => {
    const old = series(800, 5000, 1000, 0); // very high values more than a year ago
    const m = computeRangeMeter(old)!;
    expect(m.high).toBeLessThan(3000);
    expect(m.samples).toBeLessThanOrEqual(366);
  });

  it("maps positions to zones", () => {
    expect([zoneOf(95), zoneOf(70), zoneOf(50), zoneOf(30), zoneOf(5)]).toEqual(["top", "upper", "middle", "lower", "bottom"]);
  });
});

describe("decompositions", () => {
  it("splits USD/KRW into dollar and won parts that add up", () => {
    const d = decomposeUsdKrw(0.8, 0.3)!;
    expect(d.dollar + d.won).toBeCloseTo(d.total, 10);
    expect(d.dominant).toBe("won");
    expect(d.headline).toContain("원화 고유의 약세");
    expect(decomposeUsdKrw(0.8, 0.6)!.dominant).toBe("dollar");
    expect(decomposeUsdKrw(-0.2, 0.5)!.dominant).toBe("offset");
    expect(decomposeUsdKrw(0, 0.01)!.dominant).toBe("flat");
    expect(decomposeUsdKrw(0.5, undefined)).toBeNull();
    expect(decomposeUsdKrw(undefined, 0.5)).toBeNull();
  });

  it("splits a cross rate into currency-vs-dollar and USD/KRW parts", () => {
    const usd = fxRate("USD", 1400, 0.5);
    const jpy = fxRate("JPY", 930, 1.2);
    const d = decomposeCross(jpy, usd)!;
    expect(d.cross + d.usd + d.inter).toBeCloseTo(1.2, 8);
    expect(d.headline).toContain("엔화 자체의 강세");
    expect(decomposeCross(usd, usd)).toBeNull();
    // opposite directions
    expect(decomposeCross(fxRate("JPY", 930, 0.1), fxRate("USD", 1400, 0.6))!.headline).toContain("상쇄");
    // both flat
    expect(decomposeCross(fxRate("JPY", 930, 0), fxRate("USD", 1400, 0))!.headline).toContain("큰 변동이 없었습니다");
  });
});

describe("periodChanges", () => {
  it("returns only the horizons the history covers", () => {
    expect(periodChanges(undefined)).toEqual({});
    const short = periodChanges(series(40, 100, 110, 0));
    expect(short.d7).toBeDefined();
    expect(short.d30).toBeDefined();
    expect(short.d90).toBeUndefined();
    expect(short.d365).toBeUndefined();
    const long = periodChanges(series(400, 100, 110, 0));
    expect(long.d365).toBeGreaterThan(0);
  });
});

describe("buildFxContent (/exchange)", () => {
  for (const s of SCENARIOS) {
    it(`is complete and truthful when the market is ${s}`, () => {
      const fx = makeFx(s);
      const c = buildFxContent(fx);
      expect(c.summary).toHaveLength(3);
      expect(c.impacts).toHaveLength(5);
      expect(c.faq.length).toBeGreaterThanOrEqual(5);
      expect(c.insights.length).toBeGreaterThanOrEqual(4);
      const text = allText(c);
      expect(text).not.toMatch(/undefined|NaN|Infinity|null/);
      for (const re of BANNED) expect(text).not.toMatch(re);
      // live numbers
      expect(c.summary[0]).toContain("1,400.00원");
      expect(c.faq[0].a).toContain("1,400.00원");
      expect(c.faq[0].a).toContain("2026.12.07");
      if (s === "up") {
        expect(c.summary[0]).toContain("올랐습니다");
        expect(c.summary[2]).toContain("적습니다");
        expect(c.impacts[0].sentiment).toBe("negative"); // traveller gets fewer dollars
        expect(c.impacts[4].sentiment).toBe("positive"); // dollar holder
      } else if (s === "down") {
        expect(c.summary[0]).toContain("내렸습니다");
        expect(c.summary[2]).toContain("많습니다");
        expect(c.impacts[0].sentiment).toBe("positive");
        expect(c.impacts[4].sentiment).toBe("negative");
      } else {
        expect(c.summary[0]).toContain("거의 변동이 없습니다");
        expect(c.summary[2]).toContain("거의 같습니다");
        expect(c.impacts.every((i) => i.sentiment === "neutral")).toBe(true);
        expect(text).not.toMatch(/올랐습니다|내렸습니다/);
      }
    });
  }

  it("survives missing dollar index, yields and histories", () => {
    const fx = makeFx("up", { dxyChangePct: null, withHistory: false });
    fx.us10y = undefined;
    const view = buildFxHubView(fx);
    expect(view.usdSplit).toBeNull();
    expect(view.meter).toBeNull();
    expect(view.signal.enoughData).toBe(false);
    const c = buildFxContent(fx, view);
    expect(c.summary).toHaveLength(3);
    expect(c.faq).toHaveLength(5);
    expect(allText(c)).not.toMatch(/undefined|NaN|Infinity/);
    expect(c.impacts[0].sentiment).toBe("neutral");
  });

  it("puts the latest numbers in the meta description", () => {
    const fx = makeFx("up");
    const lead = fxMetaLead(fx.usd, T_END);
    expect(lead).toContain("2026.12.07");
    expect(lead).toContain("1,400.00원");
    expect(lead).toContain("+0.80%");
  });
});

describe("buildCurrencyContent (/exchange/[currency])", () => {
  for (const s of SCENARIOS) {
    for (const code of ["USD", "JPY", "EUR", "THB"]) {
      it(`${code} content is complete when the market is ${s}`, () => {
        const fx = makeFx(s);
        const rate = fx.rates.find((r) => r.code === code)!;
        const view = buildCurrencyView(fx, rate);
        const c = buildCurrencyContent(fx, rate, view);
        expect(c.summary).toHaveLength(3);
        expect(c.impacts).toHaveLength(4);
        expect(c.faq).toHaveLength(5);
        expect(c.insights.length).toBeGreaterThanOrEqual(4);
        const text = allText(c);
        expect(text).not.toMatch(/undefined|NaN|Infinity|null/);
        for (const re of BANNED) expect(text).not.toMatch(re);
        expect(c.summary[0]).toContain(view.profile.short);
        expect(view.meter).not.toBeNull();
        if (code !== "USD") {
          expect(view.cross).not.toBeNull();
          expect(view.perUsd).toBeGreaterThan(0);
        } else {
          expect(view.usdSplit).not.toBeNull();
        }
        if (s === "flat") expect(c.summary[0]).toContain("거의 변동이 없습니다");
      });
    }
  }

  it("JPY travel impact uses the 100-yen unit and a 50만원 budget", () => {
    const fx = makeFx("down");
    const jpy = fx.rates.find((r) => r.code === "JPY")!;
    const c = buildCurrencyContent(fx, jpy);
    const travel = c.impacts[0];
    expect(travel.audience).toBe("일본 여행·환전 예정이라면");
    // 500,000 / (930 × 1.0175) × 100 ≈ 52,839엔
    expect(travel.title).toContain("50만원 환전 시 약 52,839엔");
    expect(travel.title).toContain("많이 받습니다");
    expect(travel.sentiment).toBe("positive");
    expect(c.faq[1].q).toBe("50만원으로 엔화를 얼마나 환전할 수 있나요?");
  });

  it("handles a currency without history (daily fallback feed)", () => {
    const fx = makeFx("up");
    const vnd = fx.rates.find((r) => r.code === "VND")!;
    const view = buildCurrencyView(fx, vnd);
    expect(view.meter).toBeNull();
    expect(view.signal.enoughData).toBe(false);
    expect(view.corr).toBeUndefined();
    const c = buildCurrencyContent(fx, vnd, view);
    expect(c.summary).toHaveLength(3);
    expect(c.impacts.every((i) => i.sentiment === "neutral")).toBe(true);
    expect(c.faq[3].a).toContain("계산할 수 없습니다");
    expect(allText(c)).not.toMatch(/undefined|NaN|Infinity/);
    expect(c.summary[0]).toContain("100동당 5.31원");
    expect(c.summary[0]).toContain("제공되지 않습니다");
    expect(c.summary[0]).not.toContain("변동이 없습니다");
    expect(c.faq[0].a).not.toContain("변동이 없습니다");
  });

  it("remittance-focused currencies lead with the remittance card", () => {
    const fx = makeFx("up");
    fx.rates.push(fxRate("GBP", 1850, 0.4, series(300, 1700, 1850)));
    const gbp = fx.rates.find((r) => r.code === "GBP")!;
    const c = buildCurrencyContent(fx, gbp);
    expect(c.impacts[0].audience).toBe("영국 유학·해외 송금");
  });
});

describe("M11 review fixes", () => {
  it("periodChanges falls back to the first point when a 1-year feed starts just short of 365 days", () => {
    const pc = periodChanges(series(362, 100, 120, 0));
    expect(pc.d365).toBeCloseTo(20, 6);
    // not enough coverage → still undefined
    expect(periodChanges(series(300, 100, 120, 0)).d365).toBeUndefined();
  });

  it("range meter at the 1-year low/high describes the extreme instead of '0% 지점'", () => {
    const low = computeRangeMeter(series(300, 1500, 1300, 0))!;
    expect(low.band).toBe("최저치");
    expect(low.detail).toContain("가장 낮습니다");
    expect(low.detail).not.toContain("0% 지점");
    const high = computeRangeMeter(series(300, 1300, 1500, 0))!;
    expect(high.band).toBe("최고치");
    expect(high.detail).toContain("가장 높습니다");
  });

  it("breadth sentence does not call a flat-vs-down day '엇갈려'", () => {
    expect(breadthSentence(0.01, -0.71)).toContain("원화가 대체로 강했던");
    expect(breadthSentence(0.6, -0.02)).toContain("원화가 대체로 약했던");
    expect(breadthSentence(0.6, 0.2)).toContain("모든 통화가 원화 대비 올라");
    expect(breadthSentence(-0.1, -0.7)).toContain("모든 통화가 원화 대비 내려");
    expect(breadthSentence(0.4, -0.4)).toContain("엇갈려");
    expect(breadthSentence(0.01, -0.01)).toContain("거의 움직이지 않은");
  });

  it("USD page differs from the /exchange hub: own H1 and FAQ questions, dated first summary line", () => {
    const fx = makeFx("down");
    const usdDef = CURRENCIES.find((c) => c.code === "USD")!;
    expect(currencyH1(usdDef)).toBe("달러 환전·환산표 (미국 달러 환율)");
    const hub = buildFxContent(fx);
    const usd = buildCurrencyContent(fx, fx.usd);
    const hubQs = new Set(hub.faq.map((f) => f.q));
    expect(usd.faq.filter((f) => hubQs.has(f.q))).toEqual([]);
    expect(usd.faq[0].q).toBe("100달러는 한국 돈으로 얼마인가요?");
    expect(usd.faq[0].a).toContain(`${Math.round(100 * fx.usd.price).toLocaleString("ko-KR")}원`);
    expect(hub.summary[0]).toMatch(/^\d{4}\.\d{2}\.\d{2} 기준 원\/달러 환율/);
    expect(usd.summary[0]).toMatch(/^\d{4}\.\d{2}\.\d{2} 기준 달러 매매기준율/);
  });

  it("every currency background is unique and carries the 기준일 note", () => {
    const fx = makeFx("up");
    const backgrounds = CURRENCIES.map((c) => currencyProfile(c).background);
    expect(new Set(backgrounds).size).toBe(CURRENCIES.length);
    const jpy = fx.rates.find((r) => r.code === "JPY")!;
    expect(allText(buildCurrencyContent(fx, jpy))).toContain("기준 일반 정보");
  });
});
