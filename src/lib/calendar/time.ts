/**
 * Time-zone helpers for the economic calendar. Pure functions (no clock reads), safe on server and client.
 *
 * US Eastern Time follows the US DST rule (Energy Policy Act of 2005, in force since 2007):
 * daylight time (EDT, UTC−4) starts on the second Sunday of March at 02:00 local time and ends on the
 * first Sunday of November at 02:00 local time; the rest of the year is EST (UTC−5).
 * Korea (KST) is UTC+9 all year (no DST).
 */

const DAY = 86_400;
const KST_OFFSET_H = 9;

/** "2026-03-08" → [2026, 3, 8] */
export function parseDateKey(key: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) throw new Error(`invalid date key: ${key}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** [y, m, d] → "YYYY-MM-DD" */
export function dateKeyOf(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Day of month of the n-th given weekday (0=Sun) in a month. */
function nthWeekday(year: number, month: number, weekday: number, n: number): number {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}

/** US DST period for a year as date keys: [start (2nd Sun of March), end (1st Sun of November)]. */
export function usDstRange(year: number): { start: string; end: string } {
  return { start: dateKeyOf(year, 3, nthWeekday(year, 3, 0, 2)), end: dateKeyOf(year, 11, nthWeekday(year, 11, 0, 1)) };
}

/**
 * Whether a US Eastern *wall-clock* time is daylight time.
 * The 01:00–02:00 hour on the November switch day is ambiguous; it is treated as EDT (first occurrence).
 * The non-existent 02:00–03:00 hour in March is treated as EDT.
 */
export function isUsEasternDst(dateKey: string, hhmm = "12:00"): boolean {
  const [y] = parseDateKey(dateKey);
  const { start, end } = usDstRange(y);
  const minutes = toMinutes(hhmm);
  if (dateKey < start || dateKey > end) return false;
  if (dateKey === start) return minutes >= 120;
  if (dateKey === end) return minutes < 120;
  return true;
}

function toMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) throw new Error(`invalid time: ${hhmm}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** UTC offset in hours of US Eastern time at a wall-clock moment: −4 (EDT) or −5 (EST). */
export function usEasternOffset(dateKey: string, hhmm = "12:00"): number {
  return isUsEasternDst(dateKey, hhmm) ? -4 : -5;
}

/** Unix seconds of a wall-clock time in a zone with a fixed UTC offset (hours). */
export function wallToUnix(dateKey: string, hhmm: string, offsetHours: number): number {
  const [y, mo, d] = parseDateKey(dateKey);
  const minutes = toMinutes(hhmm);
  return Date.UTC(y, mo - 1, d) / 1000 + minutes * 60 - offsetHours * 3600;
}

/** US Eastern wall-clock time → unix seconds (DST-aware). */
export function etToUnix(dateKey: string, hhmm: string): number {
  return wallToUnix(dateKey, hhmm, usEasternOffset(dateKey, hhmm));
}

/** KST wall-clock time → unix seconds. */
export function kstToUnix(dateKey: string, hhmm: string): number {
  return wallToUnix(dateKey, hhmm, KST_OFFSET_H);
}

/** Unix seconds → KST { dateKey, hhmm, weekday (0=Sun) } without Intl (works the same everywhere). */
export function kstWall(unixSec: number): { dateKey: string; hhmm: string; weekday: number } {
  const shifted = unixSec + KST_OFFSET_H * 3600;
  const d = new Date(shifted * 1000);
  return {
    dateKey: dateKeyOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()),
    hhmm: `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`,
    weekday: d.getUTCDay(),
  };
}

/** US Eastern wall time → KST wall time (DST-aware). */
export function etToKst(dateKey: string, hhmm: string): { dateKey: string; hhmm: string; weekday: number } {
  return kstWall(etToUnix(dateKey, hhmm));
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "2026-12-10" → 4 (Thu) */
export function weekdayOf(dateKey: string): number {
  const [y, m, d] = parseDateKey(dateKey);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "2026-12-10" → "12월 10일(목)" */
export function fmtDateKeyKo(dateKey: string, withYear = false): string {
  const [y, m, d] = parseDateKey(dateKey);
  return `${withYear ? `${y}년 ` : ""}${m}월 ${d}일(${WEEKDAYS[weekdayOf(dateKey)]})`;
}

/** Add days to a date key. */
export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = parseDateKey(dateKey);
  const t = new Date(Date.UTC(y, m - 1, d) + days * DAY * 1000);
  return dateKeyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** "2일 3시간" / "5시간 12분" / "12분" — remaining time in Korean (for countdowns). */
export function fmtCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / DAY);
  const h = Math.floor((s % DAY) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return h > 0 ? `${d}일 ${h}시간` : `${d}일`;
  if (h > 0) return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  return `${Math.max(1, m)}분`;
}
