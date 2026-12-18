// [WS4] 참가자격 판별 (src/features/eligibility.js) — 순수 함수
import { test } from "node:test";
import assert from "node:assert/strict";
import { judge, parseProfile, normName, VERDICT_LABEL, DISCLAIMER } from "../../src/features/eligibility.js";

const NOW = new Date("2026-12-08T03:00:00Z"); // KST 12:00
const prof = (o = {}) => parseProfile({ sido: "서울", sigungu: "영등포구", licenses: JSON.stringify(["건물위생관리업 (1162)", "소프트웨어사업자"]), lic_complete: 1, ...o });
const bid = (o = {}) => ({ id: "B1", regions: "", licenses: "", qual: null, ...o });
const kinds = (r) => r.labels.map((l) => l.k);

test("no profile → unknown verdict, region 'ok' label only", () => {
  const r = judge(bid(), null, {}, NOW);
  assert.equal(r.verdict, "unknown");
  assert.deepEqual(kinds(r), ["ok"]);
});

test("nationwide and no licenses → ok", () => {
  const r = judge(bid({ regions: "전국" }), prof(), {}, NOW);
  assert.equal(r.verdict, "ok");
});

test("region rows: same sido, no sigungu restriction → ok", () => {
  const r = judge(bid(), prof(), { regions: [{ raw: "서울특별시", sido: "서울", sigungu: "" }] }, NOW);
  assert.equal(r.verdict, "ok");
});

test("region rows: sigungu must match when given", () => {
  const ok = judge(bid(), prof(), { regions: [{ raw: "서울특별시 영등포구", sido: "서울", sigungu: "영등포구" }] }, NOW);
  assert.equal(ok.verdict, "ok");
  const no = judge(bid(), prof(), { regions: [{ raw: "서울특별시 강남구", sido: "서울", sigungu: "강남구" }] }, NOW);
  assert.equal(no.verdict, "no");
});

test("sido matches but profile has no sigungu → check", () => {
  const r = judge(bid(), prof({ sigungu: "" }), { regions: [{ raw: "서울특별시 강남구", sido: "서울", sigungu: "강남구" }] }, NOW);
  assert.equal(r.verdict, "check");
});

test("other region → no; missing profile sido → check", () => {
  assert.equal(judge(bid({ regions: "부산광역시" }), prof(), {}, NOW).verdict, "no");
  assert.equal(judge(bid({ regions: "부산광역시" }), prof({ sido: "" }), {}, NOW).verdict, "check");
});

test("JV region obligation → check label", () => {
  const r = judge(bid({ qual: JSON.stringify({ jvRgn: ["서울"], jvRt: 30 }) }), prof(), {}, NOW);
  assert.equal(r.verdict, "check");
  assert.ok(r.labels.some((l) => l.t.includes("공동도급")));
});

test("licenses: OR inside a group, AND across groups", () => {
  const rows = [{ grp: "1", name: "건물위생관리업" }, { grp: "1", name: "시설경비업" }, { grp: "2", name: "소프트웨어사업자" }];
  assert.equal(judge(bid(), prof(), { licenses: rows }, NOW).verdict, "ok");
  const r = judge(bid(), prof(), { licenses: [...rows, { grp: "3", name: "전기공사업" }] }, NOW);
  assert.equal(r.verdict, "no");
  assert.equal(r.partial, true);
});

test("missing license: no when lic_complete, check otherwise", () => {
  const rows = [{ grp: "1", name: "전기공사업" }];
  assert.equal(judge(bid(), prof(), { licenses: rows }, NOW).verdict, "no");
  assert.equal(judge(bid(), prof({ lic_complete: 0 }), { licenses: rows }, NOW).verdict, "check");
});

test("license matched by code and by permit list", () => {
  assert.equal(judge(bid(), prof(), { licenses: [{ grp: "1", name: "건물위생관리업(1162)" }] }, NOW).verdict, "ok");
  assert.equal(judge(bid(), prof(), { licenses: [{ grp: "1", name: "청소업", permit: "1162" }] }, NOW).verdict, "ok");
});

test("license included by another license (indstryty.incl)", () => {
  const p = prof({ licenses: JSON.stringify(["토목건축공사업"]) });
  const r = judge(bid(), p, { licenses: [{ grp: "1", name: "실내건축공사업" }], incl: { 토목건축공사업: ["실내건축공사업"] } }, NOW);
  assert.equal(r.verdict, "ok");
});

