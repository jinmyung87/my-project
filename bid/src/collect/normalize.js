// [WS1] 정규화 함수 (순수 함수, 단위 테스트 대상). src/collect 만 import 한다.
// 원칙
//  - 개인 정보는 어디에도 남기지 않는다: *CeoNm, *OfclNm, *EmailAdrs, exctvNm, 개인 *TelNo, bidwinnrAdrs 등.
//    (공고 담당 부서 전화 ntceInsttOfclTelNo 만 상세 페이지의 '담당자' 칸에 쓰려고 남긴다)
//  - 공공 API 값은 길이만 자른다. 형식이 다른 값은 그대로 두고 호출하는 쪽이 경고를 남긴다.
//  - 첨부 주소는 허용 목록(urls.js)을 통과한 것만 남긴다.
import { splitRegion, shortRegion, REGIONS } from "./region.js";
import { filterAttach } from "./urls.js";
import { KIND_LABEL } from "./specs.js";

export const str = (v, n = 300) => String(v ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "").trim().slice(0, n);
export const num = (v) => {
  const n = Number(String(v ?? "").replace(/,/g, "").trim());
  return String(v ?? "").trim() !== "" && Number.isFinite(n) && n > 0 ? n : null;
};
const int = (v) => { const n = num(v); return n == null ? null : Math.round(n); };
const rate = (v) => { const n = num(v); return n == null || n > 1000 ? null : Math.round(n * 1000) / 1000; };
const yn = (v) => (String(v ?? "").trim().toUpperCase() === "Y" ? 1 : 0);
export const digits = (v) => String(v ?? "").replace(/\D/g, "");
const bizno = (v) => { const d = digits(v); return d.length === 10 ? d : ""; };
export const bidId = (no, ord) => `${str(no, 40)}-${str(ord, 5) || "000"}`;
const kindLabel = (k) => KIND_LABEL[k] || str(k, 10);

// 날짜 → "YYYY-MM-DD" (형식을 모르면 "")
export function normDate(v) {
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{4})[-./]?(\d{2})[-./]?(\d{2})/);
  if (!m) return "";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return "";
  return `${m[1]}-${m[2]}-${m[3]}`;
}
// 일시 → "YYYY-MM-DD HH:MM:SS" (기존 bids 와 같은 KST 문자열). 시각이 없으면 00:00:00
export function normDt(v) {
  const s = String(v ?? "").trim();
  const d = normDate(s);
  if (!d) return "";
  // "2026-12-08 18:00", "2026-12-08T18:00:00", "202612081800", "20261208180000"
  const t = s.match(/^\d{4}[-./]?\d{2}[-./]?\d{2}[\sT]*(\d{2}):?(\d{2})(?::?(\d{2}))?/);
  const ok = t && Number(t[1]) < 24 && Number(t[2]) < 60 && Number(t[3] || 0) < 60;
  return `${d} ${ok ? `${t[1]}:${t[2]}:${t[3] || "00"}` : "00:00:00"}`;
}

// 작은 결정적 해시 (FNV-1a 두 번, 16자리 hex). 면허·지역 행이 바뀌었는지 볼 때만 쓴다
export function hash16(s) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

// ---------------------------------------------------------------- 개인 정보
// 이 이름으로 끝나는 키는 어떤 출처의 원문(raw)에도 남기지 않는다
const PERSONAL_RE = /(CeoNm|OfclNm|EmailAdrs|Email|ExctvNm|exctvNm|Adrs|FaxNo|TelNo|ceoNm|ofclNm|telNo|email|rprsntvNm|RprsntvNm|PicNm|picNm|chrgrNm|ChrgrNm|jrsdctnOfclNm|bidwinnrAdrs|fnlSucsfCorpOfcl)$/;
const PERSONAL_KEEP = new Set(["ntceInsttOfclTelNo"]); // 공고 담당 부서 전화(업무용)만 남긴다
export function stripPersonal(o) {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) if (PERSONAL_KEEP.has(k) || !PERSONAL_RE.test(k)) out[k] = v;
  return out;
}

