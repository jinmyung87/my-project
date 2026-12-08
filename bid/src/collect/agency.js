// [WS1] 다른 기관 공고 (명세 2.6, ops/research-other-agencies.md). 순수 모듈: src/collect 만 import 한다.
// - 켜는 곳: /admin/settings 의 agency_sources (쉼표 목록, 예 "lh,d2b,self"). 기본은 모두 꺼짐.
// - Worker 크론: API 가 있는 출처(lh, d2b, kogas, kwater, bizinfo)의 최근 2일만 가볍게 받는다 (6시간마다).
// - PC 에이전트(collect_agency 작업): 조달청 자체전자조달기관 CSV(self, 15159273)와 긴 기간 수집.
// - 모든 행은 bids(src, id 접두어 '<src>:') 로 들어간다. 수자원공사는 계약만 있어 HIST.contracts 로 간다.
// - robots.txt 가 막는 사이트(한전 SRM, 도로공사, D2B 웹, S2B)는 긁지 않는다. API 와 CSV 만 쓴다.
// 필드 이름은 공식 문서를 직접 보지 못한 것이 많다 [verify]. 후보 이름을 차례로 보고, 처음 보는 응답 모양은
// 크론이 meta 'agency_fields:<src>' 에 키 이름만(값 없이) 남긴다.
import { SOURCE_HOSTS, isAllowedAttachUrl } from "./urls.js";
import { str, num, normDt, normDate, stripPersonal, digits } from "./normalize.js";
import { shortRegion, REGIONS } from "./region.js";

export { SOURCE_HOSTS };
export const AGENCY_SOURCES = ["lh", "d2b", "kogas", "kwater", "self", "bizinfo"];
export const AGENCY_LABEL = Object.freeze({ lh: "LH", d2b: "방위사업청", kogas: "한국가스공사", kwater: "한국수자원공사", self: "자체전자조달기관", bizinfo: "기업마당 지원사업" });

const pick = (o, names) => { for (const n of names) { const v = o?.[n]; if (v !== undefined && v !== null && String(v).trim() !== "") return v; } return ""; };
const ymd = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
const ym = (d) => ymd(d).slice(0, 6);

// 업무 구분 글자 → bids.kind
export function kindOf(text, fallback = "기타") {
  const s = String(text || "");
  if (/물품|구매|제조/.test(s)) return "물품";
  if (/공사|시설/.test(s)) return "공사";
  if (/용역|서비스/.test(s)) return "용역";
  return fallback;
}

// 공통: 기관 공고 한 건 → bids 행 (src·id 접두어 강제, 원문 주소는 그 출처 도메인일 때만)
export function agencyBid(src, f) {
  const no = str(f.no, 60).replace(/\s+/g, "");
  if (!no) return null;
  const url = str(f.url, 500);
  const regions = str(f.regions, 300);
  return {
    id: `${src}:${no}${f.ord ? "-" + str(f.ord, 5) : ""}`, no: `${src}:${no}`, ord: str(f.ord, 5) || "000", kind: str(f.kind, 10) || "기타",
    name: str(f.name, 300) || "(공고명 없음)", org: str(f.org, 120), dminstt: str(f.dminstt || f.org, 120),
    ntce_kind: str(f.ntce_kind, 40), contract_method: str(f.contract_method, 60), award_method: str(f.award_method, 120),
    presmpt: num(f.presmpt) != null ? Math.round(num(f.presmpt)) : null, budget: num(f.budget) != null ? Math.round(num(f.budget)) : null, lwlt_rate: null,
    category: str(f.category, 120), ntce_dt: normDt(f.ntce_dt) || str(f.ntce_dt, 20), clse_dt: normDt(f.clse_dt), openg_dt: normDt(f.openg_dt),
    url: isAllowedAttachUrl(url, SOURCE_HOSTS[src] || []) ? url : "",
    regions, licenses: str(f.licenses, 300),
    raw: null, src, attach: null, re_ntce: /재공고/.test(String(f.ntce_kind || "")) ? 1 : 0,
    bef_no: "", bf_spec_no: "", plan_no: "", org_cd: str(f.org_cd, 20), qual: null,
  };
}