test("bids.licenses text is used when no license rows", () => {
  assert.equal(judge(bid({ licenses: "전기공사업" }), prof(), {}, NOW).verdict, "no");
  assert.equal(judge(bid({ licenses: "소프트웨어사업자" }), prof(), {}, NOW).verdict, "ok");
});

test("profile without licenses → check when the bid restricts licenses", () => {
  const r = judge(bid(), prof({ licenses: "[]" }), { licenses: [{ grp: "1", name: "전기공사업" }] }, NOW);
  assert.equal(r.verdict, "check");
});

test("check flags: PQ, TP, 실적, 지명, 물품분류, 제조, 업종제한 without rows", () => {
  for (const k of ["pq", "tp", "arslt", "dsgnt", "prdct", "mnfct", "ind"]) {
    const r = judge(bid({ qual: { [k]: 1 } }), prof(), {}, NOW);
    assert.equal(r.verdict, "check", k);
  }
});

test("hard stops: registration deadline passed, active sanction", () => {
  assert.equal(judge(bid({ qual: { qlfctDt: "2026-12-01 18:00:00" } }), prof(), {}, NOW).verdict, "no");
  assert.equal(judge(bid({ qual: { qlfctDt: "2026-12-30 18:00:00" } }), prof(), {}, NOW).verdict, "ok");
  assert.equal(judge(bid(), prof({ sanction_to: "2027-05-01" }), {}, NOW).verdict, "no");
  assert.equal(judge(bid(), prof({ sanction_to: "2026-11-30" }), {}, NOW).verdict, "ok");
});

test("helpers: normName, labels, disclaimer", () => {
  assert.equal(normName(" 건물 위생·관리업(1162) "), "건물위생관리업");
  assert.equal(VERDICT_LABEL.no, "참가 어려움");
  assert.ok(DISCLAIMER.includes("원문"));
  assert.equal(parseProfile(null), null);
  assert.deepEqual(parseProfile({ licenses: "not json" }).licenses, []);
});

test("other agencies with no region/license/qual data → unknown, not '지역 제한 없음'", () => {
  for (const src of ["d2b", "kogas", "bizinfo", "lh"]) {
    const r = judge(bid({ src }), prof(), {}, NOW);
    assert.equal(r.verdict, "unknown", src);
    assert.ok(!r.labels.some((l) => l.t === "지역 제한 없음"), src);
    assert.ok(r.labels.some((l) => /자격 정보를 받지 못했습니다/.test(l.t)), src);
  }
  const g = judge(bid({ src: "g2b" }), prof(), {}, NOW);
  assert.equal(g.verdict, "ok", "G2B with an empty region list stays 'no restriction'");
  const part = judge(bid({ src: "lh", licenses: "건물위생관리업" }), prof(), {}, NOW);
  assert.equal(part.verdict, "check", "other agency with licenses but no regions → check");
  const sanc = judge(bid({ src: "d2b" }), prof({ sanction_to: "2027-01-01" }), {}, NOW);
  assert.equal(sanc.verdict, "no", "sanction still blocks");
});

// ---------------------------------------------------------------- [출시 2] 로그인 없는 구독의 조건으로 판별
import { profileFromSub, whyOf, sggMatch } from "../../src/features/eligibility.js";

test("profileFromSub: null without licence or sigungu; otherwise the shape judge() reads", () => {
  assert.equal(profileFromSub({ region: "경기" }), null, "region alone is already handled by matches()");
  assert.equal(profileFromSub({}), null);
  assert.equal(profileFromSub(null), null);
  const p = profileFromSub({ region: "경기", sigungu: "수원시", lic: "건물위생관리업 (1162), 소독업", lic_complete: 1 });
  assert.equal(p.sido, "경기");
  assert.equal(p.sigungu, "수원시");
  assert.deepEqual(p.licenses, [{ name: "건물위생관리업 (1162)", code: "1162" }, { name: "소독업", code: "" }]);
  assert.equal(p.lic_complete, 1);
  assert.equal(p.sanction_to, undefined, "a subscription carries no sanction data");
  // 시·도 없이 적은 시·군·구는 쓰지 않는다
  assert.equal(profileFromSub({ sigungu: "수원시", lic: "소독업" }).sigungu, "");
  // 면허가 없으면 '전부 적었다'는 뜻이 없다
  assert.equal(profileFromSub({ region: "경기", sigungu: "수원시", lic_complete: 1 }).lic_complete, 0);
  assert.equal(profileFromSub({ lic: Array.from({ length: 40 }, (_, i) => `면허${i}`).join(",") }).licenses.length, 20);
});