// ---------------------------------------------------------------- 입찰공고 (bids)
// raw 에 남길 키 (상세 페이지·참가자격 판별용). 목표: 한 행 약 1.2KB
export const RAW_KEEP = [
  "bidQlfctRgstDt", "bidBeginDt", "ntceInsttOfclTelNo", "ntceInsttCd", "dminsttCd", "ntceKindNm", "chgNtceRsn",
  "indstrytyLmtYn", "bidPrtcptLmtYn", "prdctClsfcLmtYn", "mnfctYn", "dsgntCmptYn", "arsltCmptYn", "pqEvalYn", "tpEvalYn",
  "rgnLmtBidLocplcJdgmBssNm", "cmmnSpldmdCorpRgnLmtYn", "rgnDutyJntcontrctYn", "rgnDutyJntcontrctRt",
  "jntcontrctDutyRgnNm1", "jntcontrctDutyRgnNm2", "jntcontrctDutyRgnNm3", "cnstrtsiteRgnNm", "mainCnsttyNm",
  "techAbltEvlRt", "bidPrceEvlRt", "rbidPermsnYn", "rbidOpengDt", "reNtceYn", "befBidBbancNo", "bfSpecRgstNo", "orderPlanUntyNo",
  "pubPrcrmntLrgClsfcNm", "pubPrcrmntMidClsfcNm", "pubPrcrmntClsfcNo", "srvceDivNm", "bidMethdNm", "opengPlce", "sucsfbidMthdNm",
  // [출시 정비] 입찰 일정·예정가격 결정 방법·세부품명·변경일시 (일정표·정정 비교용). 행당 크기를 지키려고 이 10개만 더 남긴다
  "dcmtgOprtnDt", "dcmtgOprtnPlce", "pqApplDocRcptDt", "tpEvalApplClseDt", "arsltApplDocRcptDt", "cmmnSpldmdAgrmntClseDt",
  "bidWgrnteeRcptClseDt", "prearngPrceDcsnMthdNm", "dtilPrdctClsfcNoNm", "chgDt",
];
/** 배정예산: 물품·용역은 asignBdgtAmt, 공사는 bdgtAmt 로 온다 */
export const budgetOf = (it) => int(it?.asignBdgtAmt) ?? int(it?.bdgtAmt);
/** 분류 이름: 용역은 공공조달분류, 물품은 세부품명, 공사는 주공종. 앞에서부터 처음 있는 값 */
export const categoryOf = (it) => str(it?.pubPrcrmntClsfcNm || it?.pubPrcrmntMidclsfcNm || it?.pubPrcrmntMidClsfcNm || it?.dtilPrdctClsfcNoNm || it?.mainCnsttyNm, 120);
export function slimRaw(it) {
  const o = {};
  for (const k of RAW_KEEP) {
    const v = it?.[k];
    if (v !== undefined && v !== null && String(v).trim() !== "") o[k] = str(v, 200);
  }
  // bids.raw 열 한도(8000자)를 넘으면 JSON 이 잘려 읽지 못한다. 넘을 때만 긴 값부터 줄인다 (실제 값은 대부분 날짜·예/아니오라 드문 경우)
  for (const cap of [100, 40, 12]) {
    if (JSON.stringify(o).length <= 7900) break;
    for (const k of Object.keys(o)) if (o[k].length > cap) o[k] = o[k].slice(0, cap);
  }
  return o;
}

/** 목록 응답의 첨부 주소 → { list:[{n,u,k}], rejected } (k: spec 공고규격서 | std 표준공고서) */
export function attachOf(it, hosts = []) {
  const all = [];
  for (let i = 1; i <= 10; i++) {
    const u = str(it?.[`ntceSpecDocUrl${i}`], 1000);
    if (u) all.push({ n: str(it?.[`ntceSpecFileNm${i}`], 200) || `첨부 ${i}`, u, k: "spec" });
  }
  const std = str(it?.stdNtceDocUrl, 1000);
  if (std) all.push({ n: "표준공고서", u: std, k: "std" });
  return filterAttach(all, hosts);
}