// ---------------------------------------------------------------- 출처별 정규화
export function lhBid(it) {
  return agencyBid("lh", {
    no: pick(it, ["bidNum", "bidNo", "pblancNo", "ntceNo", "tndrNo"]), ord: pick(it, ["bidDegree", "bidOdr", "ntceOrd"]),
    name: pick(it, ["bidnmKor", "bidNm", "bidName", "pblancNm", "ntceNm", "tndrNm"]),
    org: "한국토지주택공사", dminstt: pick(it, ["deptNm", "zoneNm", "areaNm", "insttNm"]) || "한국토지주택공사",
    kind: kindOf(pick(it, ["bsnsDivNm", "bidDivNm", "cntrctDivNm", "bidType", "workType"]), "공사"),
    contract_method: pick(it, ["bidMethdNm", "cntrctMthdNm", "tndrMthdNm", "bidMethod"]),
    presmpt: pick(it, ["presmptPrce", "estmtPrce", "prsmpPrc", "estPrice"]), budget: pick(it, ["bssamt", "baseAmt", "bsisAmt"]),
    ntce_dt: pick(it, ["tndrbidRegDt", "regDt", "ntceDt", "pblancDt"]), clse_dt: pick(it, ["clseDt", "bidClseDt", "tndrClseDt", "submEndDt", "closeDt"]),
    openg_dt: pick(it, ["opengDt", "openDt"]), regions: pick(it, ["zoneNm", "areaNm", "rgnNm"]), url: pick(it, ["bidUrl", "detailUrl", "url"]),
  });
}
export function d2bBid(it) {
  // 나라장터 공고번호가 있는 공고는 나라장터 수집과 겹치므로 건너뛴다
  if (String(pick(it, ["g2bPblancNoOdr", "g2bPblancNo"])).trim()) return null;
  return agencyBid("d2b", {
    no: pick(it, ["pblancNo", "bidNo", "anmtNo", "dcsNo"]), ord: pick(it, ["pblancOdr", "bidOdr"]),
    name: pick(it, ["bidNm", "pblancNm", "anmtNm", "rpstPrdlstNm"]), org: pick(it, ["orntNm", "ornt", "dmndInsttNm"]) || "방위사업청",
    kind: kindOf(pick(it, ["bsnsDivNm", "cntrctKndNm", "pblancKndNm"]), "물품"), contract_method: pick(it, ["cntrctMthdNm", "bidMthdNm"]),
    presmpt: pick(it, ["budgetAmount", "bdgtAmt", "presmptPrce", "estmtAmt"]),
    ntce_dt: pick(it, ["anmtDate", "pblancDate", "ntceDt"]), clse_dt: pick(it, ["biddocPresentnClosDt", "bidClseDt", "clseDt", "tndrClosDt"]),
    openg_dt: pick(it, ["opengDate", "opengDt"]), url: pick(it, ["url", "detailUrl"]),
  });
}
export function kogasBid(it) {
  if (/^Y/i.test(String(pick(it, ["CANCEL_YN", "cancelYn"])))) return null;
  return agencyBid("kogas", {
    no: pick(it, ["NOTICE_CODE", "noticeCode", "BID_NO", "bidNo"]), name: pick(it, ["NOTICE_NAME", "noticeName", "BID_NAME"]),
    org: "한국가스공사", kind: kindOf(pick(it, ["WORK_TYPE", "BID_TYPE", "workType"]), "물품"),
    contract_method: pick(it, ["CONTRACT_METHOD", "contractMethod"]), presmpt: pick(it, ["ESTIMATE_PRICE", "BASE_PRICE"]),
    ntce_dt: pick(it, ["DOCDATE", "NOTICE_DATE", "docDate"]), clse_dt: pick(it, ["CLOSE_DATE", "BID_CLOSE_DATE", "closeDate"]),
    openg_dt: pick(it, ["OPEN_DATE", "BID_OPEN_DATE", "openDate"]),
  });
}
export function bizinfoItem(it) {
  const period = String(pick(it, ["reqstBeginEndDe", "reqstDt"]));
  const ds = [...period.matchAll(/(\d{4})[-.]?(\d{2})[-.]?(\d{2})/g)].map((m) => `${m[1]}-${m[2]}-${m[3]}`);
  return agencyBid("bizinfo", {
    no: pick(it, ["pblancId", "seq"]), name: pick(it, ["pblancNm", "title"]), org: pick(it, ["jrsdInsttNm", "author"]), dminstt: pick(it, ["excInsttNm", "jrsdInsttNm"]),
    kind: "지원사업", category: pick(it, ["pldirSportRealmLclasCodeNm", "lcategory"]), ntce_dt: pick(it, ["creatPnttm", "pubDate"]),
    clse_dt: ds[1] ? `${ds[1]} 23:59:59` : "", url: (() => { const u = String(pick(it, ["pblancUrl", "link"])); return u.startsWith("/") ? `https://www.bizinfo.go.kr${u}` : u; })(),
  });
}
/** 수자원공사 계약 → HIST.contracts 행 (id 접두어 kwater:) */
export function kwaterContract(it, now = new Date()) {
  const id = str(pick(it, ["cntrctNo", "contNo", "cntrctNum"]), 60);
  if (!id) return null;
  const s = normDate(pick(it, ["cntrctBgnDt", "cntrctStDt", "beginDt"])), e = normDate(pick(it, ["cntrctEndDt", "cntrctEdDt", "endDt"]));
  const kind = kindOf(pick(it, ["cntrctSe", "cntrctDivNm", "gubun"]), "용역");
  return {
    id: `kwater:${id}`, kind, name: str(pick(it, ["cntrctNm", "contNm"]), 300) || "(계약명 없음)", org_cd: "", org: "한국수자원공사", ntce_no: "",
    amount: num(pick(it, ["cntrctAmt", "contAmt"])) != null ? Math.round(num(pick(it, ["cntrctAmt", "contAmt"]))) : null,
    cncls_dt: normDate(pick(it, ["cntrctDt", "contDt"])), start_dt: s, end_dt: e, period_raw: "", lngtrm: "", method: str(pick(it, ["cntrctMthd", "contMthd"]), 60),
    corp_bizno: (() => { const d = digits(pick(it, ["bizrno", "bizno", "entrpsBizrno"])); return d.length === 10 ? d : ""; })(),
    corp_nm: str(pick(it, ["entrpsNm", "corpNm", "cntrctEntrpsNm"]), 120), corp_n: 1,
    rebid_dt: "", conf: e ? "high" : "", updated_at: now.toISOString(),
  };
}

