// [출시 7] 준비서류·확인사항 목록: 첨부 파일 이름 분류, 공고 등록 항목·낙찰방법 항목, 공고 화면 카드, 서류함의 항목별 체크
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { classifyAttach, attachKinds, attachSummary, checklistOf, cleanChecks, checklistBox, savedChecks, CHECK_KEYS, CHECK_NOTE, BASIS } from "../../src/features/checklist.js";

const O = "http://127.0.0.1:8790";
const LOCAL = { SITE_URL: O, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", AI_MOCK: "1" };
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const days = (n) => new Date(Date.now() + n * 864e5);
const ID = (c) => c.repeat(32);
async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(O + path, { redirect: "manual", ...init, headers: { "user-agent": "Mozilla/5.0 unit", ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const post = (env, path, body, headers = {}) => call(env, path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: O, ...headers }, body: typeof body === "string" ? body : new URLSearchParams(body).toString() });
function addSub(env, id, until = days(5).toISOString()) {
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES (?,?,?,1,?,?)", id, `${id.slice(0, 3)}@example.com`, "청소", until, new Date().toISOString());
}
function addBid(env, no, { attach = null, qual = null, method = "", raw = "{}", regions = "", kind = "등록공고", clse = kst(days(6)) } = {}) {
  env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,award_method,presmpt,ntce_dt,clse_dt,openg_dt,first_seen,updated_at,src,qual,raw,attach,regions) VALUES (?,?,'000','용역',?,'기관','구청',?,?,30000000,?,?,?,?,'t','g2b',?,?,?,?)",
    `${no}-000`, no, `청소 ${no}`, kind, method, kst(days(-1)), clse, clse, kst(days(-1)), qual, raw, attach, regions);
}
const files = (...names) => JSON.stringify(names.map((n, i) => ({ n, u: `https://www.g2b.go.kr/f${i}`, k: "spec" })));

