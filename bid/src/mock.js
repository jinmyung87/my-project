// G2B_MOCK=1 일 때 사용하는 가짜 응답 (공식 명세의 필드명·형식 그대로). 로컬 테스트 전용.
// [WS1] 확장: 낙찰·개찰·투찰업체·유찰·재입찰, 계약(corpList 두 형식), 사전규격, 발주계획, 사용자정보, 업종, 다른 기관.
//  - 개인 정보 필드(담당자 이름·이메일·대표자·주소)를 일부러 넣는다: 정규화에서 빠지는지 시험한다.
//  - 첨부 주소에 허용되지 않는 주소(사설 IP, javascript:, http:)를 섞는다: 버려지는지 시험한다.
//  - XSS 문자열은 사전규격·발주계획 이름과 첨부 파일 이름에만 넣는다 (기존 e2e 의 공고 8건은 그대로).
//  - _force=<모드> (not_enabled | quota | error | big): 크론이 meta 'mock_force' 를 보고 붙인다.
const SAMPLES = [
  ["용역", "2027년 청사 시설물 청소용역", "서울특별시 강남구", "제한경쟁", 129834000, "건물청소서비스", ["서울특별시"], "건물위생관리업"],
  ["용역", "홈페이지 유지관리 및 보안취약점 점검 용역", "부산광역시 해운대구", "일반경쟁", 48000000, "웹사이트유지보수서비스", [], "소프트웨어사업자"],
  ["물품", "사무용 노트북 구매(50대)", "한국전력공사", "일반경쟁", 72500000, "노트북컴퓨터", [], ""],
  ["공사", "○○초등학교 외벽 도장공사", "경기도교육청", "제한경쟁", 310000000, "도장공사", ["경기도"], "실내건축공사업"],
  ["용역", "2027년 도로변 가로수 전정 및 병해충 방제 용역", "대구광역시 수성구", "제한경쟁", 85000000, "조경관리서비스", ["대구광역시"], "조경식재·시설물공사업"],
  ["물품", "CCTV 카메라 및 저장장치 구매설치", "부산광역시 북구", "제한경쟁", 154000000, "영상감시장치", ["부산광역시"], ""],
  ["용역", "구정 홍보영상 제작 용역", "서울특별시 마포구", "일반경쟁", 27000000, "동영상제작서비스", [], ""],
  ["공사", "하수관로 정비공사", "충청남도 아산시", "제한경쟁", 1250000000, "하수도공사", ["충청남도"], "토목공사업"],
];
export const XSS = "<img src=x onerror=alert(1)>";
const KIND_OF_OP = [["Thng", "물품"], ["Servc", "용역"], ["Cnstwk", "공사"], ["Frgcpt", "외자"]];
// 오퍼레이션 이름 끝(버전 접미사 02 제외)의 종류 글자로 판단한다 (getPublicPrcureThngInfoServc 는 용역)
const kindOfOp = (op) => (KIND_OF_OP.find(([s]) => String(op).replace(/02$/, "").endsWith(s)) || [])[1] || "";