// 자체전자조달기관 CSV (15159273) 한 줄 (머리글 이름 → 값) → bids 행. 개찰 칸(업체명·투찰금액 등)은 버린다
export function selfCsvRow(r) {
  return agencyBid("self", {
    no: pick(r, ["공고번호", "입찰공고번호", "bidNtceNo"]), ord: pick(r, ["공고차수", "차수"]),
    name: pick(r, ["공고명", "입찰공고명", "bidNtceNm"]), org: pick(r, ["공고기관", "공고기관명"]), dminstt: pick(r, ["수요기관", "수요기관명"]),
    kind: kindOf(pick(r, ["업무구분", "업무구분명", "입찰구분"]), "기타"), contract_method: pick(r, ["계약방법", "계약체결방법"]),
    presmpt: pick(r, ["추정가격"]), budget: pick(r, ["배정예산", "예산금액"]),
    ntce_dt: pick(r, ["공고일시", "게시일시", "공고일자"]), clse_dt: pick(r, ["입찰마감일시", "마감일시"]), openg_dt: pick(r, ["개찰일시"]),
    licenses: pick(r, ["면허업종제한목록", "업종제한"]), regions: pick(r, ["제한지역목록", "지역제한"]), ntce_kind: pick(r, ["공고종류", "공고구분"]),
    category: pick(r, ["연계시스템", "시스템명", "기관시스템명"]),
  });
}

