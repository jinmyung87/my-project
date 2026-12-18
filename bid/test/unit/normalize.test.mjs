// [WS1] 정규화 함수: 개인 정보 제거, 면허·지역 행, 낙찰 상태, 계약 기간·corpList, id, 첨부 허용 목록, 다른 기관
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as N from "../../src/collect/normalize.js";
import { isAllowedAttachUrl, filterAttach, allowedHosts, parseHosts } from "../../src/collect/urls.js";
import { shortRegion, splitRegion } from "../../src/collect/region.js";
import * as A from "../../src/collect/agency.js";
import { ROOT } from "./db.mjs";

const PERSONAL = /(OfclNm|EmailAdrs|CeoNm|ceoNm|exctvNm|Adrs|rprsntvNm|FaxNo)/;
const RAW_ITEM = {
  bidNtceNo: "R26BK01234567", bidNtceOrd: "001", bidNtceNm: "청사 청소용역", ntceInsttNm: "서울특별시", dminsttNm: "서울특별시 강남구",
  bidNtceDt: "2026-12-01 10:00:00", bidClseDt: "2026-12-08 10:00:00", opengDt: "2026-12-08 11:00:00", presmptPrce: "1,000,000", asignBdgtAmt: "1100000",
  ntceInsttOfclNm: "홍길동", ntceInsttOfclTelNo: "02-123-4567", ntceInsttOfclEmailAdrs: "hong@x.go.kr", exctvNm: "김집행", dminsttOfclEmailAdrs: "a@b.kr",
  reNtceYn: "Y", befBidBbancNo: "R26BK00000001", bfSpecRgstNo: "R26BD1", orderPlanUntyNo: "R26DD1", ntceInsttCd: "1234567", dminsttCd: "7654321",
  indstrytyLmtYn: "Y", pqEvalYn: "Y", jntcontrctDutyRgnNm1: "부산광역시", rgnDutyJntcontrctRt: "40", bidQlfctRgstDt: "2026-12-07 18:00:00",
  ntceSpecDocUrl1: "https://www.g2b.go.kr/pn/a.do?x=1", ntceSpecFileNm1: "제안요청서.hwpx",
  ntceSpecDocUrl2: "javascript:alert(1)", ntceSpecFileNm2: "x",
  ntceSpecDocUrl3: "http://www.g2b.go.kr/plain", ntceSpecDocUrl4: "https://10.0.0.1/a", ntceSpecDocUrl5: "https://evil.example/a.hwp",
  stdNtceDocUrl: "https://www.g2b.go.kr/std.do",
};

