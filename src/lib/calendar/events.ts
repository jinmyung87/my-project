/**
 * Hard-coded official schedules for the economic calendar (/calendar).
 *
 * Every list carries the primary-source URL it was copied from and the date it was checked (`CALENDAR_AS_OF`).
 * Only dates read from an official source are here. Items that rest on a published rule rather than a
 * dated announcement are marked with `status` and labelled on the pages.
 *
 * Update checklist (yearly, or when a source page changes):
 *  - FOMC: https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm (SEP asterisks for next year appear later)
 *  - BLS:  https://www.bls.gov/schedule/news_release/{cpi,ppi,empsit}.htm
 *  - NYSE: https://www.nyse.com/markets/hours-calendars
 *  - KRX:  year-end 휴장일 공지 (보도자료), https://open.krx.co.kr (휴장일 메뉴)
 *  - BOK:  금융통화위원회 회의 일정 보도자료 (each October)
 */

/** Date the sources below were last checked (KST). */
export const CALENDAR_AS_OF = "2026-12-08";

/* ───────────────────────────── Sources ───────────────────────────── */

export const SOURCES = {
  fomc: {
    label: "미국 연방준비제도(Fed) FOMC 일정",
    url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
  },
  fomc2027: {
    label: "Fed 보도자료: 2027년 FOMC 잠정 일정(2026-11-12)",
    url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm",
  },
  cpi: { label: "미국 노동통계국(BLS) CPI 발표 일정", url: "https://www.bls.gov/schedule/news_release/cpi.htm" },
  cpiArchive: { label: "BLS CPI 발표 자료 목록", url: "https://www.bls.gov/bls/news-release/cpi.htm" },
  ppi: { label: "미국 노동통계국(BLS) PPI 발표 일정", url: "https://www.bls.gov/schedule/news_release/ppi.htm" },
  ppiArchive: { label: "BLS PPI 발표 자료 목록", url: "https://www.bls.gov/bls/news-release/ppi.htm" },
  jobs: { label: "미국 노동통계국(BLS) 고용보고서 발표 일정", url: "https://www.bls.gov/schedule/news_release/empsit.htm" },
  jobsArchive: { label: "BLS 고용보고서 발표 자료 목록", url: "https://www.bls.gov/bls/news-release/empsit.htm" },
  nyse: { label: "뉴욕증권거래소(NYSE) 거래시간·휴장일", url: "https://www.nyse.com/markets/hours-calendars" },
  krxRules: {
    label: "한국거래소(KRX) 휴장일 규정",
    url: "https://global.krx.co.kr/contents/GLB/06/0602/0602020204/GLB0602020204T1.jsp",
  },
  kasi2026: { label: "한국천문연구원 2026년 월력요항(공휴일)", url: "https://astro.kasi.re.kr/kor/life/post/calendarData?year=2026" },
  kasi2027: { label: "한국천문연구원 2027년 월력요항(공휴일)", url: "https://astro.kasi.re.kr/kor/life/post/calendarData?year=2027" },
  krx2026Election: {
    label: "한국거래소 휴장 안내(지방선거·제헌절) 보도",
    url: "https://www.mt.co.kr/stock/2026/05/20/2026052010314634386",
  },
  bok2026: {
    label: "한국은행 2026년 통화정책방향 결정회의",
    url: "https://www.bok.or.kr/portal/singl/crncyPolicyDrcMtg/listYear.do?mtgSe=A&menuNo=200755&pYear=2026",
  },
  bok2027: {
    label: "한국은행 보도자료: 2027년 금통위 정기회의 개최 일정(2026-10-29)",
    url: "https://www.bok.or.kr/portal/bbs/B0000502/view.do?menuNo=201265&nttId=11066075",
  },
} as const;

export type SourceKey = keyof typeof SOURCES;

/* ───────────────────────────── FOMC ───────────────────────────── */

export interface FomcMeeting {
  /** first day (ET) */
  start: string;
  /** last day (ET) — policy statement at 2:00 p.m. ET */
  end: string;
  /** true = Summary of Economic Projections (점도표) meeting; null = not yet marked by the Fed */
  sep: boolean | null;
  /** false when the Fed says no policy decision will be announced */
  decision: boolean;
  note?: string;
  /** dates are tentative until confirmed at the preceding meeting */
  tentative?: boolean;
  source: SourceKey;
}

