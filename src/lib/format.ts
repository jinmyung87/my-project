/**
 * All number / currency / date formatting lives here so every page speaks the same "Korean finance" language.
 * Pure functions, safe in Server and Client Components (they never read the clock).
 */
import type { Tone } from "./types";

const EPS = 1e-9;

export function isNum(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** Grouped number with fixed decimals: 1234.5 → "1,234.50" (digits=2) */
export function fmtNum(n: number | null | undefined, digits = 0): string {
  if (!isNum(n)) return "-";
  return n.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Significant-digit formatting for tiny prices: 0.04890104 → "0.04890" (sig=4) */
export function fmtSig(n: number, sig = 4): string {
  if (!isNum(n)) return "-";
  if (n === 0) return "0";
  const abs = Math.abs(n);
  const digits = Math.min(10, Math.max(0, sig - Math.floor(Math.log10(abs)) - 1));
  return n.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Adaptive decimals for prices in a given currency. */
export function priceDigits(n: number, currency: string): number {
  const abs = Math.abs(n);
  if (currency === "KRW") {
    if (abs >= 100) return 0;
    if (abs >= 1) return 2;
    return -1; // use significant digits
  }
  if (currency === "%") return 2;
  if (abs >= 1) return 2;
  return -1;
}

/** Price without currency symbol, adaptive decimals. */
export function fmtPrice(n: number | null | undefined, currency = "KRW"): string {
  if (!isNum(n)) return "-";
  const d = priceDigits(n, currency);
  return d < 0 ? fmtSig(n, 4) : fmtNum(n, d);
}

/** "63,408,000원" */
export function fmtKrw(n: number | null | undefined): string {
  if (!isNum(n)) return "-";
  return `${fmtPrice(n, "KRW")}원`;
}

/** "$46,490.00" / "$0.04890" */
export function fmtUsd(n: number | null | undefined): string {
  if (!isNum(n)) return "-";
  const s = fmtPrice(Math.abs(n), "USD");
  return `${n < 0 ? "-" : ""}$${s}`;
}

/** Format with the right symbol for the currency code. */
export function fmtMoney(n: number | null | undefined, currency: string): string {
  if (!isNum(n)) return "-";
  switch (currency) {
    case "KRW":
      return fmtKrw(n);
    case "USD":
      return fmtUsd(n);
    case "pt":
      return fmtNum(n, 2);
    case "%":
      return `${fmtNum(n, 2)}%`;
    default:
      return `${fmtPrice(n, currency)} ${currency}`;
  }
}

function trimZeros(s: string): string {
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/**
 * Korean large-number units. 1.2345e15 → "1,234.5조", 3.484e11 → "3,484억", 6.34e7 → "6,340만".
 * `digits` applies to 조/경 (억 and 만 are shown as integers).
 */
export function fmtKoUnit(n: number | null | undefined, digits = 1): string {
  if (!isNum(n)) return "-";
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const p = 10 ** digits;
  // Pick the unit AFTER rounding, so a value that rounds up to 10,000 of one unit moves to the next
  // (99,995,000 → "1억" not "10,000만"; 999,950,000,000 → "1조"; 9.99996e15 → "1경").
  if (Math.round((abs / 1e12) * p) / p >= 1e4) return `${sign}${trimZeros(fmtNum(abs / 1e16, digits))}경`;
  if (Math.round(abs / 1e8) >= 1e4) return `${sign}${trimZeros(fmtNum(abs / 1e12, digits))}조`;
  if (Math.round(abs / 1e4) >= 1e4) return `${sign}${fmtNum(Math.round(abs / 1e8))}억`;
  if (Math.round(abs) >= 1e4) return `${sign}${fmtNum(Math.round(abs / 1e4))}만`;
  return `${sign}${fmtNum(abs)}`;
}

/** "1,234.5조원" — for market caps / volumes in KRW */
export function fmtKrwUnit(n: number | null | undefined, digits = 1): string {
  return isNum(n) ? `${fmtKoUnit(n, digits)}원` : "-";
}

/** "9,354억 달러" / "1.7조 달러" — USD in Korean units */
export function fmtUsdUnit(n: number | null | undefined, digits = 1): string {
  return isNum(n) ? `${fmtKoUnit(n, digits)} 달러` : "-";
}

/** "+4.01%" (sign defaults to true) */
export function fmtPct(n: number | null | undefined, digits = 2, sign = true): string {
  if (!isNum(n)) return "-";
  const v = Math.abs(n) < 0.5 * 10 ** -digits ? 0 : n;
  const s = fmtNum(Math.abs(v), digits);
  if (!sign) return `${v < 0 ? "-" : ""}${s}%`;
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${s}%`;
}

/** "+1,791.78" / "-0.26" with adaptive decimals for the currency. */
export function fmtSigned(n: number | null | undefined, currency = "KRW"): string {
  if (!isNum(n)) return "-";
  const s = fmtPrice(Math.abs(n), currency);
  return `${n > EPS ? "+" : n < -EPS ? "-" : ""}${s}`;
}

/** Korean market convention: up=red, down=blue. */
export function toneOf(n: number | null | undefined, eps = 0.005): Tone {
  if (!isNum(n)) return "flat";
  if (n > eps) return "up";
  if (n < -eps) return "down";
  return "flat";
}

export function arrowOf(n: number | null | undefined): string {
  const t = toneOf(n);
  return t === "up" ? "▲" : t === "down" ? "▼" : "−";
}

/** Tailwind text color class for a tone. */
export function toneClass(t: Tone): string {
  return t === "up" ? "text-up" : t === "down" ? "text-down" : "text-muted";
}

/* ───────────────────────────── Dates (KST) ───────────────────────────── */

const KST = "Asia/Seoul";
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function kstParts(unixSec: number) {
  const d = new Date(unixSec * 1000);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: KST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    y: get("year"),
    m: get("month"),
    d: get("day"),
    hh: get("hour"),
    mm: get("minute"),
    wd: WEEKDAYS[wdMap[get("weekday")] ?? 0],
  };
}

/** "2026-12-07" (KST) — use as a stable date key */
export function kstDateKey(unixSec: number): string {
  const p = kstParts(unixSec);
  return `${p.y}-${p.m}-${p.d}`;
}

/** "2026.12.07" */
export function fmtKstDate(unixSec: number | null | undefined): string {
  if (!isNum(unixSec)) return "-";
  const p = kstParts(unixSec);
  return `${p.y}.${p.m}.${p.d}`;
}

/** "12월 7일(월)" */
export function fmtKstDay(unixSec: number | null | undefined): string {
  if (!isNum(unixSec)) return "-";
  const p = kstParts(unixSec);
  return `${Number(p.m)}월 ${Number(p.d)}일(${p.wd})`;
}

/** "12월 7일(월) 02:46" */
export function fmtKstDateTime(unixSec: number | null | undefined): string {
  if (!isNum(unixSec)) return "-";
  const p = kstParts(unixSec);
  return `${Number(p.m)}월 ${Number(p.d)}일(${p.wd}) ${p.hh}:${p.mm}`;
}

/** "02:46" */
export function fmtKstTime(unixSec: number | null | undefined): string {
  if (!isNum(unixSec)) return "-";
  const p = kstParts(unixSec);
  return `${p.hh}:${p.mm}`;
}

/** Short axis label "12/07" */
export function fmtKstMonthDay(unixSec: number): string {
  const p = kstParts(unixSec);
  return `${Number(p.m)}/${Number(p.d)}`;
}

/** ISO string for <time dateTime> and JSON-LD */
export function isoOf(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString();
}
