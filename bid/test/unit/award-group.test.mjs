// [출시 2] 낙찰방법 묶음(awardGroup·awardWhere), 구독 상세 조건 입력 정리, 검색의 낙찰방법 필터와 /m/ 고정 주소, 조건 저장
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { awardGroup, awardWhere, awardLine, cleanMethods, cleanLicList, cleanSigungu, AWARD_KEYS, AWARD_LABEL, AWARD_SLUG } from "../../src/util.js";
import { matches, bidRowHtml } from "../../src/alerts.js";
import { refreshTopLicenses, topLicenses } from "../../src/has.js";

// 낙찰방법 이름 → 묶음. 운영 DB 의 이름 전체 목록은 이 작업에서 읽지 못했다(원격 조회 금지). 아래는 나라장터에서 쓰이는 이름 꼴과 띄어쓰기 변형이다
const TABLE = [
  ["소액수의견적-2인 이상 견적 제출", "quote"],
  ["소액수의견적(2인이상)", "quote"],
  ["소액수의 견적", "quote"],
  ["2인 이상 견적제출", "quote"],
  ["수의시담", "sidam"],
  ["수의(소액) 시담", "sidam"],
  ["견적에 의한 수의시담", "sidam"],
  ["적격심사제-추정가격 2억원 미만인 용역", "qual"],
  ["적격심사제-10억원 미만 3억원 이상(종합공사)", "qual"],
  ["적격 심사", "qual"],
  ["협상에의한계약", "nego"],
  ["협상에 의한 계약", "nego"],
  // 규격·가격 동시입찰은 협상이 아니다: 협상계약 묶음(협상 규칙 문구, /m/협상계약, 제안서 체크 항목)에 넣지 않는다
  ["규격가격동시입찰", "etc"],
  ["규격·가격 동시입찰", "etc"],
  ["제한적최저가낙찰제", "low"],
  ["제한적 최저가", "low"],
  ["최저가낙찰제", "etc"],
  ["종합심사낙찰제", "etc"],
  ["2단계경쟁", "etc"],
  ["", "etc"],
];

test("awardGroup: name table (spaces ignored, first matching group wins, empty -> etc)", () => {
  for (const [name, g] of TABLE) assert.equal(awardGroup(name), g, name);
  assert.equal(awardGroup(null), "etc");
  assert.equal(awardGroup(undefined), "etc");
  assert.deepEqual(AWARD_KEYS, ["quote", "sidam", "qual", "nego", "low", "etc"]);
  for (const k of AWARD_KEYS) assert.ok(AWARD_LABEL[k]);
  assert.ok(!("etc" in AWARD_SLUG));
});

test("awardWhere (SQL) picks exactly the rows awardGroup (JS) puts in the group", () => {
  const env = makeEnv();
  TABLE.forEach(([name], i) => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,award_method,first_seen,updated_at) VALUES (?,?,'000','용역','x',?,'t','t')", `b${i}-000`, `b${i}`, name));
  for (const k of AWARD_KEYS) {
    const got = env.DB.q(`SELECT award_method FROM bids WHERE ${awardWhere([k])} ORDER BY id`).map((r) => r.award_method).sort();
    assert.deepEqual(got, TABLE.filter(([, g]) => g === k).map(([n]) => n).sort(), k);
  }
  // 낙찰방법이 NULL 인 행: JS 는 etc 로 본다. SQL 도 같아야 한다 (검색·칩 개수·관리 화면 미리보기가 메일과 어긋나지 않게)
  env.DB.q("INSERT INTO bids (id,no,ord,kind,name,award_method,first_seen,updated_at) VALUES ('nul-000','nul','000','용역','x',NULL,'t','t')");
  assert.equal(awardGroup(null), "etc");
  assert.equal(env.DB.q(`SELECT COUNT(*) AS n FROM bids WHERE id='nul-000' AND ${awardWhere(["etc"])}`)[0].n, 1, "NULL award_method is in etc");
  for (const k of AWARD_KEYS.filter((x) => x !== "etc")) assert.equal(env.DB.q(`SELECT COUNT(*) AS n FROM bids WHERE id='nul-000' AND ${awardWhere([k])}`)[0].n, 0, k);
  assert.equal(env.DB.q(`SELECT COUNT(*) AS n FROM bids WHERE id='nul-000' AND ${awardWhere("quote,etc")}`)[0].n, 1);
  env.DB.q("DELETE FROM bids WHERE id='nul-000'");
  const two = env.DB.q(`SELECT COUNT(*) AS n FROM bids WHERE ${awardWhere("quote,etc")}`)[0].n;
  assert.equal(two, TABLE.filter(([, g]) => g === "quote" || g === "etc").length);
  assert.equal(awardWhere(""), "");
  assert.equal(awardWhere("nope, <script>"), "", "unknown keys never reach SQL");
  assert.equal(awardWhere(AWARD_KEYS), "", "all groups = no filter");
  assert.ok(!/[?;]/.test(awardWhere(AWARD_KEYS.slice(0, 3))));
});