/** FOMC statement release time (ET, last day of the meeting). */
export const FOMC_STATEMENT_ET = "14:00";

export const FOMC_MEETINGS: FomcMeeting[] = [
  { start: "2026-01-27", end: "2026-01-28", sep: false, decision: true, source: "fomc" },
  { start: "2026-03-17", end: "2026-03-18", sep: true, decision: true, source: "fomc" },
  { start: "2026-04-28", end: "2026-04-29", sep: false, decision: true, source: "fomc" },
  { start: "2026-06-16", end: "2026-06-17", sep: true, decision: true, source: "fomc" },
  { start: "2026-07-28", end: "2026-07-29", sep: false, decision: true, source: "fomc" },
  { start: "2026-09-15", end: "2026-09-16", sep: true, decision: true, source: "fomc" },
  { start: "2026-10-27", end: "2026-10-28", sep: false, decision: true, source: "fomc" },
  { start: "2026-12-08", end: "2026-12-09", sep: true, decision: true, source: "fomc" },
  { start: "2027-01-26", end: "2027-01-27", sep: null, decision: true, tentative: true, source: "fomc2027" },
  { start: "2027-03-16", end: "2027-03-17", sep: null, decision: true, tentative: true, source: "fomc2027" },
  { start: "2027-04-27", end: "2027-04-28", sep: null, decision: true, tentative: true, source: "fomc2027" },
  { start: "2027-06-08", end: "2027-06-09", sep: null, decision: true, tentative: true, source: "fomc2027" },
  { start: "2027-07-27", end: "2027-07-28", sep: null, decision: true, tentative: true, source: "fomc2027" },
  { start: "2027-09-14", end: "2027-09-15", sep: null, decision: true, tentative: true, source: "fomc2027" },
  {
    start: "2027-10-26",
    end: "2027-10-27",
    sep: null,
    decision: false,
    tentative: true,
    note: "통화정책 전략 회의 — Fed는 이 회의에서 정책 결정을 발표하지 않는다고 밝혔습니다",
    source: "fomc2027",
  },
  { start: "2027-11-16", end: "2027-11-17", sep: null, decision: true, tentative: true, source: "fomc2027" },
];

/* ───────────────────────────── BLS releases (8:30 a.m. ET) ───────────────────────────── */

export interface BlsRelease {
  /** reference month "YYYY-MM" */
  ref: string;
  /** release date (ET) */
  date: string;
  source: SourceKey;
}

export const BLS_RELEASE_ET = "08:30";

/** CPI: 2026-01…09 from the BLS archive file names (cpi_MMDDYYYY), later rows from the schedule page. */
export const CPI_RELEASES: BlsRelease[] = [
  { ref: "2025-12", date: "2026-01-13", source: "cpiArchive" },
  { ref: "2026-01", date: "2026-02-13", source: "cpiArchive" },
  { ref: "2026-02", date: "2026-03-11", source: "cpiArchive" },
  { ref: "2026-03", date: "2026-04-10", source: "cpiArchive" },
  { ref: "2026-04", date: "2026-05-12", source: "cpiArchive" },
  { ref: "2026-05", date: "2026-06-10", source: "cpiArchive" },
  { ref: "2026-06", date: "2026-07-14", source: "cpiArchive" },
  { ref: "2026-07", date: "2026-08-12", source: "cpiArchive" },
  { ref: "2026-08", date: "2026-09-11", source: "cpiArchive" },
  { ref: "2026-09", date: "2026-10-14", source: "cpiArchive" },
  { ref: "2026-10", date: "2026-11-10", source: "cpi" },
  { ref: "2026-11", date: "2026-12-10", source: "cpi" },
  { ref: "2026-12", date: "2027-01-13", source: "cpi" },
  { ref: "2027-01", date: "2027-02-11", source: "cpi" },
  { ref: "2027-02", date: "2027-03-10", source: "cpi" },
  { ref: "2027-03", date: "2027-04-13", source: "cpi" },
  { ref: "2027-04", date: "2027-05-12", source: "cpi" },
  { ref: "2027-05", date: "2027-06-10", source: "cpi" },
  { ref: "2027-06", date: "2027-07-14", source: "cpi" },
  { ref: "2027-07", date: "2027-08-11", source: "cpi" },
  { ref: "2027-08", date: "2027-09-14", source: "cpi" },
  { ref: "2027-09", date: "2027-10-14", source: "cpi" },
  { ref: "2027-10", date: "2027-11-10", source: "cpi" },
  { ref: "2027-11", date: "2027-12-10", source: "cpi" },
];

