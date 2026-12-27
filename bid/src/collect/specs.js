// [WS1] 조달청 OpenAPI 서비스·오퍼레이션 명세 (ops/research-g2b-specs.md 기준). 순수 모듈: src/collect 만 import 한다.
// Worker 크론과 PC 에이전트(backfill_g2b)가 같은 표를 쓴다.

export const KINDS = ["thng", "servc", "cnstwk", "frgcpt"];
export const KIND_LABEL = Object.freeze({ thng: "물품", servc: "용역", cnstwk: "공사", frgcpt: "외자" });
export const KIND_SUFFIX = Object.freeze({ thng: "Thng", servc: "Servc", cnstwk: "Cnstwk", frgcpt: "Frgcpt" });
export const LABEL_KIND = Object.freeze(Object.fromEntries(Object.entries(KIND_LABEL).map(([k, v]) => [v, k])));

// 서비스: base 주소와 오퍼레이션 접미사. bid 만 현행/02 두 버전이 있다 (키는 활용신청한 버전에서만 통한다).
// maxDays: 한 번에 조회할 수 있는 최대 기간 (8일 이상이면 resultCode 07). 사전규격·발주계획은 공지가 없어 7일로 둔다 [verify]
export const SERVICES = Object.freeze({
  bid: {
    label: "입찰공고", portal: "15129394", maxDays: 7, defaultVariant: "02",
    variants: { current: { base: "https://apis.data.go.kr/1230000/ad/BidPublicInfoService", suffix: "" }, "02": { base: "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02", suffix: "02" } },
  },
  scsbid: { label: "낙찰정보", portal: "15129397", maxDays: 7, base: "https://apis.data.go.kr/1230000/as/ScsbidInfoService", suffix: "" },
  cntrct: { label: "계약정보", portal: "15129427", maxDays: 7, base: "https://apis.data.go.kr/1230000/ao/CntrctInfoService", suffix: "" },
  prespec: { label: "사전규격", portal: "15129437", maxDays: 7, base: "https://apis.data.go.kr/1230000/ao/HrcspSsstndrdInfoService", suffix: "" },
  plan: { label: "발주계획", portal: "15129462", maxDays: 7, base: "https://apis.data.go.kr/1230000/ao/OrderPlanSttusService", suffix: "" },
  usr: { label: "사용자정보", portal: "15129466", maxDays: 7, base: "https://apis.data.go.kr/1230000/ao/UsrInfoService02", suffix: "" },
  ind: { label: "업종·근거법규", portal: "15129467", maxDays: 7, base: "https://apis.data.go.kr/1230000/ao/IndstrytyBaseLawrgltInfoService", suffix: "" },
});

// 기본 일일 한도 (개발계정). 실제 값은 /admin/settings 의 quota_<service>[_<op>] 로 덮어쓴다
export const DEFAULT_QUOTA = Object.freeze({ bid: 1000, scsbid: 1000, cntrct: 1000, prespec: 1000, plan: 1000, usr: 10000, ind: 1000, lh: 1000, d2b: 100, kogas: 10000, kwater: 10000, bizinfo: 1000 });

// 오퍼레이션 묶음(family). kind 가 있는 것은 kind 별로 접미사가 붙는다. inqryDiv 와 기간 변수 형식도 여기서 정한다.
//  - 증분 수집은 등록(입력)일시 기준(inqryDiv=1)으로 한다. 개찰일시(3) 기준이면 개찰 뒤 늦게 올라온 결과를 놓친다.
const FAMILIES = {
  bid: {
    list: { op: (k) => `getBidPblancListInfo${KIND_SUFFIX[k]}`, kinds: KINDS, dates: "dt", inqryDiv: "1" },
    license: { op: () => "getBidPblancListInfoLicenseLimit", dates: "dt", inqryDiv: "1" },
    region: { op: () => "getBidPblancListInfoPrtcptPsblRgn", dates: "dt", inqryDiv: "1" },
    attach: { op: () => "getBidPblancListInfoAtchFileInfo", dates: "dt", inqryDiv: "1" },
    // [기초금액] 기초금액: 1 = 입력일시. 입찰가격산식 A: 1 = 공고게시일시 (입력일시로는 물을 수 없다). 수집은 src/hourly2.js, 읽는 법은 basis.js
    basis: { op: (k) => `getBidPblancListInfo${KIND_SUFFIX[k]}BsisAmount`, kinds: ["thng", "servc", "cnstwk"], dates: "dt", inqryDiv: "1" },
    aval: { op: () => "getBidPblancListBidPrceCalclAInfo", dates: "dt", inqryDiv: "1" },
  },
  scsbid: {
    award: { op: (k) => `getScsbidListSttus${KIND_SUFFIX[k]}`, kinds: KINDS, dates: "dt", inqryDiv: "1" },
    openg: { op: (k) => `getOpengResultListInfo${KIND_SUFFIX[k]}`, kinds: KINDS, dates: "dt", inqryDiv: "1" },
    compt: { op: () => "getOpengResultListInfoOpengCompt", dates: null },
    failing: { op: () => "getOpengResultListInfoFailing", dates: null },
    rebid: { op: () => "getOpengResultListInfoRebid", dates: null },
  },
  cntrct: { list: { op: (k) => `getCntrctInfoList${KIND_SUFFIX[k]}`, kinds: KINDS, dates: "dt", inqryDiv: "1" } },
  prespec: { list: { op: (k) => `getPublicPrcureThngInfo${KIND_SUFFIX[k]}`, kinds: KINDS, dates: "dt", inqryDiv: "1" } },
  plan: { list: { op: (k) => `getOrderPlanSttusList${KIND_SUFFIX[k]}`, kinds: KINDS, dates: "plan", inqryDiv: "1" } },
  usr: {
    corp: { op: () => "getPrcrmntCorpBasicInfo02", dates: null },
    industry: { op: () => "getPrcrmntCorpIndstrytyInfo02", dates: null },
    sanction: { op: () => "getUnptRsttCorpInfo02", dates: null },
  },
  ind: { list: { op: () => "getIndstrytyBaseLawrgltInfoList", dates: null } },
};