/** 참가자격 관련 값 → qual JSON 객체 */
export function qualOf(it) {
  const jv = [1, 2, 3].map((i) => str(it?.[`jntcontrctDutyRgnNm${i}`], 40)).filter(Boolean);
  return {
    ind: yn(it?.indstrytyLmtYn), prtcpt: yn(it?.bidPrtcptLmtYn), prdct: yn(it?.prdctClsfcLmtYn), mnfct: yn(it?.mnfctYn),
    dsgnt: yn(it?.dsgntCmptYn), arslt: yn(it?.arsltCmptYn), pq: yn(it?.pqEvalYn), tp: yn(it?.tpEvalYn),
    rgnBasis: str(it?.rgnLmtBidLocplcJdgmBssNm, 60), jvRgn: jv, jvRt: rate(it?.rgnDutyJntcontrctRt),
    jvCorpRgn: yn(it?.cmmnSpldmdCorpRgnLmtYn), qlfctDt: str(it?.bidQlfctRgstDt, 20),
  };
}

/**
 * 입찰공고 한 건 → bids 행. kind 는 "용역" 같은 이름 또는 "servc" 같은 영문 slug.
 * 돌려주는 객체의 _rejected 는 허용 목록에서 떨어진 첨부 수 (열이 아님)
 */
export function bid(it, kind, { hosts = [] } = {}) {
  const no = str(it?.bidNtceNo, 40), ord = str(it?.bidNtceOrd, 5) || "000";
  const att = attachOf(it, hosts);
  return {
    id: bidId(no, ord), no, ord, kind: kindLabel(kind),
    name: str(it?.bidNtceNm, 300) || "(공고명 없음)",
    org: str(it?.ntceInsttNm, 120), dminstt: str(it?.dminsttNm, 120),
    ntce_kind: str(it?.ntceKindNm, 40), contract_method: str(it?.cntrctCnclsMthdNm, 60), award_method: str(it?.sucsfbidMthdNm, 120),
    presmpt: int(it?.presmptPrce), budget: budgetOf(it), lwlt_rate: rate(it?.sucsfbidLwltRate),
    category: categoryOf(it),
    ntce_dt: str(it?.bidNtceDt || it?.rgstDt, 20), clse_dt: str(it?.bidClseDt, 20), openg_dt: str(it?.opengDt, 20),
    url: str(it?.bidNtceDtlUrl || it?.bidNtceUrl, 500),
    raw: JSON.stringify(slimRaw(it)),
    src: "g2b",
    attach: att.list.length ? JSON.stringify(att.list) : null,
    re_ntce: yn(it?.reNtceYn) || /재공고/.test(String(it?.ntceKindNm || "")) ? 1 : 0,
    bef_no: str(it?.befBidBbancNo, 40), bf_spec_no: str(it?.bfSpecRgstNo, 40), plan_no: str(it?.orderPlanUntyNo, 60),
    org_cd: str(it?.dminsttCd || it?.ntceInsttCd, 20),
    qual: JSON.stringify(qualOf(it)),
    _rejected: att.rejected,
  };
}

/** HIST.notices 행 (공고 이력, 원문 없음) */
export function notice(it, kind, sido = "") {
  const b = bid(it, kind);
  return {
    id: b.id, no: b.no, kind: b.kind, name: b.name, org_cd: b.org_cd, org: b.dminstt || b.org, category: b.category,
    presmpt: b.presmpt, budget: b.budget, contract_method: b.contract_method, award_method: b.award_method,
    lwlt_rate: b.lwlt_rate, ntce_dt: b.ntce_dt || "", sido: str(sido, 10), src: "g2b",
  };
}

