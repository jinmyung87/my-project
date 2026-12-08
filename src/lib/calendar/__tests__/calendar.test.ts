import { describe, expect, it } from "vitest";
import {
  BOK_MEETINGS,
  CPI_RELEASES,
  FOMC_MEETINGS,
  JOBS_RELEASES,
  KRX_HOLIDAYS,
  NYSE_EARLY_CLOSES,
  NYSE_HOLIDAYS,
  PPI_RELEASES,
  SOURCES,
} from "../events";
import { CALENDAR_LINKS, KIND_META, allCalendarEvents, calendarSitemapEntries, toEventRow, upcomingEvents } from "../index";
import { buildIcs, foldLine } from "../ics";
import { sessionChange } from "../reaction";
import { etToKst, etToUnix, fmtCountdown, isUsEasternDst, usDstRange, weekdayOf } from "../time";
import { hubFaq, kindFaq } from "../content";
import type { Point } from "../../types";

describe("US DST rules", () => {
  it("computes 2nd Sunday of March / 1st Sunday of November", () => {
    expect(usDstRange(2026)).toEqual({ start: "2026-03-08", end: "2026-11-01" });
    expect(usDstRange(2027)).toEqual({ start: "2027-03-14", end: "2027-11-07" });
    expect(usDstRange(2025)).toEqual({ start: "2025-03-09", end: "2025-11-02" });
  });

  it("switches at 02:00 local time", () => {
    expect(isUsEasternDst("2027-03-14", "01:59")).toBe(false);
    expect(isUsEasternDst("2027-03-14", "03:00")).toBe(true);
    expect(isUsEasternDst("2027-11-07", "00:30")).toBe(true);
    expect(isUsEasternDst("2027-11-07", "02:00")).toBe(false);
    expect(isUsEasternDst("2027-01-15")).toBe(false);
    expect(isUsEasternDst("2027-07-15")).toBe(true);
  });
});

describe("ET → KST", () => {
  it("FOMC 2:00 pm ET → 04:00 next day in winter, 03:00 in summer", () => {
    expect(etToKst("2026-12-09", "14:00")).toMatchObject({ dateKey: "2026-12-10", hhmm: "04:00" });
    expect(etToKst("2027-06-09", "14:00")).toMatchObject({ dateKey: "2027-06-10", hhmm: "03:00" });
    expect(etToKst("2027-01-27", "14:00")).toMatchObject({ dateKey: "2027-01-28", hhmm: "04:00" });
  });

  it("BLS 8:30 am ET → 22:30 (EST) / 21:30 (EDT) same day", () => {
    expect(etToKst("2026-12-10", "08:30")).toMatchObject({ dateKey: "2026-12-10", hhmm: "22:30" });
    expect(etToKst("2027-07-14", "08:30")).toMatchObject({ dateKey: "2027-07-14", hhmm: "21:30" });
    // week right after the March switch (US DST already on, KST unchanged)
    expect(etToKst("2027-03-17", "08:30").hhmm).toBe("21:30");
    // first week of November after the switch back
    expect(etToKst("2027-11-10", "08:30").hhmm).toBe("22:30");
  });

  it("NYSE regular session in KST", () => {
    expect(etToKst("2027-07-01", "09:30").hhmm).toBe("22:30");
    expect(etToKst("2027-07-01", "16:00").hhmm).toBe("05:00");
    expect(etToKst("2027-01-15", "09:30").hhmm).toBe("23:30");
    expect(etToKst("2027-01-15", "16:00").hhmm).toBe("06:00");
  });

  it("etToUnix matches the real UTC instant", () => {
    expect(etToUnix("2026-12-09", "14:00")).toBe(Date.UTC(2026, 11, 9, 19, 0) / 1000);
    expect(etToUnix("2027-06-09", "14:00")).toBe(Date.UTC(2027, 5, 9, 18, 0) / 1000);
  });
});