test("bid: 공사 budget from bdgtAmt, category from 세부품명(물품)·주공종(공사), schedule fields kept in raw", () => {
  const base = { bidNtceNo: "R26BK00000001", bidNtceOrd: "000", bidNtceNm: "x", ntceInsttOfclNm: "홍길동" };
  // 공사: 배정예산은 bdgtAmt, 분류는 주공종
  const c = N.bid({ ...base, bdgtAmt: "8,113,000", mainCnsttyNm: "토목공사업", presmptPrce: "7000000" }, "cnstwk");
  assert.equal(c.kind, "공사"); assert.equal(c.budget, 8113000); assert.equal(c.category, "토목공사업");
  // 물품: 분류는 세부품명
  const t = N.bid({ ...base, asignBdgtAmt: "1100000", dtilPrdctClsfcNoNm: "데스크톱컴퓨터" }, "thng");
  assert.equal(t.budget, 1100000); assert.equal(t.category, "데스크톱컴퓨터");
  // 용역: 공공조달분류가 있으면 그것이 먼저
  const s = N.bid({ ...base, asignBdgtAmt: "5", bdgtAmt: "9", pubPrcrmntClsfcNm: "건물청소서비스", pubPrcrmntMidClsfcNm: "중분류", dtilPrdctClsfcNoNm: "세부", mainCnsttyNm: "주공종" }, "servc");
  assert.equal(s.budget, 5, "asignBdgtAmt wins when both are present"); assert.equal(s.category, "건물청소서비스");
  assert.equal(N.bid({ ...base, pubPrcrmntMidClsfcNm: "중분류", mainCnsttyNm: "주공종" }, "servc").category, "중분류");
  // 값이 없거나 0 이면 비워 둔다
  const e = N.bid({ ...base, asignBdgtAmt: "0", bdgtAmt: "" }, "cnstwk");
  assert.equal(e.budget, null); assert.equal(e.category, "");
  assert.equal(N.budgetOf({ asignBdgtAmt: "", bdgtAmt: "12" }), 12); assert.equal(N.budgetOf(null), null);
  assert.equal(N.categoryOf({ mainCnsttyNm: "x".repeat(200) }).length, 120);
  // HIST 공고 이력에도 같은 값
  const n = N.notice({ ...base, bdgtAmt: "100", mainCnsttyNm: "조경공사업" }, "cnstwk");
  assert.equal(n.budget, 100); assert.equal(n.category, "조경공사업");
  // raw 에 남기는 일정·결정방법 10개
  const NEW = ["dcmtgOprtnDt", "dcmtgOprtnPlce", "pqApplDocRcptDt", "tpEvalApplClseDt", "arsltApplDocRcptDt", "cmmnSpldmdAgrmntClseDt", "bidWgrnteeRcptClseDt", "prearngPrceDcsnMthdNm", "dtilPrdctClsfcNoNm", "chgDt"];
  for (const k of NEW) assert.ok(N.RAW_KEEP.includes(k), k);
  assert.equal(new Set(N.RAW_KEEP).size, N.RAW_KEEP.length, "no duplicate keys");
  for (const k of N.RAW_KEEP) assert.doesNotMatch(k, PERSONAL, k);
  const raw = JSON.parse(N.bid({ ...base, ...Object.fromEntries(NEW.map((k) => [k, "2026-12-10 14:00"])), dcmtgOprtnPlce: "본관 2층 회의실", prearngPrceDcsnMthdNm: "복수예가", chgDt: "" }, "cnstwk").raw);
  assert.equal(raw.dcmtgOprtnDt, "2026-12-10 14:00"); assert.equal(raw.dcmtgOprtnPlce, "본관 2층 회의실"); assert.equal(raw.prearngPrceDcsnMthdNm, "복수예가");
  assert.ok(!("chgDt" in raw), "empty values are not stored");
  assert.ok(!JSON.stringify(raw).includes("홍길동"));
  // 모든 키가 꽉 차도 한 행의 raw 는 열 한도(8000자) 안이다 (값은 200자에서 자른다)
  const fat = N.bid({ ...base, ...Object.fromEntries(N.RAW_KEEP.map((k) => [k, "가".repeat(500)])) }, "servc");
  assert.ok(fat.raw.length <= 8000, `raw ${fat.raw.length}`); assert.equal(Object.keys(JSON.parse(fat.raw)).length, N.RAW_KEEP.length);
});

test("bid: slim raw has no personal fields; attach/qual/renotice/ids filled", () => {
  const b = N.bid(RAW_ITEM, "servc");
  assert.equal(b.id, "R26BK01234567-001");
  assert.equal(b.kind, "용역");
  assert.equal(b.presmpt, 1000000);
  const raw = JSON.parse(b.raw);
  for (const k of Object.keys(raw)) assert.doesNotMatch(k, PERSONAL, k);
  assert.equal(raw.ntceInsttOfclTelNo, "02-123-4567", "office phone kept for the 담당자 row");
  assert.ok(!JSON.stringify(b).includes("홍길동") && !JSON.stringify(b).includes("hong@"));
  assert.ok(b.raw.length < 1200, `raw ${b.raw.length} bytes`);
  const att = JSON.parse(b.attach);
  assert.deepEqual(att.map((a) => a.k), ["spec", "std"]);
  assert.equal(b._rejected, 4, "javascript:, http:, private IP, foreign host dropped");
  assert.equal(b.re_ntce, 1);
  assert.equal(b.bef_no, "R26BK00000001");
  assert.equal(b.org_cd, "7654321");
  const q = JSON.parse(b.qual);
  assert.equal(q.ind, 1); assert.equal(q.pq, 1); assert.deepEqual(q.jvRgn, ["부산광역시"]); assert.equal(q.jvRt, 40);
  assert.equal(N.dropDiag(b)._rejected, undefined);
});