/** CSV 문자열 → 머리글 객체 배열 (RFC 4180: 따옴표·줄바꿈 포함 칸 처리). 첫 줄이 머리글 */
export function parseCsv(text, maxRows = 200000) {
  const s = String(text || "").replace(/^﻿/, "");
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = ""; rows.push(row); row = [];
      if (rows.length > maxRows) break;
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map((h) => h.trim());
  return rows.filter((r) => r.some((x) => x.trim() !== "")).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

// ---------------------------------------------------------------- 출처 명세
// url: 엔드포인트 (관리자가 settings.agency_url_<src> 로 덮어쓸 수 있다. apis.data.go.kr / www.bizinfo.go.kr 만 허용) [verify]
// key: 인증키 환경 변수 이름 (없으면 공공데이터포털 공통 키 G2B_SERVICE_KEY). bizinfo 는 BIZINFO_KEY 가 꼭 있어야 한다.
// params(from, to): 기간 변수. table: 쓰는 곳. worker: Worker 크론이 받는지 (self 는 CSV 라 PC 만)
export const AGENCY_SPECS = Object.freeze({
  lh: { label: "LH 입찰공고", portal: "15159012", worker: true, url: "https://apis.data.go.kr/B552555/OpenBidInfoList", keyParam: "serviceKey", key: "LH_SERVICE_KEY",
    params: (a, b) => ({ tndrbidRegDtStart: ymd(a), tndrbidRegDtEnd: ymd(b) }), db: "DB", table: "bids", norm: lhBid },
  d2b: { label: "방위사업청 입찰공고", portal: "15158416", worker: true, url: "https://apis.data.go.kr/1690000/BidPblancInfoService/getDmstcCmpetBidPblancList", keyParam: "serviceKey", key: "D2B_SERVICE_KEY",
    params: (a, b) => ({ anmtDateBegin: ymd(a), anmtDateEnd: ymd(b) }), db: "DB", table: "bids", norm: d2bBid },
  kogas: { label: "가스공사 입찰정보", portal: "15157366", worker: true, url: "https://apis.data.go.kr/B551210/bidInfoList2/getBidInfoList2", keyParam: "serviceKey", key: "KOGAS_SERVICE_KEY",
    params: (a, b) => ({ DOCDATE_START: ymd(a), DOCDATE_END: ymd(b) }), db: "DB", table: "bids", norm: kogasBid },
  kwater: { label: "수자원공사 계약정보", portal: "15101620", worker: true, url: "https://apis.data.go.kr/B500001/ebid/cntrct3/list", keyParam: "serviceKey", key: "KWATER_SERVICE_KEY",
    params: (a, b) => ({ searchDt: ym(b) }), db: "HIST", table: "contracts", norm: kwaterContract },
  bizinfo: { label: "기업마당 지원사업", portal: "bizinfo", worker: true, url: "https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do", keyParam: "crtfcKey", key: "BIZINFO_KEY", keyRequired: true, noPaging: true, noType: true,
    params: () => ({ dataType: "json", searchCnt: "200" }), db: "DB", table: "bids", norm: bizinfoItem },
  self: { label: "자체전자조달기관 공고 (CSV)", portal: "15159273", worker: false, file: "https://www.data.go.kr/data/15159273/fileData.do", db: "DB", table: "bids", norm: selfCsvRow },
});

// 관리자가 덮어쓰는 엔드포인트 주소 검사 (https + 두 호스트만)
const URL_HOSTS = ["apis.data.go.kr", "www.bizinfo.go.kr"];
export function agencyUrl(src, override = "") {
  const o = String(override || "").trim();
  if (o) { try { const u = new URL(o); if (u.protocol === "https:" && URL_HOSTS.includes(u.hostname) && !u.search && !u.username && !u.port) return u.toString().replace(/\/$/, ""); } catch {} }
  return AGENCY_SPECS[src]?.url || "";
}

// settings.agency_sources 값 → 알려진 출처 배열
export const enabledSources = (v) => [...new Set(String(v || "").split(/[\s,]+/).map((s) => s.trim()).filter((s) => AGENCY_SOURCES.includes(s)))];

// 처음 보는 응답 모양을 남길 때: 키 이름만, 개인 정보 키는 빼고
export const fieldNames = (items) => [...new Set((items || []).slice(0, 5).flatMap((it) => Object.keys(stripPersonal(it || {}))))].sort().slice(0, 60);

// 지역 문자열 → 시/도 약칭 목록 (CSV 제한지역목록 등)
export const sidoList = (s) => [...new Set(String(s || "").split(/[,/|]/).map((x) => shortRegion(x)).filter((x) => REGIONS.includes(x)))];