export const PPI_RELEASES: BlsRelease[] = [
  { ref: "2026-01", date: "2026-02-27", source: "ppiArchive" },
  { ref: "2026-02", date: "2026-03-18", source: "ppiArchive" },
  { ref: "2026-03", date: "2026-04-14", source: "ppiArchive" },
  { ref: "2026-04", date: "2026-05-13", source: "ppiArchive" },
  { ref: "2026-05", date: "2026-06-11", source: "ppiArchive" },
  { ref: "2026-06", date: "2026-07-15", source: "ppiArchive" },
  { ref: "2026-07", date: "2026-08-13", source: "ppiArchive" },
  { ref: "2026-08", date: "2026-09-10", source: "ppiArchive" },
  { ref: "2026-09", date: "2026-10-15", source: "ppiArchive" },
  { ref: "2026-10", date: "2026-11-13", source: "ppi" },
  { ref: "2026-11", date: "2026-12-15", source: "ppi" },
  { ref: "2026-12", date: "2027-01-14", source: "ppi" },
  { ref: "2027-01", date: "2027-02-12", source: "ppi" },
  { ref: "2027-02", date: "2027-03-12", source: "ppi" },
  { ref: "2027-03", date: "2027-04-14", source: "ppi" },
  { ref: "2027-04", date: "2027-05-13", source: "ppi" },
  { ref: "2027-05", date: "2027-06-11", source: "ppi" },
  { ref: "2027-06", date: "2027-07-15", source: "ppi" },
  { ref: "2027-07", date: "2027-08-10", source: "ppi" },
  { ref: "2027-08", date: "2027-09-10", source: "ppi" },
  { ref: "2027-09", date: "2027-10-15", source: "ppi" },
  { ref: "2027-10", date: "2027-11-12", source: "ppi" },
  { ref: "2027-11", date: "2027-12-15", source: "ppi" },
];

/** Employment Situation (고용보고서, 비농업 고용·실업률). */
export const JOBS_RELEASES: BlsRelease[] = [
  { ref: "2026-01", date: "2026-02-11", source: "jobsArchive" },
  { ref: "2026-02", date: "2026-03-06", source: "jobsArchive" },
  { ref: "2026-03", date: "2026-04-03", source: "jobsArchive" },
  { ref: "2026-04", date: "2026-05-08", source: "jobsArchive" },
  { ref: "2026-05", date: "2026-06-05", source: "jobsArchive" },
  { ref: "2026-06", date: "2026-07-02", source: "jobsArchive" },
  { ref: "2026-07", date: "2026-08-07", source: "jobsArchive" },
  { ref: "2026-08", date: "2026-09-04", source: "jobsArchive" },
  { ref: "2026-09", date: "2026-10-02", source: "jobsArchive" },
  { ref: "2026-10", date: "2026-11-06", source: "jobs" },
  { ref: "2026-11", date: "2026-12-04", source: "jobs" },
  { ref: "2026-12", date: "2027-01-08", source: "jobs" },
  { ref: "2027-01", date: "2027-02-05", source: "jobs" },
  { ref: "2027-02", date: "2027-03-05", source: "jobs" },
  { ref: "2027-03", date: "2027-04-02", source: "jobs" },
  { ref: "2027-04", date: "2027-05-07", source: "jobs" },
  { ref: "2027-05", date: "2027-06-04", source: "jobs" },
  { ref: "2027-06", date: "2027-07-02", source: "jobs" },
  { ref: "2027-07", date: "2027-08-06", source: "jobs" },
  { ref: "2027-08", date: "2027-09-03", source: "jobs" },
  { ref: "2027-09", date: "2027-10-08", source: "jobs" },
  { ref: "2027-10", date: "2027-11-05", source: "jobs" },
  { ref: "2027-11", date: "2027-12-03", source: "jobs" },
];

/* ───────────────────────────── NYSE ───────────────────────────── */

export const NYSE_HOURS = { open: "09:30", close: "16:00", earlyClose: "13:00" } as const;