test("stripPersonal drops CEO / officer / email / address keys everywhere", () => {
  const o = N.stripPersonal({ bidwinnrCeoNm: "a", bidwinnrAdrs: "b", ofclNm: "c", prcbdrCeoNm: "d", rprsntvNm: "e", ntceInsttOfclTelNo: "f", corpNm: "g" });
  assert.deepEqual(Object.keys(o).sort(), ["corpNm", "ntceInsttOfclTelNo"]);
});

test("licenseRows / regionRows / licHash", () => {
  const lic = N.licenseRows([
    { bidNtceNo: "A", bidNtceOrd: "000", lmtGrpNo: "1", lmtSno: "1", lcnsLmtNm: "건물위생관리업", permsnIndstrytyList: "" },
    { bidNtceNo: "A", bidNtceOrd: "000", lmtGrpNo: "1", lmtSno: "1", lcnsLmtNm: "건물위생관리업" }, // 중복
    { bidNtceNo: "A", bidNtceOrd: "000", lmtGrpNo: "2", lmtSno: "1", lcnsLmtNm: "소독업" },
    { bidNtceNo: "", lcnsLmtNm: "x" },
  ]);
  assert.equal(lic.length, 2);
  assert.deepEqual(lic[1], { bid_id: "A-000", grp: "2", sno: "1", name: "소독업", permit: "" });
  const reg = N.regionRows([
    { bidNtceNo: "A", bidNtceOrd: "000", lmtSno: "1", prtcptPsblRgnNm: "부산광역시 해운대구" },
    { bidNtceNo: "A", bidNtceOrd: "000", lmtSno: "2", prtcptPsblRgnNm: "전국" },
    { bidNtceNo: "A", bidNtceOrd: "000", lmtSno: "3", prtcptPsblRgnNm: "충청남도" },
  ]);
  assert.deepEqual(reg.map((r) => [r.sido, r.sigungu]), [["부산", "해운대구"], ["전국", ""], ["충남", ""]]);
  assert.equal(N.licHash(lic, reg), N.licHash([...lic].reverse(), [...reg].reverse()), "order does not matter");
  assert.notEqual(N.licHash(lic, reg), N.licHash(lic.slice(0, 1), reg));
  assert.equal(shortRegion("전북특별자치도 전주시"), "전북");
  assert.deepEqual(splitRegion("알수없음"), { sido: "", sigungu: "" });
});

test("award status mapping; unknown values kept as unknown + status_raw; personal fields dropped", () => {
  assert.equal(N.awardStatus("유찰"), "nobid");
  assert.equal(N.awardStatus("재입찰"), "rebid");
  assert.equal(N.awardStatus("개찰완료"), "opened");
  assert.equal(N.awardStatus("최종낙찰"), "awarded");
  assert.equal(N.awardStatus("공고취소"), "canceled");
  assert.equal(N.awardStatus("개찰진행상태미정XYZ"), "opened");
  assert.equal(N.awardStatus("처음보는값"), "unknown");
  const o = N.openResult({ bidNtceNo: "A", bidNtceOrd: "000", bidClsfcNo: "0", rbidNo: "000", progrsDivCdNm: "처음보는값", opengDt: "2026-12-01 11:00", opengCorpInfo: "(주)x^111^이대표^1^2" }, "servc");
  assert.equal(o.status, "unknown"); assert.equal(o.status_raw, "처음보는값"); assert.equal(o.winner_nm, ""); assert.equal(o.openg_dt, "2026-12-01 11:00:00");
  assert.ok(!JSON.stringify(o).includes("이대표"));
  const a = N.award({ bidNtceNo: "A", bidNtceOrd: "000", bidwinnrNm: "(주)테스트", bidwinnrBizno: "123-45-67890", bidwinnrCeoNm: "김대표", bidwinnrAdrs: "서울", bidwinnrTelNo: "010", sucsfbidAmt: "880", sucsfbidRate: "88.1", rlOpengDt: "20261201110000", prtcptCnum: "7" }, "thng");
  assert.equal(a.winner_bizno, "1234567890"); assert.equal(a.status, "awarded"); assert.equal(a.rate, 88.1); assert.equal(a.prtcpt_n, 7);
  assert.ok(!JSON.stringify(a).includes("김대표") && !JSON.stringify(a).includes("010"));
  assert.equal(a.id, o.id, "award and open result of the same bid share one id");
  assert.equal(N.eventOfStatus("nobid"), "nobid");
  assert.equal(N.eventOfStatus("opened"), null);
  const b = N.bidder({ bidNtceNo: "A", opengRank: "2", prcbdrBizno: "111-22-33333", prcbdrNm: "x(주)", prcbdrCeoNm: "최대표", bidprcAmt: "1000", bidprcrt: "88.2" });
  assert.deepEqual(b, { no: "A", ord: "000", rbid: "000", rank: 2, bizno: "1112233333", nm: "x(주)", amt: 1000, rate: 88.2 });
  assert.equal(N.bidder({ opengRank: "1", prcbdrBizno: "12" }), null);
});