const bidNo = (bgn, i) => `R${bgn.slice(2, 4)}BK${String(90000000 + Number(bgn.slice(4, 8)) * 10 + i).slice(-8)}`;
function item(i, bgn) {
  const s = SAMPLES[i % SAMPLES.length];
  const day = `${bgn.slice(0, 4)}-${bgn.slice(4, 6)}-${bgn.slice(6, 8)}`;
  const d = new Date(`${day}T09:00:00Z`);
  const plus = (n) => new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10);
  const no = bidNo(bgn, i);
  const file = `https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?bidPbancNo=${no}&bidPbancOrd=000&fileSeq=`;
  return {
    kind: s[0],
    row: {
      bidNtceNo: no, bidNtceOrd: "000", reNtceYn: i === 7 ? "Y" : "N", befBidBbancNo: i === 7 ? `R${bgn.slice(2, 4)}BK00000007` : "", ntceKindNm: "등록공고",
      bidNtceDt: `${day} 10:${String(10 + i).padStart(2, "0")}:00`, bidNtceNm: s[1],
      ntceInsttNm: s[2], dminsttNm: s[2], ntceInsttCd: `B55${String(1000 + i)}`, dminsttCd: `D11${String(1000 + i)}`, cntrctCnclsMthdNm: s[3],
      bidClseDt: `${plus(7)} 10:00:00`, opengDt: `${plus(7)} 11:00:00`, bidQlfctRgstDt: `${plus(6)} 18:00:00`, bidBeginDt: `${plus(1)} 09:00:00`,
      presmptPrce: String(s[4]), asignBdgtAmt: String(Math.round(s[4] * 1.1)),
      sucsfbidLwltRate: "87.745", sucsfbidMthdNm: "적격심사제-추정가격 2억원 미만인 용역",
      pubPrcrmntClsfcNm: s[5],
      bidNtceDtlUrl: `https://www.g2b.go.kr/link/PNPE027_01/single/?bidPbancNo=${no}&bidPbancOrd=000`,
      // 개인 정보 (저장하면 안 된다)
      ntceInsttOfclNm: "홍길동", ntceInsttOfclTelNo: "02-123-4567", ntceInsttOfclEmailAdrs: "hong@example.go.kr", exctvNm: "김집행", dminsttOfclEmailAdrs: "kim@example.go.kr",
      // 참가자격
      indstrytyLmtYn: s[7] ? "Y" : "N", bidPrtcptLmtYn: "N", prdctClsfcLmtYn: s[0] === "물품" ? "Y" : "N", mnfctYn: "N", dsgntCmptYn: "N", arsltCmptYn: "N",
      pqEvalYn: s[0] === "공사" && s[4] > 1e9 ? "Y" : "N", tpEvalYn: "N", rgnLmtBidLocplcJdgmBssNm: s[6].length ? "본사 소재지" : "",
      cmmnSpldmdCorpRgnLmtYn: "N", rgnDutyJntcontrctRt: s[0] === "공사" ? "40" : "", jntcontrctDutyRgnNm1: s[0] === "공사" ? s[6][0] || "" : "",
      bfSpecRgstNo: i === 1 ? "R26BD00000001" : "", orderPlanUntyNo: i === 4 ? "R26DD00000004" : "",
      // 첨부: 첫 칸은 정상, 나머지는 버려져야 하는 주소 (XSS 파일 이름 포함)
      ntceSpecDocUrl1: file + "1", ntceSpecFileNm1: "제안요청서.hwpx",
      ntceSpecDocUrl2: i === 0 ? "https://10.0.0.1/secret.hwp" : file + "2", ntceSpecFileNm2: i === 0 ? "사설주소.hwp" : `${XSS}과업지시서.pdf`,
      ntceSpecDocUrl3: i === 0 ? "javascript:alert(1)" : "", ntceSpecFileNm3: i === 0 ? "스크립트.hwp" : "",
      ntceSpecDocUrl4: i === 0 ? "http://www.g2b.go.kr/x.hwp" : "", ntceSpecFileNm4: i === 0 ? "평문.hwp" : "",
      stdNtceDocUrl: file + "9",
      _regions: s[6], _license: s[7],
    },
  };
}
const allBids = (bgn) => SAMPLES.map((_, i) => item(i, bgn));

const iso = (bgn, h = 11) => `${bgn.slice(0, 4)}-${bgn.slice(4, 6)}-${bgn.slice(6, 8)} ${String(h).padStart(2, "0")}:00:00`;

