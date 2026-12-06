import { describe, expect, it } from "vitest";
import {
  arrowOf,
  fmtKoUnit,
  fmtKrw,
  fmtKrwUnit,
  fmtKstDate,
  fmtKstDateTime,
  fmtKstDay,
  fmtKstMonthDay,
  fmtKstTime,
  fmtMoney,
  fmtNum,
  fmtPct,
  fmtUsd,
  fmtUsdUnit,
  isoOf,
  kstDateKey,
  toneClass,
  toneOf,
} from "../format";

describe("fmtKoUnit (조/억/만)", () => {
  it("leaves numbers below 1만 as grouped integers", () => {
    expect(fmtKoUnit(0)).toBe("0");
    expect(fmtKoUnit(9999)).toBe("9,999");
  });

  it("switches units exactly at 1만 / 1억 / 1조 / 1경", () => {
    expect(fmtKoUnit(1e4)).toBe("1만");
    expect(fmtKoUnit(1e8)).toBe("1억");
    expect(fmtKoUnit(1e12)).toBe("1조");
    expect(fmtKoUnit(1e16)).toBe("1경");
  });

  it("shows 만/억 as rounded integers and 조 with `digits` decimals (trailing zeros trimmed)", () => {
    expect(fmtKoUnit(63_400_000)).toBe("6,340만");
    expect(fmtKoUnit(99_994_999)).toBe("9,999만");
    expect(fmtKoUnit(348_400_000_000)).toBe("3,484억");
    expect(fmtKoUnit(999_949_999_999)).toBe("9,999억");
    expect(fmtKoUnit(1.2345e15)).toBe("1,234.5조");
    expect(fmtKoUnit(1.5e12)).toBe("1.5조");
    expect(fmtKoUnit(2e12)).toBe("2조");
    expect(fmtKoUnit(1.2345e15, 2)).toBe("1,234.5조"); // 1,234.50 → trailing zero trimmed
    expect(fmtKoUnit(1.23456e15, 2)).toBe("1,234.56조");
  });

  it("keeps the sign and handles invalid input", () => {
    expect(fmtKoUnit(-63_400_000)).toBe("-6,340만");
    expect(fmtKoUnit(-1.5e12)).toBe("-1.5조");
    expect(fmtKoUnit(Number.NaN)).toBe("-");
    expect(fmtKoUnit(undefined)).toBe("-");
    expect(fmtKoUnit(null)).toBe("-");
  });

  it("carries rounding into the next unit", () => {
    expect(fmtKoUnit(99_995_000)).toBe("1억");
    expect(fmtKoUnit(99_994_999)).toBe("9,999만");
    expect(fmtKoUnit(999_950_000_000)).toBe("1조");
    expect(fmtKoUnit(9.99996e15)).toBe("1경");
    expect(fmtKoUnit(9_999.6)).toBe("1만");
    expect(fmtKoUnit(-99_995_000)).toBe("-1억");
  });

  it("composes into KRW/USD unit helpers", () => {
    expect(fmtKrwUnit(1.2345e15)).toBe("1,234.5조원");
    expect(fmtUsdUnit(9.354e11)).toBe("9,354억 달러");
    expect(fmtKrwUnit(undefined)).toBe("-");
  });
});

describe("fmtPct", () => {
  it("adds + / - signs and rounds to `digits`", () => {
    expect(fmtPct(1.234)).toBe("+1.23%");
    expect(fmtPct(-1.234)).toBe("-1.23%");
    expect(fmtPct(2.345, 1)).toBe("+2.3%");
    expect(fmtPct(-12.345, 1)).toBe("-12.3%");
    expect(fmtPct(5, 0)).toBe("+5%");
    expect(fmtPct(1234.5, 1)).toBe("+1,234.5%");
  });

  it("never shows a sign for values that round to zero (no '-0.00%')", () => {
    expect(fmtPct(0)).toBe("0.00%");
    expect(fmtPct(0.004)).toBe("0.00%");
    expect(fmtPct(-0.004)).toBe("0.00%");
    expect(fmtPct(-0.04, 1)).toBe("0.0%");
    expect(fmtPct(0.005)).toBe("+0.01%");
    expect(fmtPct(-0.006)).toBe("-0.01%");
  });

  it("omits the + sign when sign=false but keeps the minus", () => {
    expect(fmtPct(3.2, 1, false)).toBe("3.2%");
    expect(fmtPct(-3.2, 1, false)).toBe("-3.2%");
  });

  it("returns '-' for invalid input", () => {
    expect(fmtPct(Number.NaN)).toBe("-");
    expect(fmtPct(Number.POSITIVE_INFINITY)).toBe("-");
    expect(fmtPct(undefined)).toBe("-");
  });
});