test("contract dates for all 3 kinds and cntrctPrd; rebid date only for 용역", () => {
  const c1 = N.contract({ untyCntrctNo: "C1", cntrctNm: "청소", cntrctCnclsDate: "2026-01-02", cntrctPrd: "2026-01-01 ~ 2026-12-31", corpList: "[1^(주)깨끗^단독^홍대표^1234567890^100]" }, "servc");
  assert.deepEqual([c1.start_dt, c1.end_dt, c1.conf, c1.rebid_dt], ["2026-01-01", "2026-12-31", "high", "2026-11-16"]);
  const c2 = N.contract({ untyCntrctNo: "C2", cnstwkNm: "하수", cntrctCnclsDate: "2026-03-10", cntrctPrd: "착공일로부터 300일", cbgnDate: "2026-03-15" }, "cnstwk");
  assert.deepEqual([c2.kind, c2.start_dt, c2.end_dt, c2.conf, c2.rebid_dt], ["공사", "2026-03-15", "2027-01-08", "mid", ""]);
  const c3 = N.contract({ untyCntrctNo: "C3", cntrctNm: "노트북", cntrctCnclsDate: "2026-02-01", cntrctPrd: "계약일로부터 30일" }, "thng");
  assert.deepEqual([c3.kind, c3.end_dt, c3.conf], ["물품", "2026-03-02", "mid"]);
  const c4 = N.contract({ untyCntrctNo: "C4", cntrctNm: "x", cntrctCnclsDate: "2026-02-01", cntrctPrd: "계약일로부터 6개월" }, "servc");
  assert.equal(c4.end_dt, "2026-07-31");
  const c5 = N.contract({ untyCntrctNo: "C5", cntrctNm: "x", cntrctCnclsDate: "2026-02-01", ttalScmpltDate: "2026-05-31" }, "servc");
  assert.deepEqual([c5.end_dt, c5.conf], ["2026-05-31", "high"]);
  const c6 = N.contract({ untyCntrctNo: "C6", cntrctNm: "x", cntrctCnclsDate: "2026-02-01" }, "servc");
  assert.deepEqual([c6.end_dt, c6.conf], ["2027-01-31", "low"], "용역 with no period: 1 year guess, low confidence");
});