/** 면허제한 API 행들 → bid_licenses 행 */
export function licenseRows(items) {
  const out = [], seen = new Set();
  (items || []).forEach((r, i) => {
    const name = str(r?.lcnsLmtNm, 200);
    if (!r?.bidNtceNo || !name) return;
    const row = { bid_id: bidId(r.bidNtceNo, r.bidNtceOrd), grp: str(r.lmtGrpNo, 10) || "1", sno: str(r.lmtSno, 10) || String(i + 1), name, permit: str(r.permsnIndstrytyList, 500) };
    const k = `${row.bid_id}|${row.grp}|${row.sno}`;
    if (!seen.has(k)) { seen.add(k); out.push(row); }
  });
  return out;
}

/** 참가가능지역 API 행들 → bid_regions 행 */
export function regionRows(items) {
  const out = [], seen = new Set();
  (items || []).forEach((r, i) => {
    const raw = str(r?.prtcptPsblRgnNm, 100);
    if (!r?.bidNtceNo || !raw) return;
    const { sido, sigungu } = splitRegion(raw);
    const row = { bid_id: bidId(r.bidNtceNo, r.bidNtceOrd), sno: str(r.lmtSno, 10) || String(i + 1), raw, sido, sigungu };
    const k = `${row.bid_id}|${row.sno}`;
    if (!seen.has(k)) { seen.add(k); out.push(row); }
  });
  return out;
}

/** 한 공고의 면허·지역 행 → lic_hash (바뀔 때만 자식 행을 다시 쓴다) */
export function licHash(lic = [], reg = []) {
  const a = lic.map((r) => [r.grp, r.sno, r.name, r.permit].join("^")).sort();
  const b = reg.map((r) => [r.sno, r.raw].join("^")).sort();
  return hash16(JSON.stringify([a, b]));
}

// ---------------------------------------------------------------- 낙찰·개찰 (HIST.awards)
// 상태는 앞으로만 간다 (tables.js 의 CASE). 모르는 값은 unknown 으로 두고 status_raw 에 원문을 남긴다.
export const STATUS_RANK = Object.freeze({ unknown: 0, opened: 1, rebid: 2, nobid: 3, awarded: 4, canceled: 5 });
export function awardStatus(raw) {
  const s = String(raw ?? "").replace(/\s+/g, "");
  if (!s) return "unknown";
  if (s.includes("유찰")) return "nobid";
  if (s.includes("재입찰")) return "rebid";
  if (s.includes("취소")) return "canceled";
  if (s.includes("낙찰")) return "awarded";
  if (s.includes("개찰")) return "opened";
  return "unknown";
}
const awardId = (it) => `${bidId(it?.bidNtceNo, it?.bidNtceOrd)}-${str(it?.bidClsfcNo, 5) || "0"}-${str(it?.rbidNo ?? it?.rbidNtceNo, 5) || "000"}`;

/** 최종낙찰자 목록(getScsbidListSttus*) 한 건 → awards 행 (대표자·주소·전화는 버린다) */
export function award(it, kind, now = new Date()) {
  return {
    id: awardId(it), no: str(it?.bidNtceNo, 40), ord: str(it?.bidNtceOrd, 5) || "000", kind: kindLabel(kind), name: str(it?.bidNtceNm, 300),
    org_cd: str(it?.dminsttCd, 20), org: str(it?.dminsttNm, 120), category: "", presmpt: int(it?.presmptPrce),
    openg_dt: normDt(it?.rlOpengDt || it?.opengDt), prtcpt_n: int(it?.prtcptCnum),
    winner_bizno: bizno(it?.bidwinnrBizno), winner_nm: str(it?.bidwinnrNm, 120),
    amt: int(it?.sucsfbidAmt), rate: rate(it?.sucsfbidRate), status: "awarded", status_raw: "최종낙찰", reason: "",
    src: "g2b", updated_at: now.toISOString(),
  };
}