test("input cleaning: methods, licence list, sigungu", () => {
  assert.deepEqual(cleanMethods("low, quote,quote,zzz,' OR 1=1"), ["quote", "low"]);
  assert.deepEqual(cleanMethods(["nego", "x"]), ["nego"]);
  assert.deepEqual(cleanMethods(null), []);
  assert.equal(cleanLicList(" 건물위생관리업 ,소독업,, 소 독 업 ,<b>실내건축</b>\"'`"), "건물위생관리업,소독업,b실내건축/b");
  assert.equal(cleanLicList(Array.from({ length: 30 }, (_, i) => `면허${i}`).join(",")).split(",").length, 20);
  assert.ok(cleanLicList("가".repeat(200)).length <= 40);
  assert.equal(cleanLicList(null), "");
  assert.equal(cleanSigungu("  수원시   영통구 "), "수원시 영통구");
  assert.equal(cleanSigungu("<script>"), "");
  assert.equal(cleanSigungu("가".repeat(21)), "");
  assert.equal(cleanSigungu(""), "");
});

test("matches(): methods narrows by group; empty methods = all; empty award_method counts as etc", () => {
  const b = (award_method) => ({ kind: "용역", name: "청사 청소 용역", category: "", dminstt: "구청", clse_dt: "2099-01-01 10:00:00", award_method });
  const sub = (methods) => ({ keywords: "청소", methods });
  assert.ok(matches(sub(""), b("협상에의한계약")));
  assert.ok(matches(sub(undefined), b("")));
  assert.ok(matches(sub("quote"), b("소액수의견적-2인 이상 견적 제출")));
  assert.ok(!matches(sub("quote"), b("협상에의한계약")));
  assert.ok(matches(sub("quote,sidam,qual,low,etc"), b("적격심사제-추정가격 2억원 미만인 용역")), "everything except nego");
  assert.ok(!matches(sub("quote,sidam,qual,low,etc"), b("협상에 의한 계약")));
  assert.ok(matches(sub("etc"), b("")) && !matches(sub("quote"), b("")));
  assert.ok(matches(sub("bogus"), b("협상에의한계약")), "unknown value is ignored, not a filter");
});

test("mail row: award group and the notice's own lower-limit rate, no computed amount, escaped", () => {
  const row = { id: "x-000", kind: "용역", name: "청소", dminstt: "구청", presmpt: 50000000, clse_dt: "2099-01-01 10:00:00", award_method: "소액수의견적-2인 이상 견적 제출", lwlt_rate: 88 };
  assert.equal(awardLine(row), "낙찰방법 소액수의 견적 · 공고에 적힌 낙찰하한율 88%");
  assert.equal(awardLine({ award_method: "적격심사제", lwlt_rate: 87.745 }), "낙찰방법 적격심사 · 공고에 적힌 낙찰하한율 87.745%");
  assert.equal(awardLine({ award_method: "협상에의한계약", lwlt_rate: 0 }), "낙찰방법 협상계약");
  assert.equal(awardLine({ award_method: "" }), "");
  assert.equal(awardLine({ award_method: "<i>종합심사</i>", lwlt_rate: 250 }), "낙찰방법 <i>종합심사</i>", "odd rate is not shown");
  const h = bidRowHtml(row, "https://x", "", "참가자격: 확인 필요 — 실적 제한이 있습니다");
  assert.ok(h.includes("낙찰방법 소액수의 견적 · 공고에 적힌 낙찰하한율 88%"));
  assert.ok(h.includes("참가자격: 확인 필요 — 실적 제한이 있습니다"));
  assert.ok(!/하한가|4,400만|44,000,000/.test(h), "no amount is computed from 추정가격 × 하한율");
  assert.ok(bidRowHtml({ ...row, award_method: "<i>종합심사</i>" }, "").includes("&lt;i&gt;종합심사&lt;/i&gt;"));
  assert.ok(!bidRowHtml({ ...row, award_method: "" }, "").includes("낙찰방법"));
});