// 파일 이름 표본. 운영 DB 를 읽을 수 없어(원격 질의 금지) 나라장터 첨부에서 흔한 이름 꼴을 손으로 적었다. [이름, 대표 종류]
const SAMPLES = [
  ["제안요청서.hwpx", "rfp"], ["제안요청서(최종).hwp", "rfp"], ["1. 제안 요청서.pdf", "rfp"], ["RFP_2027년 통합유지관리.hwp", "rfp"], ["제안안내서.hwp", "rfp"],
  ["붙임1. 제안요청서 및 과업지시서.hwp", "rfp"], ["rfp(정보시스템 구축).pdf", "rfp"], ["제안요청서_수정.hwp", "rfp"], ["(공고용)제안요청서.hwp", "rfp"], ["제안요청설명서.pdf", "rfp"],
  ["과업지시서.hwp", "task"], ["과업 지시서(청사 청소용역).hwp", "task"], ["과업내용서.pdf", "task"], ["2027년 경비용역 과업지시서.hwpx", "task"], ["붙임2_과업지시서.hwp", "task"],
  ["과업설명서.hwp", "task"], ["과업_범위.xlsx", "task"], ["특별과업지시서.hwp", "task"], ["용역 과업지시서(안).hwp", "task"], ["과업지시서 및 산출내역서.hwp", "task"],
  ["규격서.hwp", "spec"], ["구매규격서.pdf", "spec"], ["물품 규격서(노트북).hwp", "spec"], ["시방서.hwp", "spec"], ["공사시방서.pdf", "spec"],
  ["특기시방서.hwp", "spec"], ["사양서.xlsx", "spec"], ["공고규격서.hwp", "spec"], ["구매요구서.hwp", "spec"], ["일반 시방서.hwp", "spec"],
  ["산출내역서.xlsx", "cost"], ["공내역서.xls", "cost"], ["내역서(공종별).xlsx", "cost"], ["물량내역서.xlsx", "cost"], ["원가계산서.pdf", "cost"],
  ["단가표.xlsx", "cost"], ["설계내역서.xlsx", "cost"], ["산출 기초.hwp", "cost"], ["예정공정 및 내역.xlsx", "cost"], ["붙임3 내역서.xls", "cost"],
  ["설계서.pdf", "design"], ["도면.zip", "design"], ["설계도면(전기).pdf", "design"], ["실시설계 보고서.pdf", "design"], ["도면_1.dwg", "design"],
  ["현장설명서.hwp", "site"], ["현장 설명서(공사).hwp", "site"], ["현설자료.pdf", "site"], ["현장설명회 안내.hwp", "site"], ["현장설명 참가 안내.hwp", "site"],
  ["공동수급표준협정서.hwp", "jv"], ["공동수급협정서(공동이행방식).hwp", "jv"], ["협정서.hwp", "jv"], ["공동도급 운용요령.hwp", "jv"], ["공동계약 안내.hwp", "jv"],
  ["입찰유의서.hwp", "cond"], ["용역입찰유의서.pdf", "cond"], ["계약특수조건.hwp", "cond"], ["용역계약 일반조건.hwp", "cond"], ["청렴계약 특수조건.hwp", "cond"],
  ["제출서식.hwp", "form"], ["서식 모음.hwp", "form"], ["입찰 관련 양식.hwp", "form"], ["별지 제1호.hwp", "form"], ["청렴계약이행서약서.hwp", "form"],
  ["입찰참가신청서.hwp", "form"], ["견적서.xlsx", "form"], ["확약서.hwp", "form"], ["위임장.hwp", "form"], ["각서(안전).hwp", "form"],
  ["입찰공고문.hwp", "notice"], ["공고문.pdf", "notice"], ["공고서(전자).hwp", "notice"], ["긴급 입찰 공고.hwp", "notice"], ["수의계약 안내공고.hwp", "notice"],
  ["재공고문.hwp", "notice"], ["정정공고.hwp", "notice"], ["전자입찰공고(안).hwp", "notice"], ["소액수의 견적제출 안내 공고.hwp", "notice"], ["표준공고서", "notice"],
  ["붙임1.hwp", ""], ["붙임 2.pdf", ""], ["첨부 1", ""], ["첨부파일.zip", ""], ["1.hwp", ""],
  ["사진대지.pdf", ""], ["위치도.jpg", ""], ["참고자료.pdf", ""], ["2027.xlsx", ""], ["scan0001.pdf", ""],
  ["사업계획.hwp", ""], ["안전보건관리.pdf", ""], ["기타.hwp", ""], ["final.pdf", ""], ["자료.zip", ""],
  ["평가기준.hwp", ""], ["인력현황.xlsx", ""], ["대상시설 목록.xlsx", ""], ["근로조건.hwp", ""], ["", ""],
];

test("classifyAttach: 100 file-name samples", () => {
  assert.equal(SAMPLES.length, 100);
  for (const [name, want] of SAMPLES) assert.equal(classifyAttach(name)?.k || "", want, name);
  assert.deepEqual(classifyAttach("과업지시서.hwp"), { k: "task", label: "과업지시서" });
  // 한 파일이 여러 종류에 걸치면 모두 잡는다 (꼬리표는 첫 번째)
  assert.deepEqual(attachKinds("입찰공고문 및 과업지시서, 제출서식.hwp"), ["task", "form", "notice"]);
  for (const bad of [null, undefined, 0, {}, "   "]) assert.equal(classifyAttach(bad), null);
});