/** 오퍼레이션 이름 (bid 는 variant 접미사 포함). 없는 조합이면 null */
export function opName(service, family, kind = null, variant = null) {
  const f = FAMILIES[service]?.[family];
  if (!f) return null;
  if (f.kinds && !f.kinds.includes(kind)) return null;
  const s = SERVICES[service];
  const suffix = s.variants ? s.variants[variant || s.defaultVariant]?.suffix ?? "" : s.suffix || "";
  return f.op(kind) + suffix;
}
export const familyOf = (service, family) => FAMILIES[service]?.[family] || null;
export const familyKinds = (service, family) => FAMILIES[service]?.[family]?.kinds || [null];

// api_usage.op 에 쓰는 이름: 버전 접미사 02 를 뗀 오퍼레이션 이름 (두 버전의 사용량을 함께 센다)
export const opKey = (op) => String(op || "*").replace(/02$/, "").slice(0, 80) || "*";

// ---------------------------------------------------------------- 날짜 형식 (모두 KST)
const p2 = (n) => String(n).padStart(2, "0");
const kst = (d) => new Date(d.getTime() + 9 * 3600e3);
export function kstStamp(date) { const d = kst(date); return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}`; }
export function kstYm(date, addMonths = 0) {
  const d = kst(date);
  const t = d.getUTCFullYear() * 12 + d.getUTCMonth() + addMonths;
  return `${Math.floor(t / 12)}${p2((t % 12) + 1)}`;
}
export const kstDay = (date) => kst(date).toISOString().slice(0, 10);

// 한 번에 물을 수 있는 기간(maxDays = 7일)은 시간이 아니라 달력 날짜(KST)로 센다. 21일 08:25 ~ 28일 08:25 는 168시간이지만 날짜로는 8일이라 07(입력범위값 초과)이 온다.
// (2026-12-28 운영에서 6.9일짜리 창이 07 로 거절되었다. 명세의 예도 202612010000 ~ 202612072359, 날짜로 7일이다)
const DAY = 864e5, KST_MS = 9 * 3600e3;
const kstMidnight = (t) => Math.floor((Number(t) + KST_MS) / DAY) * DAY - KST_MS;
/** from 에서 시작해 날짜로 days 일이 되는 마지막 순간(그날 23:59, ms) */
export const windowEnd = (from, days = 7) => kstMidnight(from) + days * DAY - 60e3;
/** to 에서 끝나고 날짜로 days 일이 되는 첫 순간(그날 0시, ms) */
export const windowStart = (to, days = 7) => kstMidnight(to) - (days - 1) * DAY;
/** 이 기간이 걸치는 달력 날짜 수 */
export const dateSpan = (from, to) => Math.round((kstMidnight(to) - kstMidnight(from)) / DAY) + 1;

/** 기간 변수. from/to 는 Date */
export function windowParams(service, family, from, to) {
  const f = familyOf(service, family);
  if (!f || !f.dates) return {};
  const base = { inqryDiv: f.inqryDiv || "1", inqryBgnDt: kstStamp(from), inqryEndDt: kstStamp(to) };
  // 발주계획: 게시일시 기간 + 발주년월 범위 (이번 달 ~ 12개월 뒤) [verify 최대 범위]
  if (f.dates === "plan") return { ...base, orderBgnYm: kstYm(from), orderEndYm: kstYm(to, 12) };
  return base;
}

// ---------------------------------------------------------------- PC 백필 (backfill_g2b) 정의
// 한 작업 = (service, kind, ym). 에이전트는 이 표대로 그 달을 적응형 창(collectWindow)으로 훑고,
// 정규화 함수(normalize.js 의 이름)로 바꾼 행을 POST /api/agent/rows 로 보낸다. 표의 db·table 은 jobs.ROW_SCOPE 와 맞다.
// onlyOpen: 아직 마감 전인 공고만 DB.bids 에 넣는다 (지난 공고는 HIST.notices 에만).
export const BACKFILL = Object.freeze({
  bid: [{ family: "list", targets: [{ db: "HIST", table: "notices", norm: "notice" }, { db: "DB", table: "bids", norm: "bid", onlyOpen: true }] }],
  scsbid: [
    { family: "award", targets: [{ db: "HIST", table: "awards", norm: "award" }] },
    { family: "openg", targets: [{ db: "HIST", table: "awards", norm: "openResult" }] },
  ],
  cntrct: [{ family: "list", targets: [{ db: "HIST", table: "contracts", norm: "contract" }] }],
  prespec: [{ family: "list", targets: [{ db: "DB", table: "prespecs", norm: "prespec" }] }],
  plan: [{ family: "list", targets: [{ db: "DB", table: "orderplans", norm: "orderplan" }] }],
});
export const BACKFILL_SERVICES = Object.keys(BACKFILL);

/** "YYYY-MM" → 그 달 KST 1일 0시 ~ 말일 23:59 (Date) */
export function monthRange(ym) {
  const [y, m] = ym.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1, 1) - 9 * 3600e3);
  const to = new Date(Date.UTC(y, m, 1) - 9 * 3600e3 - 60e3);
  return { from, to };
}

// "데이터 쌓기 시작" 작업 목록은 src/jobs.js 의 enqueueBackfill(BACKFILL_KINDS) 이 만든다 (dedupe 'backfill_g2b:<svc>:<kind>:<ym>').