/** 개찰결과(getOpengResultListInfo*) 한 건 → awards 행 (낙찰자 칸은 비운다: opengCorpInfo 는 1순위일 뿐이고 대표자 이름이 섞여 있다) */
export function openResult(it, kind, now = new Date()) {
  const status_raw = str(it?.progrsDivCdNm || it?.opengRsltDivNm, 40);
  return {
    id: awardId(it), no: str(it?.bidNtceNo, 40), ord: str(it?.bidNtceOrd, 5) || "000", kind: kindLabel(kind), name: str(it?.bidNtceNm, 300),
    org_cd: str(it?.dminsttCd, 20), org: str(it?.dminsttNm, 120), category: "", presmpt: int(it?.presmptPrce),
    openg_dt: normDt(it?.opengDt), prtcpt_n: int(it?.prtcptCnum), winner_bizno: "", winner_nm: "",
    amt: null, rate: null, status: awardStatus(status_raw), status_raw, reason: "",
    src: "g2b", updated_at: now.toISOString(),
  };
}
// 개찰결과의 상태 → bid_events 종류 (없으면 null)
export const eventOfStatus = (status) => ({ nobid: "nobid", rebid: "rebid", canceled: "cancel" })[status] || null;

/** 투찰업체 순위(getOpengResultListInfoOpengCompt) 한 건 → bidders 행 */
export function bidder(it, ctx = {}) {
  const rank = int(it?.opengRank);
  const b = bizno(it?.prcbdrBizno);
  if (!rank || !b) return null;
  return {
    no: str(ctx.no ?? it?.bidNtceNo, 40), ord: str(ctx.ord ?? it?.bidNtceOrd, 5) || "000", rbid: str(ctx.rbid ?? it?.rbidNo, 5) || "000",
    rank, bizno: b, nm: str(it?.prcbdrNm, 120), amt: int(it?.bidprcAmt), rate: rate(it?.bidprcrt),
  };
}

// ---------------------------------------------------------------- 계약 (HIST.contracts)
/**
 * corpList 문자열 → { corp_bizno, corp_nm, corp_n, ok, shape }. 대표자 이름 등 다른 값은 돌려주지 않는다.
 * 알려진 모양: "[1^업체명^...^1234567890^...]" 여러 개 (",", "][" 로 이어짐). 다른 모양이면 ok:false 와
 * 값을 모두 X 로 바꾼 구조(shape, 예: "[X^X^X]")만 돌려준다. 원문은 어디에도 남기지 않는다. [verify]
 */
export function parseCorpList(s) {
  const t = String(s ?? "").trim();
  const shape = t.replace(/[^\[\]^,|;]+/g, "X").slice(0, 120);
  if (!t) return { corp_bizno: "", corp_nm: "", corp_n: 0, ok: true, shape: "" };
  const entries = t.includes("[") ? [...t.matchAll(/\[([^\[\]]*)\]/g)].map((m) => m[1]) : t.split(/[|;]/);
  const parsed = entries.map((e) => e.split("^").map((x) => x.trim())).filter((p) => p.some(Boolean));
  if (!parsed.length) return { corp_bizno: "", corp_nm: "", corp_n: 0, ok: false, shape };
  const first = parsed[0];
  const bz = first.find((x) => /^\d{3}-?\d{2}-?\d{5}$/.test(x)) || "";
  // 이름: 첫 칸이 순번(숫자)이면 둘째 칸, 아니면 첫 칸. 숫자·역할어(단독/공동/주계약…)는 이름이 아니다
  const isName = (x) => x && !/^[\d.,\s-]+$/.test(x) && !/^(단독|공동|주계약|분담|대표|구성원|공동이행|공동도급)$/.test(x);
  const nm = /^\d+$/.test(first[0] || "") ? (isName(first[1]) ? first[1] : "") : (isName(first[0]) ? first[0] : "");
  const ok = !!(bz && nm);
  // 형식을 모르면 업체 수도 믿을 수 없으므로 0 (contract() 가 1 로 둔다)
  return { corp_bizno: ok ? bizno(bz) : "", corp_nm: ok ? str(nm, 120) : "", corp_n: ok ? parsed.length : 0, ok, shape };
}

export const REBID_LEAD_DAYS = 45; // 용역 계약 만료 45일 전쯤 재공고가 나온다고 본다 (재입찰 예상일)
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const addMonths = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
export const expectRebid = (end) => (end ? addDays(end, -REBID_LEAD_DAYS) : "");

