/**
 * Economic calendar: turns the hard-coded schedules in ./events into one sorted list of events with
 * instants (unix seconds) and KST labels. Pure (no clock reads) — callers pass the reference time.
 */
import {
  BLS_RELEASE_ET,
  BOK_MEETINGS,
  CALENDAR_AS_OF,
  CPI_RELEASES,
  FOMC_MEETINGS,
  FOMC_STATEMENT_ET,
  JOBS_RELEASES,
  KRX_HOLIDAYS,
  NYSE_EARLY_CLOSES,
  NYSE_HOLIDAYS,
  NYSE_HOURS,
  PPI_RELEASES,
  SOURCES,
  type BlsRelease,
  type SourceKey,
} from "./events";
import { etToUnix, etToKst, fmtDateKeyKo, kstToUnix, kstWall, parseDateKey, usDstRange } from "./time";

export { CALENDAR_AS_OF } from "./events";

export type CalendarKind = "fomc" | "cpi" | "ppi" | "jobs" | "us-market" | "krx" | "bok";

export interface KindMeta {
  kind: CalendarKind;
  /** page path */
  href: string;
  /** ICS file path */
  ics: string;
  /** chip / short label */
  label: string;
  /** link label (search keyword) */
  linkLabel: string;
  desc: string;
}

export const KIND_META: Record<CalendarKind, KindMeta> = {
  fomc: { kind: "fomc", href: "/calendar/fomc", ics: "/calendar/fomc.ics", label: "FOMC", linkLabel: "FOMC 일정", desc: "미국 기준금리 결정 일정과 한국시간 발표 시각" },
  cpi: { kind: "cpi", href: "/calendar/cpi", ics: "/calendar/cpi.ics", label: "CPI", linkLabel: "미국 CPI 발표 일정", desc: "미국 소비자물가지수 발표일과 한국시간" },
  ppi: { kind: "ppi", href: "/calendar/ppi", ics: "/calendar/ppi.ics", label: "PPI", linkLabel: "미국 PPI 발표 일정", desc: "미국 생산자물가지수 발표일과 한국시간" },
  jobs: { kind: "jobs", href: "/calendar/jobs", ics: "/calendar/jobs.ics", label: "고용보고서", linkLabel: "미국 고용보고서 발표 일정", desc: "비농업 고용·실업률 발표일과 한국시간" },
  "us-market": {
    kind: "us-market",
    href: "/calendar/us-market-holidays",
    ics: "/calendar/us-market-holidays.ics",
    label: "미국 증시",
    linkLabel: "미국 증시 휴장일·개장 시간",
    desc: "뉴욕증시 휴장일·조기 폐장과 서머타임별 한국시간 개장 시각",
  },
  krx: { kind: "krx", href: "/calendar/krx-holidays", ics: "/calendar/krx-holidays.ics", label: "한국 증시", linkLabel: "한국 증시 휴장일", desc: "코스피·코스닥 휴장일과 정규장 시간" },
  bok: { kind: "bok", href: "/calendar/bok", ics: "/calendar/bok.ics", label: "한국은행", linkLabel: "한국은행 기준금리 결정 일정", desc: "금융통화위원회 통화정책방향 결정회의 날짜" },
};

export const CALENDAR_KINDS = Object.keys(KIND_META) as CalendarKind[];

export interface CalEvent {
  id: string;
  kind: CalendarKind;
  title: string;
  /** extra line (e.g. "점도표 발표 회의") */
  detail?: string;
  /** start instant (unix seconds) */
  unix: number;
  /** end instant (unix seconds) — used to decide whether an event is still "upcoming" */
  endUnix: number;
  /** all-day event (holidays, BOK meeting day) */
  allDay: boolean;
  /** date in the event's own market time zone (ET for US events, KST for Korean ones) */
  localDate: string;
  /** e.g. "오후 2:00 (미 동부)" */
  localTimeLabel?: string;
  /** KST date of `unix` */
  kstDate: string;
  /** "04:00" — null for all-day events */
  kstTime: string | null;
  /** short badge (점도표, 잠정, 예정 …) */
  badge?: string;
  sourceUrl: string;
  sourceLabel: string;
}