test("classifyAttach: a word inside another word is not that document (공고번호, 정정공고 사유, 사전규격, 설계변경)", () => {
  // 틀린 꼬리표를 붙이느니 '분류하지 못한 첨부'로 둔다
  for (const name of ["공고번호20261201_붙임.zip", "정정공고 사유.hwp", "사전규격공개 의견서.hwp_", "설계변경 사유.hwp_"]) {
    const k = classifyAttach(name)?.k || "";
    assert.ok(!["notice", "spec", "design"].includes(k), `${name} -> ${k}`);
  }
  assert.equal(classifyAttach("공고번호20261201_붙임.zip"), null);
  assert.equal(classifyAttach("정정공고 사유.hwp"), null);
  // 진짜 공고문·규격서·설계서는 그대로 잡힌다
  for (const [name, want] of [["입찰공고문.hwp", "notice"], ["긴급 공고.hwp", "notice"], ["정정공고문.hwp", "notice"], ["재공고서.pdf", "notice"], ["공고번호 R26BK001 입찰공고문.hwp", "notice"],
    ["규격서.hwp", "spec"], ["구매규격 및 시방서.pdf", "spec"], ["설계서.pdf", "design"], ["설계변경 도면.dwg", "design"]]) assert.equal(classifyAttach(name)?.k, want, name);
  // 공고문 파일이 없는 공고: '공고문 읽기' 항목이 첨부 근거로 생기지 않는다
  const list = checklistOf({ attach: JSON.stringify([{ n: "공고번호20261201_붙임.zip", u: "https://www.g2b.go.kr/f0" }]), qual: null, raw: "{}", award_method: "" });
  assert.ok(!JSON.stringify(list).includes("공고문 읽기"));
});

test("checklistOf: only what is registered is listed; each item carries its basis and a known key", () => {
  // 아무 정보도 없으면 빈 목록 ('없다'고 적는 항목은 만들지 않는다)
  assert.deepEqual(checklistOf({}), []);
  assert.deepEqual(checklistOf({ attach: "깨진 값", qual: "{", raw: "[]" }), []);
  const bid = {
    attach: files("제안요청서.hwp", "과업지시서.hwp", "붙임1.hwp", "제출서식.hwp"),
    qual: JSON.stringify({ ind: 1, arslt: 1, pq: 0, tp: 0, jvRgn: ["강원"], jvRt: 49, mnfct: 0 }),
    raw: JSON.stringify({ bidWgrnteeRcptClseDt: "2026-12-22 18:00", dcmtgOprtnDt: "" }),
    award_method: "협상에 의한 계약", regions: "강원특별자치도",
  };
  const list = checklistOf(bid);
  assert.deepEqual(list.map((i) => i.k), ["a_rfp", "a_task", "a_form", "q_ind", "q_arslt", "q_jvduty", "q_region", "q_grnt", "m_nego1", "m_nego2"]);
  assert.deepEqual([...new Set(list.map((i) => i.basis))], [BASIS.attach, BASIS.notice, BASIS.method]);
  for (const i of list) assert.ok(CHECK_KEYS.has(i.k), i.k);
  assert.match(list.find((i) => i.k === "q_jvduty").label, /지역 강원, 의무 비율 49%/);
  assert.match(list.find((i) => i.k === "q_grnt").label, /12-22 18:00/);
  // 없는 서류를 '없다'고 말하지 않고, 수치·단정 표현을 쓰지 않는다
  const all = list.map((i) => i.label).join(" ");
  assert.doesNotMatch(all, /없습니다|없음|예측|추천|확률|반드시/);
  // 따로 읽은 qual 이 있으면 그것을 쓴다. 전국은 지역 제한이 아니다
  assert.deepEqual(checklistOf({ qual: '{"pq":1}', regions: "전국" }, { tp: 1 }).map((i) => i.k), ["q_tp"]);
  // 낙찰방법 묶음별 일반 항목. 이름이 비었거나 모르는 방법이면 붙이지 않는다
  assert.deepEqual(checklistOf({ award_method: "적격심사제" }).map((i) => i.k), ["m_qual1", "m_qual2", "m_qual3"]);
  assert.deepEqual(checklistOf({ award_method: "소액수의 견적" }).map((i) => i.k), ["m_quote1", "m_quote2"]);
  assert.deepEqual(checklistOf({ award_method: "최저가낙찰제" }), []);
  assert.deepEqual(checklistOf({ award_method: "" }), []);
  // 표준공고서(k=std)는 공고문으로 본다. 분류하지 못한 첨부는 세어 둔다
  const s = attachSummary([{ n: "표준공고서", k: "std" }, { n: "붙임1.hwp" }, { n: "<b>x</b>.pdf" }, null, "x"]);
  assert.deepEqual([s.total, [...s.kinds], s.unknown], [3, ["notice"], ["붙임1.hwp", "<b>x</b>.pdf"]]);
});