describe("fmtKrw / fmtUsd / fmtMoney", () => {
  it("formats KRW: integers from 100원, 2 decimals below, significant digits under 1원", () => {
    expect(fmtKrw(63_408_000)).toBe("63,408,000원");
    expect(fmtKrw(1234.56)).toBe("1,235원");
    expect(fmtKrw(100)).toBe("100원");
    expect(fmtKrw(99.5)).toBe("99.50원");
    expect(fmtKrw(12.3456)).toBe("12.35원");
    expect(fmtKrw(0.0489)).toBe("0.04890원");
    expect(fmtKrw(-1500)).toBe("-1,500원");
    expect(fmtKrw(undefined)).toBe("-");
  });

  it("formats USD with 2 decimals, significant digits under $1, sign before the symbol", () => {
    expect(fmtUsd(46_490)).toBe("$46,490.00");
    expect(fmtUsd(1)).toBe("$1.00");
    expect(fmtUsd(1.5e12)).toBe("$1,500,000,000,000.00");
    expect(fmtUsd(0.0489)).toBe("$0.04890");
    expect(fmtUsd(0.999)).toBe("$0.9990");
    expect(fmtUsd(-12.5)).toBe("-$12.50");
    expect(fmtUsd(null)).toBe("-");
  });

  it("picks the right style per currency", () => {
    expect(fmtMoney(1500, "KRW")).toBe("1,500원");
    expect(fmtMoney(3783.3, "USD")).toBe("$3,783.30");
    expect(fmtMoney(1234.5, "pt")).toBe("1,234.50");
    expect(fmtMoney(4.123, "%")).toBe("4.12%");
    expect(fmtMoney(150.5, "JPY")).toBe("150.50 JPY");
    expect(fmtMoney(undefined, "KRW")).toBe("-");
  });

  it("groups digits with fixed decimals", () => {
    expect(fmtNum(1234.5, 2)).toBe("1,234.50");
    expect(fmtNum(1234.5)).toBe("1,235");
    expect(fmtNum(undefined)).toBe("-");
  });
});

describe("tone helpers (상승=red, 하락=blue)", () => {
  it("treats tiny moves as flat", () => {
    expect(toneOf(0.004)).toBe("flat");
    expect(toneOf(0.01)).toBe("up");
    expect(toneOf(-0.01)).toBe("down");
    expect(toneOf(undefined)).toBe("flat");
  });

  it("maps tones to classes and arrows", () => {
    expect(toneClass("up")).toBe("text-up");
    expect(toneClass("down")).toBe("text-down");
    expect(toneClass("flat")).toBe("text-muted");
    expect(arrowOf(1)).toBe("▲");
    expect(arrowOf(-1)).toBe("▼");
    expect(arrowOf(0)).toBe("−");
  });
});

describe("KST date helpers", () => {
  // 2026-12-06T18:06:55Z = 2026-12-07 (월) 03:06:55 KST
  const t = Date.UTC(2026, 11, 6, 18, 6, 55) / 1000;

  it("formats a fixed timestamp in Asia/Seoul regardless of the host time zone", () => {
    expect(kstDateKey(t)).toBe("2026-12-07");
    expect(fmtKstDate(t)).toBe("2026.12.07");
    expect(fmtKstDay(t)).toBe("12월 7일(월)");
    expect(fmtKstDateTime(t)).toBe("12월 7일(월) 03:06");
    expect(fmtKstTime(t)).toBe("03:06");
    expect(fmtKstMonthDay(t)).toBe("12/7");
    expect(isoOf(t)).toBe("2026-12-06T18:06:55.000Z");
  });

  it("rolls the KST date over at 15:00 UTC and prints midnight as 00:00", () => {
    const before = Date.UTC(2026, 11, 6, 14, 59, 59) / 1000;
    const midnight = Date.UTC(2026, 11, 6, 15, 0, 0) / 1000;
    expect(kstDateKey(before)).toBe("2026-12-06");
    expect(fmtKstDateTime(before)).toBe("12월 6일(일) 23:59");
    expect(kstDateKey(midnight)).toBe("2026-12-07");
    expect(fmtKstTime(midnight)).toBe("00:00");
  });

  it("zero-pads month/day in keys but not in Korean day labels", () => {
    const newYear = Date.UTC(2026, 0, 1, 0, 0, 0) / 1000; // 09:00 KST, Thursday
    expect(kstDateKey(newYear)).toBe("2026-01-01");
    expect(fmtKstDay(newYear)).toBe("1월 1일(목)");
    expect(fmtKstMonthDay(newYear)).toBe("1/1");
  });

  it("returns '-' for invalid timestamps", () => {
    expect(fmtKstDate(undefined)).toBe("-");
    expect(fmtKstDateTime(Number.NaN)).toBe("-");
    expect(fmtKstTime(null)).toBe("-");
  });
});