/** 계약기간 문자열 → { start, end, conf }  ("2026-01-01 ~ 2026-12-31", "착수일로부터 120일", "계약일로부터 6개월") */
export function parsePeriod(raw, startHint = "") {
  const s = String(raw ?? "");
  const ds = [...s.matchAll(/(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})/g)].map((m) => normDate(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`)).filter(Boolean);
  if (ds.length >= 2) return { start: ds[0], end: ds[ds.length - 1], conf: "high" };
  const st = ds[0] || startHint;
  const dd = s.match(/(\d{1,4})\s*일/), mm = s.match(/(\d{1,3})\s*개월/), yy = s.match(/(\d{1,2})\s*년(?!\s*\d)/);
  if (st && mm) return { start: st, end: addDays(addMonths(st, Number(mm[1])), -1), conf: "mid" };
  if (st && yy && !ds.length) return { start: st, end: addDays(addMonths(st, 12 * Number(yy[1])), -1), conf: "mid" };
  if (st && dd) return { start: st, end: addDays(st, Number(dd[1]) - 1), conf: "mid" };
  return { start: st || "", end: "", conf: "" };
}

/** 계약 한 건 → contracts 행 + 진단 값(_corpOk, _corpShape: 열이 아님) */
export function contract(it, kind, now = new Date()) {
  const k = kindLabel(kind);
  const cncls = normDate(it?.cntrctCnclsDate || it?.cntrctDate);
  const start0 = normDate(it?.wbgnDate || it?.cbgnDate);
  const explicitEnd = normDate(it?.ttalScmpltDate || it?.ttalCcmpltDate || it?.dlvrTmlmt);
  const per = parsePeriod(it?.cntrctPrd, start0 || cncls);
  let end = explicitEnd, conf = explicitEnd ? "high" : per.conf;
  if (!end) end = per.end;
  if (!end && cncls && k === "용역") { end = addDays(addMonths(cncls, 12), -1); conf = "low"; }
  const corp = parseCorpList(it?.corpList);
  return {
    id: str(it?.untyCntrctNo || it?.dcsnCntrctNo || it?.cntrctRefNo, 60), kind: k,
    name: str(it?.cntrctNm || it?.cnstwkNm, 300) || "(계약명 없음)",
    org_cd: str(it?.cntrctInsttCd, 20), org: str(it?.cntrctInsttNm, 120), ntce_no: str(it?.ntceNo, 40),
    amount: int(it?.totCntrctAmt || it?.thtmCntrctAmt), cncls_dt: cncls,
    start_dt: start0 || per.start || cncls, end_dt: end || "",
    period_raw: str(it?.cntrctPrd, 120), lngtrm: str(it?.lngtrmCtnuDivNm, 20), method: str(it?.cntrctCnclsMthdNm, 60),
    corp_bizno: corp.corp_bizno, corp_nm: corp.corp_nm, corp_n: corp.corp_n || 1,
    rebid_dt: k === "용역" && end ? expectRebid(end) : "", conf: end ? conf : "",
    updated_at: now.toISOString(),
    _corpOk: corp.ok, _corpShape: corp.shape,
  };
}

// ---------------------------------------------------------------- 사전규격 · 발주계획 (DB)
export function prespec(it, kind, { hosts = [], nowKst = "" } = {}) {
  const files = [];
  for (let i = 1; i <= 5; i++) {
    const u = str(it?.[`specDocFileUrl${i}`], 1000);
    if (u) files.push({ n: str(it?.[`specDocFileNm${i}`], 200) || `규격서 ${i}`, u });
  }
  const f = filterAttach(files, hosts);
  return {
    id: str(it?.bfSpecRgstNo, 40), kind: kindLabel(kind), name: str(it?.prdctClsfcNoNm || it?.bsnsNm, 300) || "(사업명 없음)",
    org: str(it?.orderInsttNm, 120), dminstt: str(it?.rlDminsttNm, 120), org_cd: str(it?.orderInsttCd || it?.rlDminsttCd, 20),
    budget: int(it?.asignBdgtAmt), rcpt_dt: str(it?.rcptDt, 20), opnin_clse_dt: str(it?.opninRgstClseDt, 20),
    sw: yn(it?.swBizObjYn), files: f.list.length ? JSON.stringify(f.list) : null,
    bid_nos: str(it?.bidNtceNoList, 300), first_seen: nowKst, updated_at: nowKst,
    _rejected: f.rejected,
  };
}

export function orderplan(it, kind, { nowKst = "" } = {}) {
  const y = str(it?.orderYear, 4), m = String(it?.orderMnth ?? "").replace(/\D/g, "");
  return {
    id: `${str(it?.orderPlanUntyNo, 60)}-${str(it?.orderPlanSno, 10) || "0"}`, kind: kindLabel(kind),
    name: str(it?.bizNm, 300) || "(사업명 없음)", org: str(it?.orderInsttNm, 120), org_cd: str(it?.orderInsttCd, 20), dept: str(it?.deptNm, 120),
    order_ym: /^\d{4}$/.test(y) && m ? `${y}-${m.padStart(2, "0").slice(-2)}` : "",
    amount: int(it?.sumOrderAmt || it?.orderContrctAmt), method: str(it?.prcrmntMethd, 60), cntrct_mthd: str(it?.cntrctMthdNm, 60),
    rgn: str(it?.cnstwkRgnNm || it?.insttLctNm, 60), posted: yn(it?.ntceNticeYn), bid_nos: str(it?.bidNtceNoList, 300),
    ntice_dt: str(it?.nticeDt, 20), first_seen: nowKst, updated_at: nowKst,
  };
}

// ---------------------------------------------------------------- 업체 정보 (회사 프로필 자동 채움)
/** 조달업체 기본정보 → 프로필에 쓸 값만 (대표자·주소·전화·팩스 없음) */
export function corpBasic(it) {
  const s = shortRegion(it?.rgnNm);
  return {
    bizno: bizno(it?.bizno), corp_nm: str(it?.corpNm, 120), sido: REGIONS.includes(s) ? s : "", rgn_nm: str(it?.rgnNm, 60),
    mnfct: str(it?.mnfctDivNm, 40), biz_div: str(it?.corpBsnsDivNm, 40), hq: str(it?.hdoffceDivNm, 20),
    employees: int(it?.emplyeNum), opbiz_dt: normDate(it?.opbizDt),
  };
}
export function corpIndustry(it) {
  return { code: str(it?.indstrytyCd, 20), name: str(it?.indstrytyNm, 120), rep: yn(it?.rprsntIndstrytyYn), state: str(it?.indstrytyStatsNm, 40), expires: normDate(it?.vldPrdExprtDt) };
}
export function sanction(it) {
  return { bizno: bizno(it?.bizno), corp_nm: str(it?.corpNm, 120), from: normDate(it?.rsttBgnDate), to: normDate(it?.rsttEndDate), state: str(it?.rsttProgrsNm, 40), org: str(it?.insttNm, 120), law: str(it?.lawordNm, 120) };
}
/** 업종·근거법규 → HIST.indstryty 행 */
export function indstryty(it) {
  return { code: str(it?.indstrytyCd, 20), name: str(it?.indstrytyNm, 120), clsfc: str(it?.indstrytyClsfcNm, 60), incl: str(it?.inclsnLcns, 500), use_yn: str(it?.indstrytyUseYn, 1) || "Y", law: str(it?.baseLawordNm, 200) };
}

// 정규화 함수 이름표 (specs.BACKFILL 의 norm 값 → 함수). PC 에이전트가 쓴다
export const normalizers = Object.freeze({ bid, notice, award, openResult, bidder, contract, prespec, orderplan, licenseRows, regionRows, corpBasic, corpIndustry, sanction, indstryty });

// 정규화 결과에서 열이 아닌 진단 값(_로 시작)을 뺀다
export const dropDiag = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith("_")));