test("corpList parse keeps only bizno / name / count, never a CEO or other field", () => {
  const two = N.parseCorpList("[1^한빛건설(주)^주계약^이대표^2208112345^60],[2^두리토건^공동^박대표^3018112345^40]");
  assert.deepEqual(two, { corp_bizno: "2208112345", corp_nm: "한빛건설(주)", corp_n: 2, ok: true, shape: two.shape });
  assert.equal(Object.keys(two).sort().join(), "corp_bizno,corp_n,corp_nm,ok,shape");
  const bad = N.parseCorpList("알수없는형식|김대표|01012345678");
  assert.equal(bad.ok, false);
  assert.equal(bad.corp_nm, ""); assert.equal(bad.corp_bizno, ""); assert.equal(bad.corp_n, 0);
  assert.equal(bad.shape, "X|X|X", "only the structure is reported");
  const c = N.contract({ untyCntrctNo: "C", cntrctNm: "x", corpList: "[1^업체^단독^홍대표^1234567890^100]" }, "servc");
  assert.ok(!JSON.stringify(N.dropDiag(c)).includes("홍대표"));
  assert.ok(!Object.keys(c).some((k) => /ceo|rprsnt|corpList/i.test(k)));
  assert.equal(N.contract({ untyCntrctNo: "C", cntrctNm: "x", corpList: "이상한값" }, "servc").corp_n, 1);
});

test("ids: bid, award, prespec, orderplan", () => {
  assert.equal(N.bidId("R1", ""), "R1-000");
  assert.equal(N.prespec({ bfSpecRgstNo: "R26BD1" }, "thng").id, "R26BD1");
  const op = N.orderplan({ orderPlanUntyNo: "R26DD1", orderPlanSno: "2", orderYear: "2027", orderMnth: "3", bizNm: "x" }, "servc");
  assert.equal(op.id, "R26DD1-2"); assert.equal(op.order_ym, "2027-03");
  assert.ok(!("ofclNm" in op) && !("telNo" in op));
  const ps = N.prespec({ bfSpecRgstNo: "R", specDocFileUrl1: "https://www.g2b.go.kr/a", specDocFileUrl2: "http://evil.example/x", specDocFileUrl3: "https://192.168.0.1/a", ofclNm: "정담당" }, "servc");
  assert.equal(JSON.parse(ps.files).length, 1); assert.equal(ps._rejected, 2);
  assert.ok(!JSON.stringify(ps).includes("정담당"));
});

test("attach URL allowlist: https + allowlisted host only", () => {
  assert.ok(isAllowedAttachUrl("https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?bidPbancNo=1"));
  for (const u of ["javascript:alert(1)", "http://www.g2b.go.kr/a", "https://evil.example/a", "https://10.0.0.1/a", "https://[::1]/a", "https://www.g2b.go.kr:8443/a",
    "https://user:pw@www.g2b.go.kr/a", "https://www.g2b.go.kr.evil.com/a", "https://2130706433/a", " https://www.g2b.go.kr/a", "data:text/html,x", 42, null])
    assert.equal(isAllowedAttachUrl(u), false, String(u));
  assert.ok(isAllowedAttachUrl("https://ebid.lh.or.kr/x", allowedHosts(["lh"])));
  assert.equal(isAllowedAttachUrl("https://ebid.lh.or.kr/x", allowedHosts([])), false, "a source's host only when that source is on");
  assert.ok(isAllowedAttachUrl("https://files.example.go.kr/a", allowedHosts([], "files.example.go.kr, 10.0.0.1, bad host")));
  assert.deepEqual(parseHosts("A.go.kr, 10.0.0.1, x"), ["a.go.kr"]);
  assert.deepEqual(filterAttach([{ n: "a", u: "https://www.g2b.go.kr/a" }, { n: "b", u: "javascript:x" }, null]), { list: [{ n: "a", u: "https://www.g2b.go.kr/a" }], rejected: 2 });
});