// ---------------------------------------------------------------- Worker 경로
const BASE = "http://127.0.0.1:8790";
const UA = { "user-agent": "Mozilla/5.0 unit" };
const VARS = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1" };
async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(BASE + path, { ...init, headers: { ...UA, ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const post = (env, path, body) => call(env, path, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify(body) });
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
function seedBids(env) {
  const now = kst(new Date()), clse = kst(new Date(Date.now() + 5 * 864e5));
  const ins = (no, name, method, rate = null) => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,award_method,lwlt_rate,presmpt,ntce_dt,clse_dt,first_seen,updated_at) VALUES (?,?,'000','용역',?,'기관','구청','등록공고',?,?,30000000,?,?,?,?)", `${no}-000`, no, name, method, rate, now, clse, now, now);
  ins("Q1", "청사 청소 견적 공고", "소액수의견적-2인 이상 견적 제출", 88);
  ins("N1", "청소 로봇 제안 공고", "협상에의한계약");
  ins("E1", "청소 기타 공고", "");
}

test("search: ?method= filters the list; /m/<name> is a fixed address; unknown names are 404", async () => {
  const env = makeEnv({ vars: VARS });
  seedBids(env);
  let h = await (await call(env, "/?method=quote")).text();
  assert.ok(h.includes("청사 청소 견적 공고") && !h.includes("청소 로봇 제안 공고") && !h.includes("청소 기타 공고"));
  assert.match(h, /<meta name="robots" content="noindex/, "query filter pages are not indexed");
  assert.ok(h.includes('name="method" value="quote"'), "the keyword search keeps the method");
  h = await (await call(env, "/?method=etc&q=" + encodeURIComponent("청소"))).text();
  assert.ok(h.includes("청소 기타 공고") && !h.includes("청사 청소 견적 공고"));
  h = await (await call(env, "/?method=" + encodeURIComponent("' OR 1=1 --"))).text();
  assert.ok(h.includes("청소 로봇 제안 공고") && h.includes("청사 청소 견적 공고"), "bad value = no filter");

  const res = await call(env, "/m/" + encodeURIComponent("소액수의"));
  assert.equal(res.status, 200);
  h = await res.text();
  assert.ok(h.includes("청사 청소 견적 공고") && !h.includes("청소 로봇 제안 공고"));
  assert.ok(h.includes("<title>소액수의 견적 입찰공고"));
  assert.ok(h.includes("공고에 적힌 낙찰방법"), "says what the grouping is based on");
  assert.doesNotMatch(h, /<meta name="robots" content="noindex/);
  assert.ok(!/예측|추천|낙찰 확률/.test(h));
  assert.equal((await call(env, "/m/" + encodeURIComponent("없는방법"))).status, 404);
  assert.equal((await call(env, "/m/etc")).status, 404);

  const sm = await (await call(env, "/sitemap-pages.xml")).text();
  assert.ok(sm.includes("/m/" + encodeURIComponent("소액수의")) && sm.includes("/m/" + encodeURIComponent("협상계약")));
  assert.ok(!sm.includes("/m/" + encodeURIComponent("적격심사")), "empty groups stay out of the sitemap");
  assert.deepEqual(env.DB.q("SELECT area, msg FROM logs WHERE level='error'"), []);
});

test("manage: detail conditions are validated, saved only with detail=1, shown escaped on a noindex page", async () => {
  const env = makeEnv({ vars: VARS });
  seedBids(env);
  const id = "a".repeat(32);
  env.DB.q("INSERT INTO subs (id,email,keywords,region,confirmed,paid_until,created_at) VALUES (?,?,?,?,1,?,?)", id, "a@example.com", "청소", "경기", new Date(Date.now() + 5 * 864e5).toISOString(), new Date().toISOString());
  let r = await post(env, `/api/sub/${id}`, { keywords: "청소", region: "경기", detail: 1, methods: "quote,zzz", sigungu: " 수원시 ", lic: "건물위생관리업, <script>alert(1)</script>", lic_complete: 1, elig: 1 });
  let j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.preview, 1, "preview counts only the chosen award group");
  let row = env.DB.q("SELECT methods, lic, sigungu, lic_complete, elig FROM subs WHERE id=?", id)[0];
  assert.deepEqual({ ...row }, { methods: "quote", lic: "건물위생관리업,scriptalert(1)/script", sigungu: "수원시", lic_complete: 1, elig: 1 });

  // 예전 화면(app.js)이 보낸 저장: 상세 조건은 그대로 둔다
  r = await post(env, `/api/sub/${id}`, { keywords: "청소, 방역", region: "경기" });
  j = await r.json();
  assert.equal(j.preview, 1, "still counted with the stored method filter");
  row = env.DB.q("SELECT keywords, methods, lic, elig FROM subs WHERE id=?", id)[0];
  assert.deepEqual({ ...row }, { keywords: "청소,방역", methods: "quote", lic: "건물위생관리업,scriptalert(1)/script", elig: 1 });

  // 값을 비우면 지워진다
  await post(env, `/api/sub/${id}`, { keywords: "청소", detail: 1 });
  row = env.DB.q("SELECT methods, lic, sigungu, lic_complete, elig FROM subs WHERE id=?", id)[0];
  assert.deepEqual({ ...row }, { methods: "", lic: "", sigungu: "", lic_complete: 0, elig: 0 });

  // 다른 사이트에서 온 요청은 거절
  const x = await call(env, `/api/sub/${id}`, { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: JSON.stringify({ keywords: "x", detail: 1, methods: "low" }) });
  assert.equal(x.status, 403);
  assert.equal(env.DB.q("SELECT methods FROM subs WHERE id=?", id)[0].methods, "");

  env.DB.q("UPDATE subs SET methods='nego,low', lic=?, sigungu='수원시', lic_complete=1 WHERE id=?", '소독업,"><img src=x>', id);
  env.DB.q("INSERT INTO bid_licenses (bid_id,grp,sno,name) VALUES ('Q1-000','1','1','건물위생관리업'),('N1-000','1','1','건물위생관리업'),('N1-000','1','2','소독업<b>')");
  assert.deepEqual(await refreshTopLicenses(env), ["건물위생관리업", "소독업<b>"]);
  assert.deepEqual(await topLicenses(env), ["건물위생관리업", "소독업<b>"]);
  const res = await call(env, `/manage/${id}`);
  const h = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("x-robots-tag") || h, /noindex/);
  assert.ok(h.includes('name="methods" value="nego" checked') && h.includes('name="methods" value="low" checked') && !h.includes('name="methods" value="quote" checked'));
  assert.ok(h.includes('name="lic_complete" value="1" checked') && h.includes('value="수원시"'));
  assert.ok(h.includes("&quot;&gt;&lt;img src=x&gt;") && !h.includes('"><img src=x>'));
  assert.ok(h.includes('<option value="소독업&lt;b&gt;">') && h.includes('id="detail" open'));
  assert.ok(h.includes("공고문 원문을 꼭 확인하세요") && h.includes("참고용"));
  assert.ok(!/예측|추천|낙찰 확률/.test(h));
});

test("subscribe: detail conditions are stored with the new application; /alerts carries ?method= into the form", async () => {
  const env = makeEnv({ vars: VARS });
  seedBids(env);
  const r = await post(env, "/api/subscribe", { email: "new@example.com", keywords: "청소", detail: 1, methods: "nego", lic: "소독업", sigungu: "해운대구", region: "부산", lic_complete: 1, elig: 1 });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.preview, 1);
  const row = env.DB.q("SELECT methods, lic, sigungu, lic_complete, elig, confirmed FROM subs WHERE email='new@example.com'")[0];
  assert.deepEqual({ ...row }, { methods: "nego", lic: "소독업", sigungu: "해운대구", lic_complete: 1, elig: 1, confirmed: 0 });
  const h = await (await call(env, "/alerts?method=quote")).text();
  assert.ok(h.includes('name="methods" value="quote" checked') && h.includes('id="detail" open'));
  assert.ok(h.includes("소액수의 견적"));
});