test("cleanChecks keeps known keys only", () => {
  assert.deepEqual(cleanChecks(["q_pq", "a_rfp", "a_rfp", "x", "<script>", "a_nope", 1, null, { a: 1 }]), ["a_rfp", "q_pq"]);
  assert.deepEqual(cleanChecks('["m_qual2","zzz"]'), ["m_qual2"]);
  for (const bad of [null, undefined, "", "{", "a_rfp", 7, {}]) assert.deepEqual(cleanChecks(bad), []);
  assert.equal(cleanChecks(Array.from({ length: 5000 }, () => "a_rfp")).length, 1);
});

test("cards: escaped output, fixed note, unknown attachments shown as they are", () => {
  const bid = { no: "R1", bid_no: "R1", src: "g2b", attach: files("과업지시서.hwp", '<img src=x onerror=1>.hwp', "붙임2.hwp"), qual: "{}", regions: '<i>강원</i>"', award_method: "적격심사" };
  const h = checklistBox(bid, { open: true });
  assert.ok(h.includes('id="checklist"') && h.includes("이 공고에서 챙길 것") && h.includes(CHECK_NOTE) && h.includes("참고용"));
  assert.ok(h.includes('data-unknown="2"') && h.includes("분류하지 못한 첨부 2개") && h.includes("&lt;img src=x onerror=1&gt;.hwp"));
  assert.ok(!h.includes("<img") && !h.includes("<i>강원"), "names and regions escaped");
  assert.ok(h.includes(BASIS.attach) && h.includes(BASIS.notice) && h.includes(`${BASIS.method} · 적격심사`));
  assert.ok(h.includes("서류함에 담으면 항목별로 체크"));
  assert.ok(checklistBox(bid, { save: { saved: true, live: true } }).includes('<a href="/saved" rel="nofollow">서류함</a>에서 항목별로 체크'));
  assert.doesNotMatch(h, /예측|추천|낙찰 확률/);
  // 취소 공고·다른 기관 공고·재료가 없는 공고에는 카드를 붙이지 않는다
  assert.equal(checklistBox(bid, { canceled: true }), "");
  assert.equal(checklistBox({ ...bid, src: "bizinfo" }), "");
  assert.equal(checklistBox({ src: "g2b", attach: null, qual: "{}" }), "");
  // 첨부 목록이 없으면 그 사실을 적는다
  assert.ok(checklistBox({ src: "g2b", attach: null, qual: '{"pq":1}' }).includes("첨부 파일 목록이 등록되어 있지 않아"));
  // 서류함: 읽기 전용이면 체크 상자가 잠기고 폼이 없다
  const ro = savedChecks({ ...bid, checks: '["a_task","bogus"]' }, { action: "/x", canEdit: false, anchor: "sv-R1" });
  assert.ok(ro.includes("<b>1/5</b>") && ro.includes(" checked disabled") && !ro.includes("<form"));
  assert.equal(savedChecks({ bid_no: "R9", attach: null, qual: "{}" }, { canEdit: true }), "");
});

test("bid page: checklist card and file-kind tags; no personal state without the cookie", async () => {
  const env = makeEnv({ vars: LOCAL });
  addBid(env, "R1", { attach: files("제안요청서.hwp", "붙임1.hwp"), qual: JSON.stringify({ pq: 1 }), method: "협상에 의한 계약" });
  const res = await call(env, "/bid/R1-000");
  const h = await res.text();
  assert.equal(res.status, 200);
  assert.ok(h.includes('id="checklist"') && h.includes('data-k="a_rfp"') && h.includes('data-k="q_pq"') && h.includes('data-k="m_nego1"'));
  assert.ok(h.includes("분류하지 못한 첨부 1개: 붙임1.hwp"));
  assert.ok(h.includes(".ck-list{"), "checklist CSS is attached");
  if (h.includes('id="attach"')) assert.ok(h.includes('<span class="muted att-kind">제안요청서</span>'));
  assert.ok(!h.includes('type="checkbox" id="ck-'), "check boxes live only in the 서류함");
});