const H = 3600;

function src(key: SourceKey) {
  return { sourceUrl: SOURCES[key].url, sourceLabel: SOURCES[key].label };
}

function monthLabel(ref: string): string {
  const [y, m] = ref.split("-").map(Number);
  return `${y}년 ${m}월분`;
}

function timed(base: Omit<CalEvent, "kstDate" | "kstTime" | "endUnix" | "allDay">, durationSec = H): CalEvent {
  const k = kstWall(base.unix);
  return { ...base, allDay: false, endUnix: base.unix + durationSec, kstDate: k.dateKey, kstTime: k.hhmm };
}

function etLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const ampm = h < 12 ? "오전" : "오후";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${ampm} ${h12}:${String(m).padStart(2, "0")} (미 동부)`;
}

function fomcEvents(): CalEvent[] {
  return FOMC_MEETINGS.map((m) => {
    const unix = etToUnix(m.end, FOMC_STATEMENT_ET);
    const [y, mo] = parseDateKey(m.end);
    const badge = m.sep ? "점도표" : m.tentative ? "잠정" : undefined;
    return timed({
      id: `fomc-${m.end}`,
      kind: "fomc",
      title: m.decision ? `FOMC 금리 결정 (${y}년 ${mo}월)` : `FOMC 전략 회의 (${y}년 ${mo}월, 금리 결정 없음)`,
      detail: [
        `회의 ${fmtDateKeyKo(m.start)}~${fmtDateKeyKo(m.end)} (미 동부)`,
        m.sep ? "경제전망(SEP)·점도표 발표" : null,
        m.note ?? null,
        m.tentative ? "Fed 잠정 일정 — 직전 회의에서 확정" : null,
      ]
        .filter(Boolean)
        .join(" · "),
      unix,
      localDate: m.end,
      localTimeLabel: etLabel(FOMC_STATEMENT_ET),
      badge,
      ...src(m.source),
    });
  });
}

function blsEvents(kind: "cpi" | "ppi" | "jobs", list: BlsRelease[], name: string): CalEvent[] {
  return list.map((r) =>
    timed({
      id: `${kind}-${r.date}`,
      kind,
      title: `${name} (${monthLabel(r.ref)})`,
      unix: etToUnix(r.date, BLS_RELEASE_ET),
      localDate: r.date,
      localTimeLabel: etLabel(BLS_RELEASE_ET),
      ...src(r.source),
    }),
  );
}

function usMarketEvents(): CalEvent[] {
  const holidays = NYSE_HOLIDAYS.map<CalEvent>((h) => {
    const unix = etToUnix(h.date, "00:00");
    const k = kstWall(unix);
    return {
      id: `us-holiday-${h.date}`,
      kind: "us-market",
      title: `미국 증시 휴장 — ${h.name}`,
      detail: `${h.nameEn ?? ""} · 한국시간 ${fmtDateKeyKo(h.date)} 밤 정규장이 열리지 않습니다`.replace(/^ · /, ""),
      unix,
      endUnix: unix + 24 * H,
      allDay: true,
      localDate: h.date,
      kstDate: k.dateKey,
      kstTime: null,
      badge: "휴장",
      ...src(h.source),
    };
  });
  const early = NYSE_EARLY_CLOSES.map((h) =>
    timed({
      id: `us-early-${h.date}`,
      kind: "us-market",
      title: `미국 증시 조기 폐장 — ${h.name.replace(/ 조기 폐장$/, "")}`,
      detail: `${etLabel(NYSE_HOURS.earlyClose)}에 정규장 종료`,
      unix: etToUnix(h.date, NYSE_HOURS.earlyClose),
      localDate: h.date,
      localTimeLabel: etLabel(NYSE_HOURS.earlyClose),
      badge: "조기 폐장",
      ...src(h.source),
    }),
  );
  const dst = [2026, 2027].flatMap((y) => {
    const r = usDstRange(y);
    return [
      timed(
        {
          id: `us-dst-start-${y}`,
          kind: "us-market",
          title: `미국 서머타임 시작 (${y}년)`,
          detail: "다음 거래일부터 뉴욕증시 정규장이 한국시간 밤 10시 30분에 열립니다",
          unix: etToUnix(r.start, "03:00"),
          localDate: r.start,
          localTimeLabel: "오전 2:00 (미 동부)",
          badge: "서머타임",
          ...src("nyse"),
        },
        0,
      ),
      timed(
        {
          id: `us-dst-end-${y}`,
          kind: "us-market",
          title: `미국 서머타임 종료 (${y}년)`,
          detail: "다음 거래일부터 뉴욕증시 정규장이 한국시간 밤 11시 30분에 열립니다",
          unix: etToUnix(r.end, "01:00") + H,
          localDate: r.end,
          localTimeLabel: "오전 2:00 (미 동부)",
          badge: "서머타임",
          ...src("nyse"),
        },
        0,
      ),
    ];
  });
  return [...holidays, ...early, ...dst];
}

function krxEvents(): CalEvent[] {
  return KRX_HOLIDAYS.map((h) => {
    const unix = kstToUnix(h.date, "00:00");
    return {
      id: `krx-${h.date}`,
      kind: "krx" as const,
      title: `한국 증시 휴장 — ${h.name}`,
      detail:
        h.status === "provisional"
          ? "정부 공휴일·거래소 휴장 규정 기준 예정 (거래소 공지 전)"
          : h.status === "rule"
            ? "한국거래소 휴장 규정에 따른 휴장"
            : undefined,
      unix,
      endUnix: unix + 24 * H,
      allDay: true,
      localDate: h.date,
      kstDate: h.date,
      kstTime: null,
      badge: h.status === "provisional" ? "예정" : "휴장",
      ...src(h.source),
    };
  });
}

function bokEvents(): CalEvent[] {
  return BOK_MEETINGS.map((m) => {
    const unix = kstToUnix(m.date, "09:00");
    const [y, mo] = parseDateKey(m.date);
    return {
      id: `bok-${m.date}`,
      kind: "bok" as const,
      title: `한국은행 기준금리 결정 (${y}년 ${mo}월)`,
      detail: "금융통화위원회 통화정책방향 결정회의 · 결과는 회의 당일 오전 발표",
      unix,
      endUnix: kstToUnix(m.date, "12:00"),
      allDay: true,
      localDate: m.date,
      kstDate: m.date,
      kstTime: null,
      ...src(m.source),
    };
  });
}

let cache: CalEvent[] | null = null;

/** Every calendar event, sorted by start time (then id). */
export function allCalendarEvents(): CalEvent[] {
  if (!cache) {
    cache = [
      ...fomcEvents(),
      ...blsEvents("cpi", CPI_RELEASES, "미국 CPI(소비자물가지수) 발표"),
      ...blsEvents("ppi", PPI_RELEASES, "미국 PPI(생산자물가지수) 발표"),
      ...blsEvents("jobs", JOBS_RELEASES, "미국 고용보고서 발표"),
      ...usMarketEvents(),
      ...krxEvents(),
      ...bokEvents(),
    ].sort((a, b) => a.unix - b.unix || a.id.localeCompare(b.id));
  }
  return cache;
}

export function eventsOfKind(kind: CalendarKind): CalEvent[] {
  return allCalendarEvents().filter((e) => e.kind === kind);
}

/** Events that have not ended at `refUnix`, earliest first. */
export function upcomingEvents(refUnix: number, opts: { kinds?: CalendarKind[]; limit?: number; events?: CalEvent[] } = {}): CalEvent[] {
  const list = (opts.events ?? allCalendarEvents()).filter((e) => e.endUnix > refUnix && (!opts.kinds || opts.kinds.includes(e.kind)));
  return opts.limit ? list.slice(0, opts.limit) : list;
}

/** Events that started before `refUnix`, most recent first. */
export function pastEvents(refUnix: number, opts: { kinds?: CalendarKind[]; limit?: number } = {}): CalEvent[] {
  const list = allCalendarEvents()
    .filter((e) => e.unix < refUnix && (!opts.kinds || opts.kinds.includes(e.kind)))
    .reverse();
  return opts.limit ? list.slice(0, opts.limit) : list;
}

/** Reference time used for server-rendered "upcoming" lists when no data timestamp is available. */
export const CALENDAR_AS_OF_UNIX = kstToUnix(CALENDAR_AS_OF, "00:00");

/** "12월 10일(목) 22:30" / "12월 25일(금) 종일" in KST */
export function kstWhen(e: CalEvent, withYear = false): string {
  if (e.kind === "us-market" && e.allDay) return `${fmtDateKeyKo(e.localDate, withYear)} (미국 날짜)`;
  return `${fmtDateKeyKo(e.kstDate, withYear)} ${e.kstTime ?? (e.kind === "bok" ? "오전" : "종일")}`;
}

/** KST label for an ET wall time, e.g. FOMC 14:00 ET on a date → "12월 10일(목) 04:00". */
export function etToKstLabel(dateKey: string, hhmm: string): string {
  const k = etToKst(dateKey, hhmm);
  return `${fmtDateKeyKo(k.dateKey)} ${k.hhmm}`;
}

/* ───────────────────────────── Links / sitemap ───────────────────────────── */

export interface CalendarLink {
  href: string;
  label: string;
  desc: string;
}

/** Internal links to every calendar page (hub first), for RelatedLinks `extra` and footers. */
export const CALENDAR_LINKS: CalendarLink[] = [
  { href: "/calendar", label: "이번 주 경제 일정", desc: "FOMC·CPI·고용보고서·휴장일을 한국시간으로 한눈에" },
  ...CALENDAR_KINDS.map((k) => ({ href: KIND_META[k].href, label: KIND_META[k].linkLabel, desc: KIND_META[k].desc })),
];

export interface CalendarSitemapEntry {
  path: string;
  /** date the schedule data was last checked */
  lastModified: Date;
  changeFrequency: "daily" | "weekly" | "monthly";
  priority: number;
}

/**
 * Sitemap rows for src/app/sitemap.ts:
 * `...calendarSitemapEntries().map((e) => ({ url: absoluteUrl(e.path), lastModified: e.lastModified, changeFrequency: e.changeFrequency, priority: e.priority }))`
 * (ICS files are not listed.)
 */
export function calendarSitemapEntries(): CalendarSitemapEntry[] {
  const lastModified = new Date(`${CALENDAR_AS_OF}T00:00:00+09:00`);
  return [
    { path: "/calendar", lastModified, changeFrequency: "daily", priority: 0.8 },
    ...CALENDAR_KINDS.map((k) => ({
      path: KIND_META[k].href,
      lastModified,
      changeFrequency: "weekly" as const,
      priority: k === "fomc" || k === "cpi" || k === "us-market" ? 0.8 : 0.7,
    })),
  ];
}

/* ───────────────────────────── Rows for the client list ───────────────────────────── */

/** Plain-data row for the client `EventList` (server → client props). */
export interface EventRow {
  id: string;
  kind: string;
  kindLabel: string;
  title: string;
  detail?: string;
  /** pre-formatted KST date/time, e.g. "12월 10일(목) 22:30" */
  when: string;
  unix: number;
  endUnix: number;
  /** KST date key of `unix` */
  kstDate: string;
  href: string;
  badge?: string;
  /** "발표" | "휴장" | "전환" | "폐장" | "회의" — used in "발표까지 2일 3시간" */
  verb: string;
}

function verbOf(e: CalEvent): string {
  if (e.kind === "krx" || e.id.startsWith("us-holiday-")) return "휴장";
  if (e.id.startsWith("us-early-")) return "폐장";
  if (e.id.startsWith("us-dst-")) return "전환";
  if (e.kind === "bok") return "회의";
  return "발표";
}

export function toEventRow(e: CalEvent): EventRow {
  return {
    id: e.id,
    kind: e.kind,
    kindLabel: KIND_META[e.kind].label,
    title: e.title,
    ...(e.detail ? { detail: e.detail } : {}),
    when: kstWhen(e),
    unix: e.unix,
    endUnix: e.endUnix,
    kstDate: e.kstDate,
    href: KIND_META[e.kind].href,
    ...(e.badge ? { badge: e.badge } : {}),
    verb: verbOf(e),
  };
}