test("sigungu typed by hand: '수원' and '수원시 영통구' match '수원시'; unclear names are 'check', only a same-level different name is 'no'", () => {
  for (const [region, mine, want] of [["수원시", "수원시", "hit"], ["수원시", "수원", "hit"], ["수원시", "수원시 영통구", "hit"], ["수원시", "수원시영통구", "hit"], ["양평군", "양평", "hit"], ["중구", "중구", "hit"],
    ["수원시", "성남시", "miss"], ["동구", "서구", "miss"], ["양주시", "남양주시", "miss"],
    ["수원시", "영통구", "near"], ["수원시 영통구", "수원", "near"], ["수원시 영통구", "수원시", "near"], ["남양주시", "양주", "near"], ["수원시", "성남", "near"]]) assert.equal(sggMatch(region, mine), want, `${region} / ${mine}`);
  const regions = [{ raw: "경기도 수원시", sido: "경기", sigungu: "수원시" }];
  const b = bid({ regions: "경기도 수원시" });
  for (const s of ["수원", "수원시 영통구", "수원시"]) {
    const r = judge(b, profileFromSub({ region: "경기", sigungu: s }), { regions }, NOW);
    assert.equal(r.verdict, "ok", s);
  }
  // 구만 적은 회사: 수원시 안의 구일 수 있으므로 빼지 않고 확인하게 둔다
  let r = judge(b, profileFromSub({ region: "경기", sigungu: "영통구" }), { regions }, NOW);
  assert.equal(r.verdict, "check");
  assert.match(whyOf(r), /입력한 시·군·구\(영통구\)와 이름이 꼭 맞지 않아 확인이 필요합니다/);
  r = judge(b, profileFromSub({ region: "경기", sigungu: "성남시" }), { regions }, NOW);
  assert.equal(r.verdict, "no");
  // 로그인 회사 정보도 같은 규칙
  assert.equal(judge(bid(), prof({ sigungu: "영등포" }), { regions: [{ raw: "서울특별시 영등포구", sido: "서울", sigungu: "영등포구" }] }, NOW).verdict, "ok");
});

test("profileFromSub + judge: sigungu verdicts with reasons; licence 'no' only when the list is declared complete", () => {
  const regions = [{ raw: "경기도 수원시", sido: "경기", sigungu: "수원시" }];
  const b = bid({ regions: "경기도 수원시" });
  let r = judge(b, profileFromSub({ region: "경기", sigungu: "수원시" }), { regions }, NOW);
  assert.equal(r.verdict, "ok");
  assert.equal(whyOf(r), "참가 지역 경기도 수원시에 해당합니다");
  r = judge(b, profileFromSub({ region: "경기", sigungu: "성남시" }), { regions }, NOW);
  assert.equal(r.verdict, "no");
  assert.match(whyOf(r), /^참가 지역\(경기도 수원시\) 밖입니다/);

  const licenses = [{ grp: "1", name: "소독업" }];
  r = judge(bid(), profileFromSub({ lic: "건물위생관리업" }), { licenses }, NOW);
  assert.equal(r.verdict, "check", "list not declared complete -> never 'no'");
  assert.equal(whyOf(r), "필요한 면허: 소독업");
  r = judge(bid(), profileFromSub({ lic: "건물위생관리업", lic_complete: 1 }), { licenses }, NOW);
  assert.equal(r.verdict, "no");
  r = judge(bid(), profileFromSub({ lic: "건물위생관리업, 소독업", lic_complete: 1 }), { licenses }, NOW);
  assert.equal(r.verdict, "ok");

  // 실적·PQ 같은 것은 판별하지 않고 '확인 필요'로만
  r = judge(bid({ qual: { arslt: 1, pq: 1 } }), profileFromSub({ lic: "소독업", lic_complete: 1 }), {}, NOW);
  assert.equal(r.verdict, "check");
  assert.equal(whyOf(r), "PQ(사전심사) 대상입니다 외 1가지");
  assert.equal(whyOf({ verdict: "unknown", labels: [{ k: "check", t: "x" }] }), "");
  assert.equal(whyOf(null), "");
});