test("other agencies: src + id prefix forced, D2B rows already on 나라장터 skipped, links only to the source host", () => {
  const lh = A.lhBid({ bidNum: "LH1", bidnmKor: "조경공사", bsnsDivNm: "공사", presmptPrce: "450000000", tndrbidRegDt: "2026-12-01 09:00", clseDt: "202612081800", bidUrl: "https://ebid.lh.or.kr/x" });
  assert.equal(lh.id, "lh:LH1"); assert.equal(lh.src, "lh"); assert.equal(lh.kind, "공사"); assert.equal(lh.clse_dt, "2026-12-08 18:00:00"); assert.equal(lh.url, "https://ebid.lh.or.kr/x");
  assert.equal(A.lhBid({ bidNum: "LH2", bidUrl: "https://evil.example/x" }).url, "");
  assert.equal(A.d2bBid({ pblancNo: "D1", g2bPblancNoOdr: "R26BK1-000" }), null);
  assert.equal(A.d2bBid({ pblancNo: "D2", bidNm: "전투화" }).id, "d2b:D2");
  assert.equal(A.kogasBid({ NOTICE_CODE: "K1", CANCEL_YN: "Y" }), null);
  const biz = A.bizinfoItem({ pblancId: "PB1", pblancNm: "지원", pblancUrl: "/web/x?id=1", reqstBeginEndDe: "2026-12-01 ~ 2026-12-31" });
  assert.equal(biz.kind, "지원사업"); assert.equal(biz.url, "https://www.bizinfo.go.kr/web/x?id=1"); assert.equal(biz.clse_dt, "2026-12-31 23:59:59");
  const kw = A.kwaterContract({ cntrctNo: "KW1", cntrctNm: "정수장", bizrno: "555-88-12345", entrpsNm: "물관리", rprsntvNm: "정대표", cntrctEndDt: "2027-01-31" });
  assert.equal(kw.id, "kwater:KW1"); assert.equal(kw.corp_bizno, "5558812345"); assert.ok(!JSON.stringify(kw).includes("정대표"));
  const rows = A.parseCsv('﻿공고번호,공고명,"업무구분",개찰순위,업체명\r\nS1,"쉼표, 있는 이름",용역,1,(주)낙찰\r\n,,,,\n');
  assert.equal(rows.length, 1); assert.equal(rows[0]["공고명"], "쉼표, 있는 이름");
  const s = A.selfCsvRow(rows[0]);
  assert.equal(s.id, "self:S1"); assert.equal(s.kind, "용역"); assert.ok(!JSON.stringify(s).includes("(주)낙찰"), "open-result columns are not kept");
  assert.deepEqual(A.enabledSources("lh, nope,self,lh"), ["lh", "self"]);
  assert.equal(A.agencyUrl("lh", "https://evil.example/x"), A.AGENCY_SPECS.lh.url);
  assert.equal(A.agencyUrl("lh", "https://apis.data.go.kr/B552555/Other"), "https://apis.data.go.kr/B552555/Other");
  assert.deepEqual(A.fieldNames([{ a: 1, ofclNm: "x", b: 2 }]), ["a", "b"]);
});

// 실제 응답 캡처(test/fixtures/*.json, PC 의 capture-fixtures.mjs 가 만든다)가 있으면 그것으로도 돌린다
test("normalizers run on captured fixtures when present", { skip: !existsSync(ROOT + "test/fixtures") }, () => {
  const dir = ROOT + "test/fixtures/";
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const j = JSON.parse(readFileSync(dir + f, "utf8"));
    const items = [].concat(j?.response?.body?.items?.item ?? j?.response?.body?.items ?? j?.items ?? []);
    const name = f.replace(/\.json$/, "");
    const fn = /BidPblancListInfo(Thng|Servc|Cnstwk|Frgcpt)/.test(name) ? (it) => N.bid(it, "servc")
      : /ScsbidListSttus/.test(name) ? (it) => N.award(it, "servc") : /OpengResultListInfo(Thng|Servc|Cnstwk)/.test(name) ? (it) => N.openResult(it, "servc")
      : /CntrctInfoList/.test(name) ? (it) => N.contract(it, "servc") : /PublicPrcureThngInfo/.test(name) ? (it) => N.prespec(it, "servc")
      : /OrderPlanSttusList/.test(name) ? (it) => N.orderplan(it, "servc") : null;
    if (!fn) continue;
    for (const it of items) {
      const r = fn(it);
      for (const k of Object.keys(r)) assert.doesNotMatch(k, PERSONAL, `${f}: ${k}`);
      if (r.raw) for (const k of Object.keys(JSON.parse(r.raw))) assert.doesNotMatch(k, PERSONAL, `${f}: raw.${k}`);
    }
  }
});