describe("schedule data sanity", () => {
  const lists = {
    fomc: FOMC_MEETINGS.map((m) => m.end),
    cpi: CPI_RELEASES.map((r) => r.date),
    ppi: PPI_RELEASES.map((r) => r.date),
    jobs: JOBS_RELEASES.map((r) => r.date),
    nyse: NYSE_HOLIDAYS.map((h) => h.date),
    nyseEarly: NYSE_EARLY_CLOSES.map((h) => h.date),
    krx: KRX_HOLIDAYS.map((h) => h.date),
    bok: BOK_MEETINGS.map((m) => m.date),
  };

  it.each(Object.entries(lists))("%s is sorted with no duplicates", (_, dates) => {
    expect(dates.length).toBeGreaterThan(0);
    expect([...dates].sort()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
  });

  it("market holidays and releases fall on weekdays; FOMC ends on Wednesday", () => {
    for (const d of [...lists.cpi, ...lists.ppi, ...lists.jobs, ...lists.nyse, ...lists.nyseEarly, ...lists.krx, ...lists.bok]) {
      expect([0, 6]).not.toContain(weekdayOf(d));
    }
    for (const m of FOMC_MEETINGS) {
      expect(weekdayOf(m.end)).toBe(3);
      expect(m.start < m.end).toBe(true);
    }
  });

  it("every item points to an https source", () => {
    for (const s of Object.values(SOURCES)) expect(s.url).toMatch(/^https:\/\//);
    for (const e of allCalendarEvents()) expect(e.sourceUrl).toMatch(/^https:\/\//);
  });

  it("BLS reference months are unique and precede the release", () => {
    for (const list of [CPI_RELEASES, PPI_RELEASES, JOBS_RELEASES]) {
      expect(new Set(list.map((r) => r.ref)).size).toBe(list.length);
      for (const r of list) expect(r.ref < r.date.slice(0, 7)).toBe(true);
    }
  });

  it("all events sorted, unique ids, sane fields", () => {
    const all = allCalendarEvents();
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    for (let i = 1; i < all.length; i++) expect(all[i].unix).toBeGreaterThanOrEqual(all[i - 1].unix);
    for (const e of all) {
      expect(Number.isFinite(e.unix)).toBe(true);
      expect(e.endUnix).toBeGreaterThanOrEqual(e.unix);
      expect(e.title).not.toMatch(/undefined|NaN/);
      const row = toEventRow(e);
      expect(JSON.stringify(row)).not.toMatch(/undefined|NaN|은\(는\)|이\(가\)/);
    }
  });
});

describe("upcoming selection", () => {
  const ref = Date.UTC(2026, 11, 8, 0, 0) / 1000; // 2026-12-08 09:00 KST

  it("returns events that have not ended, earliest first", () => {
    expect(upcomingEvents(ref, { limit: 4 })).toHaveLength(4);
    const ids = upcomingEvents(ref).map((e) => e.id);
    expect(ids.indexOf("fomc-2026-12-09")).toBeLessThan(ids.indexOf("cpi-2026-12-10"));
    expect(ids).not.toContain("jobs-2026-12-04");
    expect(ids[0]).toBe("fomc-2026-12-09");
  });

  it("filters by kind and keeps an all-day event during its day", () => {
    const christmasKst = Date.UTC(2026, 11, 25, 3, 0) / 1000; // 12:00 KST on 12/25
    const krx = upcomingEvents(christmasKst, { kinds: ["krx"], limit: 2 });
    expect(krx[0].id).toBe("krx-2026-12-25");
    expect(krx[1].id).toBe("krx-2026-12-31");
  });

  it("FOMC event has KST 04:00 the next day and an SEP badge", () => {
    const e = allCalendarEvents().find((x) => x.id === "fomc-2026-12-09");
    expect(e).toMatchObject({ kstDate: "2026-12-10", kstTime: "04:00", badge: "점도표" });
  });
});

describe("reaction", () => {
  const day = (k: string, h = 14.5) => Date.parse(`${k}T00:00:00Z`) / 1000 + h * 3600;
  const pts: Point[] = [
    [day("2026-12-08"), 100],
    [day("2026-12-09"), 102],
    [day("2026-12-10"), 101],
    [day("2026-12-11"), 99],
  ];
  it("compares the release-day close with the previous close", () => {
    expect(sessionChange(pts, "2026-12-09")).toEqual({ date: "2026-12-09", pct: expect.closeTo(2, 6) });
  });
  it("uses the next session when the date is missing, within the gap limit", () => {
    const gap: Point[] = [pts[0], pts[2], pts[3]];
    expect(sessionChange(gap, "2026-12-09")?.date).toBe("2026-12-10");
    expect(sessionChange(gap, "2026-12-01")).toBeNull();
  });
  it("skips an unfinished last session and missing data", () => {
    expect(sessionChange(pts, "2026-12-11")).toBeNull();
    expect(sessionChange(pts, "2026-12-11", { asOf: day("2026-12-13") })?.pct).toBeCloseTo(-1.98, 2);
    expect(sessionChange(null, "2026-12-09")).toBeNull();
  });
});

describe("ics", () => {
  it("folds long lines at 75 octets without splitting characters", () => {
    const line = `SUMMARY:${"가".repeat(60)}`;
    const folded = foldLine(line).split("\r\n");
    for (const l of folded) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(line);
  });
  it("builds a valid-looking VCALENDAR", () => {
    const ics = buildIcs(allCalendarEvents().filter((e) => e.kind === "fomc"), { name: "FOMC 일정", pagePath: "/calendar/fomc" });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics).toContain("DTSTART:20261209T190000Z");
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(FOMC_MEETINGS.length);
    expect(ics).not.toMatch(/undefined|NaN/);
  });
});

describe("links, sitemap, copy", () => {
  it("exports links for every page", () => {
    expect(CALENDAR_LINKS[0].href).toBe("/calendar");
    for (const m of Object.values(KIND_META)) expect(CALENDAR_LINKS.some((l) => l.href === m.href)).toBe(true);
    const paths = calendarSitemapEntries().map((e) => e.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain("/calendar/fomc");
  });
  it("FAQ text has no placeholders or bad particles", () => {
    const ref = Date.UTC(2026, 11, 8) / 1000;
    const text = JSON.stringify([hubFaq(ref), ...Object.keys(KIND_META).map((k) => kindFaq(k as keyof typeof KIND_META, ref))]);
    expect(text).not.toMatch(/undefined|NaN|은\(는\)|이\(가\)|을\(를\)/);
    expect(text).toContain("12월 10일(목) 04:00");
  });
  it("countdown format", () => {
    expect(fmtCountdown(2 * 86400 + 3 * 3600 + 120)).toBe("2일 3시간");
    expect(fmtCountdown(3 * 3600 + 5 * 60)).toBe("3시간 5분");
    expect(fmtCountdown(30)).toBe("1분");
  });
});