test("서류함: per-item checks are saved, validated and shown; read-only after the paid period", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a")); addSub(env, ID("b"));
  addBid(env, "R1", { attach: files("제안요청서.hwp", "제출서식.hwp"), qual: JSON.stringify({ pq: 1 }), method: "협상에 의한 계약" });
  await post(env, `/api/sub/${ID("a")}/save`, { bid_no: "R1" });
  const row = () => env.DB.q("SELECT checks FROM saved_bids WHERE sub_id=? AND bid_no='R1'", ID("a"))[0].checks;
  assert.equal(row(), "[]");

  let h = await (await call(env, `/manage/${ID("a")}/saved`)).text();
  assert.ok(h.includes(`<form method="post" action="/api/sub/${ID("a")}/checks">`) && h.includes("준비서류·확인사항 <b>0/5</b>"));
  assert.ok(h.includes('name="c" value="a_rfp"') && h.includes('name="c" value="m_nego2"') && h.includes(CHECK_NOTE));

  // 폼: 체크한 것 전체를 보낸다 (같은 이름 여러 개). 모르는 키는 버린다
  const res = await post(env, `/api/sub/${ID("a")}/checks`, "bid_no=R1&c=q_pq&c=a_rfp&c=evil%3Cscript%3E&c=a_rfp");
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), `/manage/${ID("a")}/saved?msg=checked#sv-R1`);
  assert.equal(row(), '["a_rfp","q_pq"]');
  h = await (await call(env, `/manage/${ID("a")}/saved?msg=checked`)).text();
  assert.ok(h.includes("체크 표시를 저장했습니다.") && h.includes("준비서류·확인사항 <b>2/5</b>"));
  assert.match(h, /name="c" value="a_rfp" checked>/);
  assert.match(h, /name="c" value="a_form">/);

  // JSON 요청, 그리고 모두 풀기
  const j = await call(env, `/api/sub/${ID("a")}/checks`, { method: "POST", headers: { "content-type": "application/json", origin: O }, body: JSON.stringify({ bid_no: "R1", checks: ["m_nego1", "nope", 3] }) });
  assert.deepEqual([j.status, (await j.json()).checks], [200, ["m_nego1"]]);
  assert.equal((await post(env, `/api/sub/${ID("a")}/checks`, { bid_no: "R1" })).status, 303);
  assert.equal(row(), "[]");

  // 잘못된 요청
  assert.equal((await post(env, `/api/sub/${ID("a")}/checks`, { bid_no: "a b';--", c: "a_rfp" })).status, 400);
  assert.equal((await post(env, `/api/sub/${ID("a")}/checks`, { bid_no: "NOPE", c: "a_rfp" })).status, 404, "not in the 서류함");
  assert.equal((await post(env, `/api/sub/${ID("b")}/checks`, { bid_no: "R1", c: "a_rfp" })).status, 404, "another sub's 서류함 is untouched");
  assert.equal((await post(env, `/api/sub/${ID("9")}/checks`, { bid_no: "R1", c: "a_rfp" })).status, 404);
  assert.equal((await post(env, `/api/sub/${ID("a")}/checks`, { bid_no: "R1", c: "a_rfp" }, { origin: "https://evil.example" })).status, 403, "cross-site POST refused");
  assert.equal((await post(env, `/api/sub/me/checks`, { bid_no: "R1", c: "a_rfp" })).status, 404, "cookie route needs the manage cookie");
  assert.equal(row(), "[]");

  // 이용 기간이 끝나면 읽기만
  await post(env, `/api/sub/${ID("a")}/checks`, { bid_no: "R1", c: "a_rfp" });
  env.DB.q("UPDATE subs SET paid_until=? WHERE id=?", days(-1).toISOString(), ID("a"));
  assert.equal((await post(env, `/api/sub/${ID("a")}/checks`, { bid_no: "R1", c: "q_pq" })).status, 403);
  assert.equal(row(), '["a_rfp"]');
  h = await (await call(env, `/manage/${ID("a")}/saved`)).text();
  assert.ok(!h.includes(`/api/sub/${ID("a")}/checks`) && h.includes('value="a_rfp" checked disabled'));
});