export interface MarketHoliday {
  date: string;
  /** Korean name */
  name: string;
  /** original (English) name for US holidays */
  nameEn?: string;
  /**
   * official = listed by the exchange / announced; rule = follows the exchange's published closure rule
   * (e.g. KRX 연말 휴장일); provisional = government holiday calendar + exchange rule, exchange notice pending
   */
  status: "official" | "rule" | "provisional";
  source: SourceKey;
}

export const NYSE_HOLIDAYS: MarketHoliday[] = [
  { date: "2026-01-01", name: "새해 첫날", nameEn: "New Year's Day", status: "official", source: "nyse" },
  { date: "2026-01-19", name: "마틴 루서 킹 데이", nameEn: "Martin Luther King, Jr. Day", status: "official", source: "nyse" },
  { date: "2026-02-16", name: "대통령의 날", nameEn: "Washington's Birthday", status: "official", source: "nyse" },
  { date: "2026-04-03", name: "성금요일", nameEn: "Good Friday", status: "official", source: "nyse" },
  { date: "2026-05-25", name: "메모리얼 데이", nameEn: "Memorial Day", status: "official", source: "nyse" },
  { date: "2026-06-19", name: "준틴스", nameEn: "Juneteenth National Independence Day", status: "official", source: "nyse" },
  { date: "2026-07-03", name: "독립기념일(대체)", nameEn: "Independence Day (observed)", status: "official", source: "nyse" },
  { date: "2026-09-07", name: "노동절", nameEn: "Labor Day", status: "official", source: "nyse" },
  { date: "2026-11-26", name: "추수감사절", nameEn: "Thanksgiving Day", status: "official", source: "nyse" },
  { date: "2026-12-25", name: "크리스마스", nameEn: "Christmas Day", status: "official", source: "nyse" },
  { date: "2027-01-01", name: "새해 첫날", nameEn: "New Year's Day", status: "official", source: "nyse" },
  { date: "2027-01-18", name: "마틴 루서 킹 데이", nameEn: "Martin Luther King, Jr. Day", status: "official", source: "nyse" },
  { date: "2027-02-15", name: "대통령의 날", nameEn: "Washington's Birthday", status: "official", source: "nyse" },
  { date: "2027-03-26", name: "성금요일", nameEn: "Good Friday", status: "official", source: "nyse" },
  { date: "2027-05-31", name: "메모리얼 데이", nameEn: "Memorial Day", status: "official", source: "nyse" },
  { date: "2027-06-18", name: "준틴스(대체)", nameEn: "Juneteenth (observed)", status: "official", source: "nyse" },
  { date: "2027-07-05", name: "독립기념일(대체)", nameEn: "Independence Day (observed)", status: "official", source: "nyse" },
  { date: "2027-09-06", name: "노동절", nameEn: "Labor Day", status: "official", source: "nyse" },
  { date: "2027-11-25", name: "추수감사절", nameEn: "Thanksgiving Day", status: "official", source: "nyse" },
  { date: "2027-12-24", name: "크리스마스(대체)", nameEn: "Christmas Day (observed)", status: "official", source: "nyse" },
];

/** Early closes at 1:00 p.m. ET. */
export const NYSE_EARLY_CLOSES: MarketHoliday[] = [
  { date: "2026-11-27", name: "추수감사절 다음 날 조기 폐장", nameEn: "Day after Thanksgiving", status: "official", source: "nyse" },
  { date: "2026-12-24", name: "크리스마스이브 조기 폐장", nameEn: "Christmas Eve", status: "official", source: "nyse" },
  { date: "2027-11-26", name: "추수감사절 다음 날 조기 폐장", nameEn: "Day after Thanksgiving", status: "official", source: "nyse" },
];

/* ───────────────────────────── KRX ───────────────────────────── */

export const KRX_HOURS = { open: "09:00", close: "15:30", preOrder: "08:30", closingAuction: "15:20" } as const;

/**
 * KRX closes on public holidays (관공서의 공휴일에 관한 규정), 근로자의 날(5/1), the last trading day of the year
 * and days KRX designates. 2026 follows the government calendar + KRX notices; 2027 is the government
 * calendar (월력요항, 2026-06-29) + KRX's rule — KRX's own 2027 notice is published around year-end.
 */