// [기초금액] 조회 기간의 날마다 그날 공고(공고번호가 날짜로 정해진다)의 기초금액을 한 행씩. 적는 법을 일부러 섞는다:
//   물품 "-2"/"2", 용역 "-3"/"+3", 공사 "97"/"103", 홈페이지 용역은 소수 금액. 응답마다 끝에 읽을 수 없는 행이 하나 들어 있다
const daysIn = (qs) => {
  const day = (k, d) => { const s = qs.get(k) || d; return Date.parse(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00Z`); };
  const out = [];
  for (let t = day("inqryBgnDt", "202601010000"), end = day("inqryEndDt", qs.get("inqryBgnDt") || "202601010000"); t <= end && out.length < 31; t += 864e5) out.push(new Date(t).toISOString().slice(0, 10).replace(/-/g, "") + "0000");
  return out;
};
function basisOps(op, qs) {
  const k = kindOfOp(op.replace(/BsisAmount$/, "")), [lo, hi] = { 물품: ["-2", "2"], 용역: ["-3", "+3"], 공사: ["97", "103"] }[k] || ["", ""];
  const rows = daysIn(qs).flatMap((bgn) => SAMPLES.map((s, i) => ({ s, i })).filter(({ s }) => s[0] === k).map(({ s, i }) => ({
    bidNtceNo: bidNo(bgn, i), bidNtceOrd: "000", bidClsfcNo: "0", bidNtceNm: s[1], bssamt: i === 1 ? "52800000.4" : String(Math.round(s[4] * 1.1)), bssamtOpenDt: iso(bgn, 14),
    rsrvtnPrceRngBgnRate: lo, rsrvtnPrceRngEndRate: hi, evlBssAmt: "", ofclNm: "홍길동",
  })));
  return [...rows, { bidNtceNo: bidNo(daysIn(qs)[0], 9), bidNtceOrd: "000", bidClsfcNo: "0", bidNtceNm: "금액을 읽을 수 없는 공고", bssamt: "별도 공고", bssamtOpenDt: "-", rsrvtnPrceRngBgnRate: "협의", rsrvtnPrceRngEndRate: "", evlBssAmt: "" }];
}
// 공사 A값: 하수관로 공사는 적용(품질관리비 포함), 외벽 도장공사는 적용하지 않음
function avalOps(qs) {
  const none = { npnInsrprm: "", mrfnHealthInsrprm: "", rtrfundNon: "", odsnLngtrmrcprInsrprm: "", sftyMngcst: "", sftyChckMngcst: "", qltyMngcst: "", qltyMngcstAObjYn: "" };
  return daysIn(qs).flatMap((bgn) => [
    { bidNtceNo: bidNo(bgn, 3), bidNtceOrd: "000", bidClsfcNo: "0", bidPrceCalclAYn: "N", ...none },
    { bidNtceNo: bidNo(bgn, 7), bidNtceOrd: "000", bidClsfcNo: "0", bidPrceCalclAYn: "Y", npnInsrprm: "18000000", mrfnHealthInsrprm: "14180000", rtrfundNon: "9200000", odsnLngtrmrcprInsrprm: "1836310", sftyMngcst: "24000000", sftyChckMngcst: "3500000", qltyMngcst: "6000000", qltyMngcstAObjYn: "Y" },
  ]);
}

// ---------------------------------------------------------------- 오퍼레이션별 응답
function bidOps(op, qs) {
  if (op.endsWith("BsisAmount")) return basisOps(op, qs);
  if (op.endsWith("BidPrceCalclAInfo")) return avalOps(qs);
  const bgn = qs.get("inqryBgnDt") || "202601010000";
  const all = allBids(bgn);
  if (op.includes("PrtcptPsblRgn"))
    return all.flatMap((x) => x.row._regions.map((r, k) => ({ bidNtceNo: x.row.bidNtceNo, bidNtceOrd: "000", lmtSno: String(k + 1), prtcptPsblRgnNm: r })));
  if (op.includes("LicenseLimit"))
    return all.filter((x) => x.row._license).map((x) => ({ bidNtceNo: x.row.bidNtceNo, bidNtceOrd: "000", lmtGrpNo: "1", lmtSno: "1", lcnsLmtNm: x.row._license, permsnIndstrytyList: "" }));
  const k = kindOfOp(op);
  return all.filter((x) => x.kind === k).map((x) => x.row);
}

// 낙찰·개찰: 같은 날짜(inqryBgnDt) 기준 공고번호와 맞춘다. 1=유찰, 7=재입찰, 2=낙찰(노트북), 그 밖은 개찰완료
function scsbidOps(op, qs) {
  const bgn = qs.get("inqryBgnDt") || "202601010000";
  const k = kindOfOp(op);
  const rows = SAMPLES.map((s, i) => ({ s, i })).filter(({ s }) => s[0] === k);
  if (op.startsWith("getScsbidListSttus")) {
    return rows.filter(({ i }) => i === 2 || i === 5).map(({ s, i }) => ({
      bidNtceNo: bidNo(bgn, i), bidNtceOrd: "000", bidClsfcNo: "0", rbidNo: "000", bidNtceNm: s[1], prtcptCnum: "7",
      bidwinnrNm: i === 2 ? "(주)테스트상사" : "에이원시스템(주)", bidwinnrBizno: i === 2 ? "123-45-67890" : "2208112345",
      bidwinnrCeoNm: "김대표", bidwinnrAdrs: "서울특별시 어딘가 1", bidwinnrTelNo: "010-1111-2222", fnlSucsfCorpOfcl: "박담당",
      sucsfbidAmt: String(Math.round(s[4] * 0.88)), sucsfbidRate: "88.123", rlOpengDt: iso(bgn), dminsttCd: `D11${1000 + i}`, dminsttNm: s[2], rgstDt: iso(bgn, 12),
    }));
  }
  if (op.startsWith("getOpengResultListInfo") && k) {
    return rows.map(({ s, i }) => ({
      bidNtceNo: bidNo(bgn, i), bidNtceOrd: "000", bidClsfcNo: "0", [k === "물품" ? "rbidNtceNo" : "rbidNo"]: "000", bidNtceNm: s[1],
      opengDt: iso(bgn), prtcptCnum: i === 1 ? "1" : "5", dminsttCd: `D11${1000 + i}`, dminsttNm: s[2],
      progrsDivCdNm: i === 1 ? "유찰" : i === 7 ? "재입찰" : i === 3 ? "개찰진행상태미정" : "개찰완료",
      opengCorpInfo: "(주)1순위^1112233333^이대표^1000000^88.5", inptDt: iso(bgn, 12),
    }));
  }
  if (op === "getOpengResultListInfoOpengCompt") {
    const no = qs.get("bidNtceNo") || "";
    return [1, 2, 3].map((r) => ({ bidNtceNo: no, bidNtceOrd: "000", rbidNo: "000", opengRank: String(r), prcbdrBizno: `11122${String(33330 + r)}`, prcbdrNm: `투찰업체${r}(주)`, prcbdrCeoNm: "최대표", bidprcAmt: String(1000000 - r * 1000), bidprcrt: String(88 - r / 10), bidprcDt: "2026-12-01 10:00:00" }));
  }
  if (op === "getOpengResultListInfoFailing") return [{ bidNtceNo: qs.get("bidNtceNo") || "", bidNtceOrd: "000", rbidNo: "000", nobidRsn: "참가자 1인으로 유찰", opengRsltDivNm: "유찰" }];
  if (op === "getOpengResultListInfoRebid") return [{ bidNtceNo: qs.get("bidNtceNo") || "", bidNtceOrd: "000", rbidNo: "001", rbidRsn: "예정가격 초과", opengRsltDivNm: "재입찰" }];
  return [];
}

// 계약 3건: corpList 두 형식 + 알 수 없는 형식 하나
function cntrctOps(op, qs) {
  const bgn = qs.get("inqryBgnDt") || "202601010000";
  const k = kindOfOp(op);
  const y = Number(bgn.slice(0, 4));
  const all = [
    { k: "용역", untyCntrctNo: `${bgn.slice(0, 8)}001`, cntrctNm: "2026년 청사 청소용역", cntrctInsttCd: "D111000", cntrctInsttNm: "서울특별시 강남구", ntceNo: bidNo(bgn, 0),
      totCntrctAmt: "120000000", cntrctCnclsDate: `${y}-01-02`, cntrctPrd: `${y}-01-01 ~ ${y}-12-31`, wbgnDate: `${y}-01-01`, ttalScmpltDate: `${y}-12-31`, lngtrmCtnuDivNm: "",
      cntrctCnclsMthdNm: "제한경쟁", corpList: "[1^(주)깨끗한세상^단독^홍대표^1234567890^100]" },
    { k: "공사", untyCntrctNo: `${bgn.slice(0, 8)}002`, cnstwkNm: "하수관로 정비공사", cntrctInsttCd: "D111007", cntrctInsttNm: "충청남도 아산시", ntceNo: "",
      totCntrctAmt: "1100000000", cntrctCnclsDate: `${y}-03-10`, cntrctPrd: "착공일로부터 300일", cbgnDate: `${y}-03-15`, lngtrmCtnuDivNm: "장기계속",
      cntrctCnclsMthdNm: "일반경쟁", corpList: "[1^한빛건설(주)^주계약^이대표^2208112345^60],[2^두리토건^공동^박대표^3018112345^40]" },
    { k: "물품", untyCntrctNo: `${bgn.slice(0, 8)}003`, cntrctNm: "노트북 구매", cntrctInsttCd: "D111002", cntrctInsttNm: "한국전력공사", ntceNo: bidNo(bgn, 2),
      totCntrctAmt: "70000000", cntrctCnclsDate: `${y}-02-01`, cntrctPrd: "계약일로부터 30일", dlvrTmlmt: "", cntrctCnclsMthdNm: "일반경쟁",
      corpList: "알수없는형식|김대표|01012345678" },
  ];
  return all.filter((r) => r.k === k).map(({ k: _k, ...r }) => r);
}

function prespecOps(op, qs) {
  const bgn = qs.get("inqryBgnDt") || "202601010000";
  const k = kindOfOp(op);
  const no = { 물품: 1, 용역: 2, 공사: 3, 외자: 4 }[k] || 9;
  const f = `https://www.g2b.go.kr/pn/pnp/pnpe/SpecFile/download.do?bfSpecRgstNo=R26BD0000000${no}&seq=`;
  return [{
    bfSpecRgstNo: `R${bgn.slice(2, 4)}BD${bgn.slice(4, 8)}000${no}`, bsnsDivNm: k, refNo: "", prdctClsfcNoNm: no === 2 ? `${XSS} 2027년 통합유지관리 사전규격` : `${k} 사전규격 공개 ${no}`,
    orderInsttNm: "조달청", orderInsttCd: "1230000", rlDminsttNm: "서울특별시 강남구", asignBdgtAmt: String(50000000 * no), rcptDt: iso(bgn, 9), opninRgstClseDt: iso(bgn, 18),
    ofclNm: "정담당", ofclTelNo: "02-999-9999", swBizObjYn: k === "용역" ? "Y" : "N",
    specDocFileUrl1: f + "1", specDocFileNm1: "규격서.hwpx", specDocFileUrl2: "http://evil.example/x.hwp", specDocFileUrl3: "https://192.168.0.1/a.pdf",
    bidNtceNoList: "", rgstDt: iso(bgn, 9),
  }];
}

function planOps(op, qs) {
  const bgn = qs.get("inqryBgnDt") || "202601010000";
  const k = kindOfOp(op);
  const no = { 물품: 1, 용역: 2, 공사: 3, 외자: 4 }[k] || 9;
  const ym = qs.get("orderBgnYm") || bgn.slice(0, 6);
  return [{
    orderPlanUntyNo: `R${bgn.slice(2, 4)}DD${bgn.slice(4, 8)}00${no}`, orderPlanSno: "1", orderYear: ym.slice(0, 4), orderMnth: String(Number(ym.slice(4, 6))),
    orderInsttCd: "6110000", orderInsttNm: "서울특별시", deptNm: "총무과", ofclNm: "최담당", telNo: "02-555-5555",
    bizNm: no === 3 ? `${XSS}<b>청사 리모델링 공사</b>` : `${k} 발주계획 ${no}`, bsnsDivNm: k, prcrmntMethd: "조달요청", cntrctMthdNm: "일반경쟁",
    sumOrderAmt: String(100000000 * no), cnstwkRgnNm: k === "공사" ? "서울특별시 중구" : "", ntceNticeYn: "N", bidNtceNoList: "", nticeDt: iso(bgn, 10),
  }];
}

function usrOps(op, qs) {
  const bizno = (qs.get("bizno") || "1234567890").replace(/\D/g, "");
  if (op.startsWith("getPrcrmntCorpBasicInfo")) return [{ bizno, corpNm: "(주)테스트상사", ceoNm: "김대표", adrs: "서울특별시 강남구 테헤란로 1", dtlAdrs: "101호", zip: "06000", telNo: "02-111-1111", faxNo: "02-111-1112", rgnCd: "11", rgnNm: "서울특별시", mnfctDivNm: "제조", corpBsnsDivNm: "중소기업", hdoffceDivNm: "본사", emplyeNum: "12", opbizDt: "2015-03-01 00:00:00" }];
  if (op.startsWith("getPrcrmntCorpIndstrytyInfo")) return [
    { bizno, indstrytyCd: "1162", indstrytyNm: "건물위생관리업", indstrytyStatsNm: "정상", rprsntIndstrytyYn: "Y", vldPrdExprtDt: "2029-12-31" },
    { bizno, indstrytyCd: "1468", indstrytyNm: "소프트웨어사업자", indstrytyStatsNm: "정상", rprsntIndstrytyYn: "N", vldPrdExprtDt: "" },
  ];
  if (op.startsWith("getUnptRsttCorpInfo")) return bizno === "9999999999" ? [{ bizno, corpNm: "(주)제재중", rsttBgnDate: "2026-11-01", rsttEndDate: "2027-05-01", rsttProgrsNm: "제재중", insttNm: "조달청", lawordNm: "국가계약법" }] : [];
  return [];
}
const indOps = () => [
  { indstrytyClsfcCd: "1", indstrytyClsfcNm: "전문공사", indstrytyCd: "4991", indstrytyNm: "실내건축공사업", indstrytyUseYn: "Y", baseLawordNm: "건설산업기본법", inclsnLcns: "" },
  { indstrytyClsfcCd: "2", indstrytyClsfcNm: "용역", indstrytyCd: "1162", indstrytyNm: "건물위생관리업", indstrytyUseYn: "Y", baseLawordNm: "공중위생관리법", inclsnLcns: "" },
];

function agencyOps(svc, qs) {
  const day = (qs.get("tndrbidRegDtStart") || qs.get("anmtDateBegin") || qs.get("DOCDATE_START") || "20260101").slice(0, 8);
  const d = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
  if (svc === "lh") return [{ bidNum: `LH${day}01`, bidnmKor: "LH 임대주택 단지 조경공사", deptNm: "경기지역본부", bsnsDivNm: "공사", bidMethdNm: "전자입찰", presmptPrce: "450000000", tndrbidRegDt: `${d} 09:00`, clseDt: `${day}1800`, zoneNm: "경기도", bidUrl: "https://ebid.lh.or.kr/x?no=1" }];
  if (svc === "d2b") return [
    { pblancNo: `D2B${day}1`, pblancOdr: "1", bidNm: "전투화 구매", orntNm: "방위사업청", bsnsDivNm: "물품", budgetAmount: "300000000", anmtDate: d, biddocPresentnClosDt: `${d} 10:00`, g2bPblancNoOdr: "" },
    { pblancNo: `D2B${day}2`, bidNm: "나라장터와 겹치는 공고", orntNm: "방위사업청", g2bPblancNoOdr: "R26BK00000001-000" },
  ];
  if (svc === "kogas") return [{ NOTICE_CODE: `KG${day}`, NOTICE_NAME: "배관 점검 용역", WORK_TYPE: "용역", CONTRACT_METHOD: "제한경쟁", DOCDATE: d, CLOSE_DATE: `${d} 17:00`, CANCEL_YN: "N" }];
  if (svc === "kwater") return [{ cntrctNo: `KW${day}`, cntrctNm: "정수장 시설 유지관리 용역", cntrctAmt: "90000000", cntrctDt: d, cntrctBgnDt: d, cntrctEndDt: `${Number(day.slice(0, 4)) + 1}-01-31`, entrpsNm: "물관리(주)", bizrno: "5558812345", rprsntvNm: "정대표", cntrctSe: "용역" }];
  if (svc === "bizinfo") return [{ pblancId: "PBLN_000000000000001", pblancNm: "2027년 중소기업 판로 지원사업", pblancUrl: "/web/lay1/bbs/S1T122C128/AS/74/view.do?pblancId=PBLN_000000000000001", jrsdInsttNm: "중소벤처기업부", excInsttNm: "중소기업유통센터", reqstBeginEndDe: "2026-12-01 ~ 2026-12-31", creatPnttm: "2026-12-01 09:00:00" }];
  return [];
}

const SVC_PATHS = [
  ["/ad/BidPublicInfoService", "bid"], ["/as/ScsbidInfoService", "scsbid"], ["/ao/CntrctInfoService", "cntrct"], ["/ao/HrcspSsstndrdInfoService", "prespec"],
  ["/ao/OrderPlanSttusService", "plan"], ["/ao/UsrInfoService", "usr"], ["/ao/IndstrytyBaseLawrgltInfoService", "ind"],
  ["/B552555/", "lh"], ["/1690000/", "d2b"], ["/B551210/", "kogas"], ["/B500001/", "kwater"], ["bizinfo.go.kr", "bizinfo"],
];
export const mockServiceOf = (url) => (SVC_PATHS.find(([p]) => String(url).includes(p)) || [])[1] || "";

const jsonRes = (items, total = items.length, code = "00", msg = "정상") =>
  new Response(JSON.stringify({ response: { header: { resultCode: code, resultMsg: msg }, body: { items, numOfRows: 999, pageNo: 1, totalCount: total } } }), { headers: { "content-type": "application/json" } });
const gatewayErr = (reason, code) =>
  new Response(`<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>${reason}</returnAuthMsg><returnReasonCode>${code}</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>`, { headers: { "content-type": "text/xml" } });

/** 주소 하나를 받아 가짜 응답을 돌려준다 (fetch 와 같은 모양). force: { <service>: 모드 } */
export async function mockFetchUrl(url, _init, force = {}) {
  const u = new URL(String(url));
  const svc = mockServiceOf(url);
  const op = u.pathname.split("/").pop() || "";
  const qs = u.searchParams;
  const mode = qs.get("_force") || force[svc] || "";
  if (mode === "not_enabled") return gatewayErr("SERVICE_KEY_IS_NOT_REGISTERED_ERROR", "30");
  if (mode === "quota") return gatewayErr("LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR", "22");
  if (mode === "error") return new Response("upstream down", { status: 502 });
  // 실제 API 처럼: 입찰·낙찰·계약은 달력 날짜로 7일까지만 물을 수 있다
  if (["bid", "scsbid", "cntrct"].includes(svc) && qs.get("inqryBgnDt") && qs.get("inqryEndDt")) {
    const d = (k) => Date.parse(qs.get(k).slice(0, 8).replace(/^(....)(..)(..)$/, "$1-$2-$3"));
    if ((d("inqryEndDt") - d("inqryBgnDt")) / 864e5 + 1 > 7) return jsonRes([], 0, "07", "입력범위값 초과 에러");
  }
  if (mode === "big") {
    const a = qs.get("inqryBgnDt") || "", b = qs.get("inqryEndDt") || "";
    const span = a && b ? Date.parse(`${b.slice(0, 4)}-${b.slice(4, 6)}-${b.slice(6, 8)}T${b.slice(8, 10)}:${b.slice(10, 12)}:00Z`) - Date.parse(`${a.slice(0, 4)}-${a.slice(4, 6)}-${a.slice(6, 8)}T${a.slice(8, 10)}:${a.slice(10, 12)}:00Z`) : 0;
    if (span > 864e5) return jsonRes([], 30000);
  }
  let items = [];
  if (svc === "bid") items = bidOps(op.replace(/02$/, ""), qs);
  else if (svc === "scsbid") items = scsbidOps(op, qs);
  else if (svc === "cntrct") items = cntrctOps(op, qs);
  else if (svc === "prespec") items = prespecOps(op, qs);
  else if (svc === "plan") items = planOps(op, qs);
  else if (svc === "usr") items = usrOps(op, qs);
  else if (svc === "ind") items = indOps();
  else if (svc === "bizinfo") return new Response(JSON.stringify({ jsonArray: agencyOps("bizinfo", qs) }), { headers: { "content-type": "application/json" } });
  else if (svc) items = agencyOps(svc, qs);
  items = items.map(({ _regions, _license, ...r }) => r);
  return jsonRes(items);
}
// fetch 자리에 넣는 함수를 만든다 (크론이 meta 'mock_force' 를 읽어 넘긴다)
export const mockFetcher = (force = {}) => (url, init) => mockFetchUrl(url, init, force);

// 예전 이름 (op, qs) 그대로
export async function mockFetch(op, qs) {
  return mockFetchUrl(`https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/${op}?${qs}`);
}

// ---------------------------------------------------------------- /__mock/file/rfp.hwpx (PC 에이전트 시험용 첨부)
// 최소 HWPX (zip, 저장 방식): mimetype, META-INF/container.xml, Contents/content.hpf, Contents/section0.xml (문단 + 표)
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC_TABLE[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const [name, content] of files) {
    const nb = enc.encode(name), data = typeof content === "string" ? enc.encode(content) : content, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nb);
    off += 30 + nb.length + data.length;
  }
  const csize = central.reduce((s, b) => s + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
  let p = 0;
  for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}
const para = (t) => `<hp:p><hp:run><hp:t>${t}</hp:t></hp:run></hp:p>`;
const cell = (t) => `<hp:tc><hp:subList>${para(t)}</hp:subList></hp:tc>`;
export function mockHwpx() {
  const NS = 'xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section"';
  const section = `<?xml version="1.0" encoding="UTF-8"?><hs:sec ${NS}>${para("제안요청서 (테스트)")}${para("1. 사업 개요: 2027년 청사 시설물 청소용역")}${para("2. 사업 기간: 계약일로부터 12개월")}`
    + `<hp:p><hp:run><hp:tbl><hp:tr>${cell("평가항목")}${cell("배점")}</hp:tr><hp:tr>${cell("사업 이해도")}${cell("20")}</hp:tr><hp:tr>${cell("수행 계획")}${cell("30")}</hp:tr></hp:tbl></hp:run></hp:p>`
    + `${para("3. 제출 서류: 제안서 30쪽 이내")}</hs:sec>`;
  return zipStore([
    ["mimetype", "application/hwp+zip"],
    ["META-INF/container.xml", '<?xml version="1.0" encoding="UTF-8"?><ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>'],
    ["Contents/content.hpf", '<?xml version="1.0" encoding="UTF-8"?><opf:package xmlns:opf="http://www.idpf.org/2007/opf/"><opf:manifest><opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="section0"/></opf:spine></opf:package>'],
    ["Contents/section0.xml", section],
  ]);
}

// [WS0 훅 → WS1] 목 경로 처리기. 내 PC 에서만 (G2B_MOCK 켜짐 + SITE_URL·요청 주소가 내 PC)
let mockAllowedFn = null;
export async function handle(req, env, c) {
  if ((c?.p !== "/__mock/file/rfp.hwpx" && c?.p !== "/__mock/summaries") || c.m !== "GET") return null;
  if (!mockAllowedFn) mockAllowedFn = (await import("./http.js")).mockAllowed;
  if (!mockAllowedFn(env, c.url, "G2B_MOCK")) return null;
  // [AI 공고 요약] 모든 상태의 화면을 볼 수 있는 시험 자료 (src/mock-summary.js)
  if (c.p === "/__mock/summaries") return new Response(await (await import("./mock-summary.js")).seedSummaries(env), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store, private", "x-content-type-options": "nosniff" } });
  return new Response(mockHwpx(), { headers: { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="rfp.hwpx"', "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}