export const KRX_HOLIDAYS: MarketHoliday[] = [
  { date: "2026-01-01", name: "신정", status: "official", source: "kasi2026" },
  { date: "2026-02-16", name: "설날 연휴", status: "official", source: "kasi2026" },
  { date: "2026-02-17", name: "설날", status: "official", source: "kasi2026" },
  { date: "2026-02-18", name: "설날 연휴", status: "official", source: "kasi2026" },
  { date: "2026-03-02", name: "삼일절 대체공휴일", status: "official", source: "kasi2026" },
  { date: "2026-05-01", name: "근로자의 날(노동절)", status: "rule", source: "krxRules" },
  { date: "2026-05-05", name: "어린이날", status: "official", source: "kasi2026" },
  { date: "2026-05-25", name: "부처님오신날 대체공휴일", status: "official", source: "kasi2026" },
  { date: "2026-06-03", name: "전국동시지방선거", status: "official", source: "krx2026Election" },
  { date: "2026-07-17", name: "제헌절", status: "official", source: "krx2026Election" },
  { date: "2026-08-17", name: "광복절 대체공휴일", status: "official", source: "kasi2026" },
  { date: "2026-09-24", name: "추석 연휴", status: "official", source: "kasi2026" },
  { date: "2026-09-25", name: "추석", status: "official", source: "kasi2026" },
  { date: "2026-10-05", name: "개천절 대체공휴일", status: "official", source: "kasi2026" },
  { date: "2026-10-09", name: "한글날", status: "official", source: "kasi2026" },
  { date: "2026-12-25", name: "기독탄신일(성탄절)", status: "official", source: "kasi2026" },
  { date: "2026-12-31", name: "연말 휴장일", status: "rule", source: "krxRules" },
  { date: "2027-01-01", name: "신정", status: "provisional", source: "kasi2027" },
  { date: "2027-02-08", name: "설날 연휴", status: "provisional", source: "kasi2027" },
  { date: "2027-02-09", name: "설날 대체공휴일", status: "provisional", source: "kasi2027" },
  { date: "2027-03-01", name: "삼일절", status: "provisional", source: "kasi2027" },
  { date: "2027-05-03", name: "노동절 대체공휴일", status: "provisional", source: "kasi2027" },
  { date: "2027-05-05", name: "어린이날", status: "provisional", source: "kasi2027" },
  { date: "2027-05-13", name: "부처님오신날", status: "provisional", source: "kasi2027" },
  { date: "2027-07-19", name: "제헌절 대체공휴일", status: "provisional", source: "kasi2027" },
  { date: "2027-08-16", name: "광복절 대체공휴일", status: "provisional", source: "kasi2027" },
  { date: "2027-09-14", name: "추석 연휴", status: "provisional", source: "kasi2027" },
  { date: "2027-09-15", name: "추석", status: "provisional", source: "kasi2027" },
  { date: "2027-09-16", name: "추석 연휴", status: "provisional", source: "kasi2027" },
  { date: "2027-10-04", name: "개천절 대체공휴일", status: "provisional", source: "kasi2027" },
  { date: "2027-10-11", name: "한글날 대체공휴일", status: "provisional", source: "kasi2027" },
  { date: "2027-12-27", name: "성탄절 대체공휴일", status: "provisional", source: "kasi2027" },
  { date: "2027-12-31", name: "연말 휴장일", status: "provisional", source: "krxRules" },
];

/* ───────────────────────────── BOK ───────────────────────────── */

/** 금융통화위원회 통화정책방향 결정회의 (기준금리 결정) — KST dates. */
export const BOK_MEETINGS: { date: string; source: SourceKey }[] = [
  { date: "2026-01-15", source: "bok2026" },
  { date: "2026-02-26", source: "bok2026" },
  { date: "2026-04-10", source: "bok2026" },
  { date: "2026-05-28", source: "bok2026" },
  { date: "2026-07-16", source: "bok2026" },
  { date: "2026-08-27", source: "bok2026" },
  { date: "2026-10-22", source: "bok2026" },
  { date: "2026-11-26", source: "bok2026" },
  { date: "2027-01-14", source: "bok2027" },
  { date: "2027-02-25", source: "bok2027" },
  { date: "2027-04-09", source: "bok2027" },
  { date: "2027-05-27", source: "bok2027" },
  { date: "2027-07-15", source: "bok2027" },
  { date: "2027-08-26", source: "bok2027" },
  { date: "2027-10-15", source: "bok2027" },
  { date: "2027-11-25", source: "bok2027" },
];
