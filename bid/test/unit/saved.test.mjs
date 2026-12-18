// [출시 5] 관심공고 서류함: 담기·상태·메모·빼기, 접근 조건(이용 기간, 관리 주소·쿠키·Origin), 달력 주소, 보관 기간 예외
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { runRetention } from "../../src/collect/retention.js";
import { SAVED_MAX, cleanMemo, isBidNo, scheduleBox } from "../../src/features/saved.js";
import { maskEmail } from "../../src/features/common.js";

const O = "http://127.0.0.1:8790";
const LOCAL = { SITE_URL: O, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", AI_MOCK: "1" };
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(O + path, { redirect: "manual", ...init, headers: { "user-agent": "Mozilla/5.0 unit", ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const post = (env, path, fields, headers = {}) => call(env, path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: O, ...headers }, body: new URLSearchParams(fields).toString() });
const ID = (c) => c.repeat(32);
const days = (n) => new Date(Date.now() + n * 864e5);
function addSub(env, id, { confirmed = 1, until = days(5).toISOString() } = {}) {
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES (?,?,?,?,?,?)", id, `${id.slice(0, 3)}@example.com`, "청소", confirmed, until, new Date().toISOString());
}
function addBid(env, no, { ord = "000", name = `청소 ${no}`, clse = kst(days(6)), kind = "등록공고", src = "g2b", seen = kst(days(-1)), qual = null } = {}) {
  env.DB.q("INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,presmpt,ntce_dt,clse_dt,openg_dt,first_seen,updated_at,src,qual,raw) VALUES (?,?,?,'용역',?,'기관','구청',?,30000000,?,?,?,?,'t',?,?,'{}')",
    `${no}-${ord}`, no, ord, name, kind, seen, clse, clse, seen, src, qual);
}
const saved = (env, sub) => env.DB.q("SELECT bid_no, status, memo, remind FROM saved_bids WHERE sub_id=? ORDER BY bid_no", sub);
const cookieOf = (res) => (res.headers.get("set-cookie") || "").split(";")[0];

test("input helpers", () => {
  assert.ok(isBidNo("R26BK00123456") && isBidNo("20261212345") && isBidNo("lh-가1.2_3"));
  for (const bad of ["", "a b", "a/b", "<x>", "a".repeat(61), "a'b", null]) assert.equal(isBidNo(bad), false, String(bad));
  assert.equal(cleanMemo("  가격\n검토\t중 \u0000 "), "가격 검토 중");
  assert.equal(cleanMemo("가".repeat(300)).length, 200);
});

test("mail link: GET only shows a confirm page (nothing saved); the POST button saves; cal token is created", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a")); addBid(env, "R26BK001", { name: "청사 <b>청소</b>" });
  const get = await call(env, `/save/${ID("a")}/R26BK001`);
  const h = await get.text();
  assert.equal(get.status, 200);
  assert.match(get.headers.get("cache-control"), /no-store/);
  assert.match(h, /<meta name="robots" content="noindex/);
  assert.ok(h.includes(`<form method="post" action="/api/sub/${ID("a")}/save">`) && h.includes('name="bid_no" value="R26BK001"'));
  assert.ok(h.includes("청사 &lt;b&gt;청소&lt;/b&gt;") && !h.includes("<b>청소</b>"), "bid name escaped");
  assert.deepEqual(saved(env, ID("a")), [], "opening the link (mail preview robots) does not save");

  const res = await post(env, `/api/sub/${ID("a")}/save`, { bid_no: "R26BK001" });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), `/manage/${ID("a")}/saved?msg=saved#sv-R26BK001`);
  assert.deepEqual(saved(env, ID("a")), [{ bid_no: "R26BK001", status: "review", memo: "", remind: 0 }]);
  assert.match(env.DB.q("SELECT cal_token FROM subs WHERE id=?", ID("a"))[0].cal_token, /^[0-9a-f]{32}$/);
  // 두 번 눌러도 한 건
  await post(env, `/api/sub/${ID("a")}/save`, { bid_no: "R26BK001" });
  assert.equal(saved(env, ID("a")).length, 1);
  assert.ok((await (await call(env, `/save/${ID("a")}/R26BK001`)).text()).includes("이미 서류함에 담긴 공고입니다"));
  // 잘못된 링크
  assert.equal((await call(env, `/save/${ID("9")}/R26BK001`)).status, 404);
  assert.equal((await call(env, `/save/${ID("a")}/NOPE`)).status, 404);
  assert.equal((await call(env, `/save/${ID("a")}/${encodeURIComponent("a<b")}`)).status, 404);
});

test("validation: unknown/cancelled bid, bad bid_no, bad status, unconfirmed sub, cross-site origin, JSON body", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a")); addSub(env, ID("c"), { confirmed: 0 });
  addBid(env, "OK1"); addBid(env, "CAN1", { kind: "취소공고" }); addBid(env, "BIZ1", { src: "bizinfo" });
  const st = async (fields, path = `/api/sub/${ID("a")}/save`, headers = {}) => (await post(env, path, fields, headers)).status;
  assert.equal(await st({ bid_no: "NOPE" }), 404);
  assert.equal(await st({ bid_no: "CAN1" }), 400);
  assert.equal(await st({ bid_no: "BIZ1" }), 404);
  assert.equal(await st({ bid_no: "a b';--" }), 400);
  assert.equal(await st({}), 400);
  assert.equal(await st({ bid_no: "OK1" }, `/api/sub/${ID("c")}/save`), 404, "unconfirmed sub cannot save");
  assert.equal(await st({ bid_no: "OK1" }, `/api/sub/${ID("9")}/save`), 404);
  assert.equal(await st({ bid_no: "OK1" }, `/api/sub/${ID("a")}/save`, { origin: "https://evil.example" }), 403, "cross-site POST refused by the shared Origin check");
  assert.deepEqual(saved(env, ID("a")), []);
  assert.equal(await st({ bid_no: "OK1" }), 303);
  assert.equal(await st({ bid_no: "OK1", status: "won" }, `/api/sub/${ID("a")}/status`), 400);
  assert.equal(await st({ bid_no: "OK1" }, `/api/sub/${ID("a")}/status`), 400, "nothing to change");
  assert.equal(await st({ bid_no: "CAN1", status: "join" }, `/api/sub/${ID("a")}/status`), 404, "not in the 서류함");
  // JSON 요청에는 JSON 으로 답한다
  const j = await call(env, `/api/sub/${ID("a")}/status`, { method: "POST", headers: { "content-type": "application/json", origin: O }, body: JSON.stringify({ bid_no: "OK1", status: "join", memo: "<script>x</script>" + "가".repeat(300) }) });
  assert.equal(j.status, 200);
  assert.equal((await j.json()).ok, true);
  const row = saved(env, ID("a"))[0];
  assert.equal(row.status, "join");
  assert.equal(row.memo.length, 200);
  // 큰 본문은 공용 한도(4KB)에서 걸린다
  assert.equal(await st({ bid_no: "OK1", memo: "가".repeat(3000) }, `/api/sub/${ID("a")}/status`), 413);
});

test("서류함 page: grouped by status, timeline, memo escaped, noindex + no-store, sets the manage cookie; linked from the manage page", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a"));
  addBid(env, "R1", { name: "가 공고", qual: JSON.stringify({ qlfctDt: kst(days(5)) }) }); addBid(env, "R2", { name: "나 공고" }); addBid(env, "R3", { name: "다 공고" });
  for (const no of ["R1", "R2", "R3"]) await post(env, `/api/sub/${ID("a")}/save`, { bid_no: no });
  await post(env, `/api/sub/${ID("a")}/status`, { bid_no: "R1", status: "join", memo: '투찰 전 <img src=x onerror=1> "확인"' });
  await post(env, `/api/sub/${ID("a")}/status`, { bid_no: "R3", status: "drop" });
  // 담은 뒤 정정(새 차수)과 취소
  addBid(env, "R2", { ord: "001", name: "나 공고 정정", seen: kst(days(1)) });
  env.DB.q("UPDATE bids SET ntce_kind='취소공고' WHERE id='R3-000'");

  const res = await call(env, `/manage/${ID("a")}/saved?msg=updated`);
  const h = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.match(h, /<meta name="robots" content="noindex/);
  const ck = res.headers.get("set-cookie");
  assert.ok(ck.startsWith(`__Host-m=${ID("a")};`) && /HttpOnly/.test(ck) && /Secure/.test(ck) && /SameSite=Lax/.test(ck) && /Path=\//.test(ck) && /Max-Age=2592000/.test(ck));
  assert.ok(h.includes("3건 / 최대 200건") && h.includes("저장했습니다."));
  assert.ok(h.indexOf('data-status="join"') < h.indexOf('data-status="review"') && h.indexOf('data-status="review"') < h.indexOf('data-status="drop"'));
  assert.ok(h.includes("투찰 전 &lt;img src=x onerror=1&gt; &quot;확인&quot;") && !h.includes("<img src=x"), "memo escaped");
  assert.ok(h.includes("나 공고 정정") && h.includes('<a href="/bid/R2-001">담은 뒤 새 차수가 올라옴 · 공고 보기</a>'), "shows the latest ord and flags the new ord");
  assert.ok(!h.includes("#changes") && !h.includes("담은 뒤 정정됨"), "no link to a changes card that may not exist (재공고, 비교 기록 없음)");
  assert.ok(h.includes("취소된 공고"));
  assert.ok(h.includes("<span>참가자격 등록마감</span>") && h.includes("<span>투찰 마감</span>") && h.includes("<span>개찰</span>"));
  assert.ok(h.includes("(추정)") && h.includes("통상 기준(투찰 마감 전날)"), "estimated 등록마감 is labelled with its basis");
  assert.ok(h.includes("메모에는 이름·전화번호 같은 개인정보를 적지 마세요") && h.includes("달력은 보조 수단입니다"));
  const token = env.DB.q("SELECT cal_token FROM subs WHERE id=?", ID("a"))[0].cal_token;
  assert.ok(h.includes(`${O}/cal/${token}.ics`));
  assert.ok(!/예측|추천|낙찰 확률/.test(h));

  const m = await call(env, `/manage/${ID("a")}`);
  assert.ok((await m.text()).includes(`href="/manage/${ID("a")}/saved"`));
  assert.ok(m.headers.get("set-cookie").startsWith(`__Host-m=${ID("a")};`));
  assert.equal((await call(env, `/manage/${ID("9")}/saved`)).status, 404);
  assert.match(await (await call(env, "/robots.txt")).text(), /Disallow: \/save\/\nDisallow: \/saved\nDisallow: \/cal\//);
});

test("after the paid period: read and remove only; calendar stops", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a")); addBid(env, "R1"); addBid(env, "R2");
  await post(env, `/api/sub/${ID("a")}/save`, { bid_no: "R1" });
  const token = env.DB.q("SELECT cal_token FROM subs")[0].cal_token;
  assert.equal((await call(env, `/cal/${token}.ics`)).status, 200);
  env.DB.q("UPDATE subs SET paid_until=?", days(-1).toISOString());
  assert.equal((await post(env, `/api/sub/${ID("a")}/save`, { bid_no: "R2" })).status, 403);
  assert.equal((await post(env, `/api/sub/${ID("a")}/status`, { bid_no: "R1", status: "join" })).status, 403);
  assert.equal((await post(env, `/api/sub/${ID("a")}/cal-reset`, {})).status, 403);
  assert.deepEqual(saved(env, ID("a")), [{ bid_no: "R1", status: "review", memo: "", remind: 0 }]);
  const page = await (await call(env, `/manage/${ID("a")}/saved`)).text();
  assert.ok(page.includes("이용 기간이 끝나 서류함은 읽기만 됩니다") && !page.includes(`/api/sub/${ID("a")}/status`) && page.includes(`/api/sub/${ID("a")}/unsave`));
  assert.ok(!page.includes(token), "calendar address is not shown while expired");
  assert.ok((await (await call(env, `/save/${ID("a")}/R2`)).text()).includes("이용 기간이 끝나 담을 수 없습니다"));
  const cal = await call(env, `/cal/${token}.ics`);
  assert.equal(cal.status, 403);
  assert.ok((await cal.text()).includes("달력 갱신이 멈췄습니다"));
  // 빼기는 된다
  assert.equal((await post(env, `/api/sub/${ID("a")}/unsave`, { bid_no: "R1" })).status, 303);
  assert.deepEqual(saved(env, ID("a")), []);
});

test("limit of 200 per sub", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a")); addBid(env, "NEW1");
  const now = new Date().toISOString();
  for (let i = 0; i < SAVED_MAX; i++) env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,created_at) VALUES (?,?,?)", ID("a"), `X${i}`, now);
  const res = await post(env, `/api/sub/${ID("a")}/save`, { bid_no: "NEW1" });
  assert.equal(res.status, 409);
  assert.ok((await res.text()).includes("200건까지"));
  assert.equal(saved(env, ID("a")).length, SAVED_MAX);
  // 이미 담긴 공고를 다시 누르는 것은 오류가 아니다
  addBid(env, "X0");
  assert.equal((await post(env, `/api/sub/${ID("a")}/save`, { bid_no: "X0" })).status, 303);
});

test("bid page: schedule card for everyone; save button only with the manage cookie; cookie POST needs a same-site Origin", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a")); addBid(env, "R1");
  const anon = await call(env, "/bid/R1-000");
  const ah = await anon.text();
  assert.ok(ah.includes('id="schedule"') && ah.includes("투찰 마감") && ah.includes('href="/bid/R1-000.ics"'));
  assert.ok(ah.includes("참고용") && ah.includes("(추정)"));
  assert.ok(!ah.includes("/api/sub/me/save") && ah.includes('href="/alerts"'), "no cookie: explains how, no button");
  assert.ok(!/no-store/.test(anon.headers.get("cache-control") || ""), "public page stays cacheable");

  const cookie = cookieOf(await call(env, `/manage/${ID("a")}`));
  const mine = await call(env, "/bid/R1-000", { headers: { cookie } });
  const mh = await mine.text();
  assert.ok(mh.includes('<form method="post" action="/api/sub/me/save">') && mh.includes('name="next" value="/bid/R1-000"'));
  assert.ok(!mh.includes(ID("a")), "the manage address is never written into the bid page");
  assert.match(mine.headers.get("cache-control"), /no-store/);

  // 쿠키로 담기: Origin 이 없거나 다르면 거절
  const body = new URLSearchParams({ bid_no: "R1", next: "/bid/R1-000" }).toString(), ct = { "content-type": "application/x-www-form-urlencoded", cookie };
  assert.equal((await call(env, "/api/sub/me/save", { method: "POST", headers: ct, body })).status, 403, "no Origin header");
  assert.equal((await call(env, "/api/sub/me/save", { method: "POST", headers: { ...ct, origin: "https://evil.example" }, body })).status, 403);
  assert.equal((await post(env, "/api/sub/me/save", { bid_no: "R1" })).status, 404, "no cookie");
  assert.equal((await post(env, "/api/sub/me/save", { bid_no: "R1" }, { cookie: `__Host-m=${ID("9")}` })).status, 404, "unknown id in the cookie");
  assert.deepEqual(saved(env, ID("a")), []);
  const ok = await post(env, "/api/sub/me/save", { bid_no: "R1", next: "/bid/R1-000" }, { cookie });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get("location"), "/bid/R1-000");
  assert.equal(saved(env, ID("a")).length, 1);
  // 돌아갈 주소는 공고 화면만 받는다 (다른 사이트로 보내지 않는다)
  const evil = await post(env, "/api/sub/me/save", { bid_no: "R1", next: "//evil.example/x" }, { cookie });
  assert.equal(evil.headers.get("location"), `/manage/${ID("a")}/saved?msg=saved#sv-R1`);

  const after = await (await call(env, "/bid/R1-000", { headers: { cookie } })).text();
  assert.ok(after.includes("내 서류함에 담긴 공고입니다") && after.includes('action="/api/sub/me/unsave"') && !after.includes(ID("a")));
  // 어느 알림의 서류함인지 가린 이메일로 보인다 (주소 전체는 적지 않는다)
  assert.ok(mh.includes('id="save-who"') && mh.includes("aa***@example.com 알림의 서류함") && !mh.includes("aaa@example.com"));
  assert.ok(after.includes("aa***@example.com 알림의 서류함") && !after.includes("aaa@example.com"));
  const go = await call(env, "/saved", { headers: { cookie } });
  assert.equal(go.status, 303);
  assert.equal(go.headers.get("location"), `/manage/${ID("a")}/saved`);
  assert.equal((await call(env, "/saved")).status, 404);
  // 부품 단독: 일정이 하나도 없으면 카드를 내지 않는다
  assert.equal(scheduleBox({ id: "x", no: "x", name: "x" }), "");
});

test("manage cookie cannot be switched by opening a link (GET); only the same-origin button on the 서류함 page switches it", async () => {
  const env = makeEnv({ vars: LOCAL });
  const A = ID("a"), V = ID("b"); // A = 남(공격자)의 알림, V = 내 알림
  addSub(env, A); addSub(env, V); addBid(env, "R1");
  assert.equal(maskEmail("kim@example.com"), "ki***@example.com");
  assert.equal(maskEmail("ab@x.kr"), "a***@x.kr");
  assert.equal(maskEmail("a@x.kr"), "a***@x.kr");
  assert.equal(maskEmail("nope"), "");
  const mine = cookieOf(await call(env, `/manage/${V}`));
  assert.equal(mine, `__Host-m=${V}`);
  // 내 쿠키가 있는 브라우저로 남의 관리 주소 세 가지를 연다: 어느 것도 쿠키를 바꾸지 않는다
  for (const path of [`/manage/${A}`, `/manage/${A}/saved`, `/save/${A}/R1`, `/save/${A}/NOPE`]) {
    const res = await call(env, path, { headers: { cookie: mine } });
    assert.equal(res.headers.get("set-cookie"), null, path);
    assert.match(res.headers.get("cache-control"), /no-store/);
  }
  // 그 뒤 공고 화면의 버튼은 여전히 내 서류함에 담는다
  const bidPage = await (await call(env, "/bid/R1-000", { headers: { cookie: mine } })).text();
  assert.ok(bidPage.includes("bb***@example.com 알림의 서류함") && !bidPage.includes("aa***@"));
  assert.equal((await post(env, "/api/sub/me/save", { bid_no: "R1" }, { cookie: mine })).status, 303);
  assert.deepEqual([saved(env, V).length, saved(env, A).length], [1, 0]);
  // 같은 구독이면 기간을 늘려 다시 심는다. 쿠키가 없으면 심는다
  assert.equal(cookieOf(await call(env, `/manage/${V}/saved`, { headers: { cookie: mine } })), mine);
  assert.equal(cookieOf(await call(env, `/save/${A}/R1`)), `__Host-m=${A}`);
  // 쿠키의 구독이 없어졌으면(수신 중단) 새로 연 것으로 바꾼다
  assert.equal(cookieOf(await call(env, `/manage/${A}`, { headers: { cookie: `__Host-m=${ID("9")}` } })), `__Host-m=${A}`);
  // 확인 화면은 누구의 서류함인지 밝힌다
  const confirm = await (await call(env, `/save/${A}/R1`, { headers: { cookie: mine } })).text();
  assert.ok(confirm.includes('id="save-who"') && confirm.includes("aa***@example.com") && !confirm.includes("aaa@example.com"));
  // 다른 알림의 서류함·관리 화면: 지금 어디에 묶여 있는지 알리고, 서류함에는 바꾸는 버튼이 있다
  const mp = await (await call(env, `/manage/${A}`, { headers: { cookie: mine } })).text();
  assert.ok(mp.includes('id="bound-other"') && mp.includes("bb***@example.com"));
  const sp = await (await call(env, `/manage/${A}/saved`, { headers: { cookie: mine } })).text();
  assert.ok(sp.includes('id="bound-other"') && sp.includes("bb***@example.com") && sp.includes(`action="/api/sub/${A}/bind"`));
  assert.ok(!(await (await call(env, `/manage/${V}/saved`, { headers: { cookie: mine } })).text()).includes('id="bound-other"'));
  // 바꾸기: 같은 출처의 POST 만. Origin 이 없거나 다르면 받지 않는다. GET 은 없다
  const ct = { "content-type": "application/x-www-form-urlencoded", cookie: mine };
  for (const headers of [ct, { ...ct, origin: "https://evil.example" }]) {
    const res = await call(env, `/api/sub/${A}/bind`, { method: "POST", headers, body: "" });
    assert.equal(res.status, 403);
    assert.equal(res.headers.get("set-cookie"), null);
  }
  assert.equal((await call(env, `/api/sub/${A}/bind`, { headers: { cookie: mine } })).headers.get("set-cookie"), null);
  assert.equal((await post(env, `/api/sub/${ID("9")}/bind`, {}, { cookie: mine })).status, 404);
  const ok = await post(env, `/api/sub/${A}/bind`, {}, { cookie: mine });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get("location"), `/manage/${A}/saved?msg=bound`);
  const ck = ok.headers.get("set-cookie");
  assert.ok(ck.startsWith(`__Host-m=${A};`) && /HttpOnly/.test(ck) && /Secure/.test(ck) && /SameSite=Lax/.test(ck));
  assert.ok((await (await call(env, `/manage/${A}/saved?msg=bound`, { headers: { cookie: `__Host-m=${A}` } })).text()).includes("이 서류함에 담습니다"));
});

test("ICS routes: one bid (public, latest ord) and the whole 서류함 by calendar token; reset closes the old address", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a"));
  const clse = "2030-03-10 18:00:00";
  addBid(env, "R1", { name: "가 공고", clse, qual: JSON.stringify({ qlfctDt: "2030-03-09 18:00:00" }) });
  addBid(env, "R1", { ord: "001", name: "가 공고 정정", clse: "2030-03-12 18:00:00", qual: JSON.stringify({ qlfctDt: "2030-03-09 18:00:00" }) });
  addBid(env, "R2", { name: "나 공고", clse }); addBid(env, "R3", { name: "다 공고", clse }); addBid(env, "R4", { name: "라 공고", clse });
  const one = await call(env, "/bid/R1-000.ics");
  const t = (await one.text()).replace(/\r\n /g, "");
  assert.equal(one.status, 200);
  assert.match(one.headers.get("content-type"), /^text\/calendar; charset=utf-8/);
  assert.match(one.headers.get("content-disposition"), /attachment; filename="bid-R1\.ics"/);
  assert.equal(one.headers.get("x-robots-tag"), "noindex");
  assert.ok(t.includes("DTEND:20300312T090000Z") && t.includes("가 공고 정정"), "the old ord's address gives the latest schedule");
  assert.ok(t.includes(`URL:${O}/bid/R1-001`) && t.includes("UID:R1-close@127.0.0.1"));
  assert.equal((await call(env, "/bid/NOPE-000.ics")).status, 404);

  for (const no of ["R1", "R2", "R3", "R4"]) await post(env, `/api/sub/${ID("a")}/save`, { bid_no: no });
  await post(env, `/api/sub/${ID("a")}/status`, { bid_no: "R2", status: "done", memo: "비밀 메모" });
  await post(env, `/api/sub/${ID("a")}/status`, { bid_no: "R3", status: "drop" });
  env.DB.q("UPDATE bids SET ntce_kind='취소공고' WHERE id='R4-000'");
  const token = env.DB.q("SELECT cal_token FROM subs")[0].cal_token;
  const cal = await call(env, `/cal/${token}.ics`);
  const c = (await cal.text()).replace(/\r\n /g, "");
  assert.equal(cal.status, 200);
  assert.match(cal.headers.get("cache-control"), /no-store/);
  const uids = [...c.matchAll(/UID:([^@]+)@/g)].map((x) => x[1]).sort();
  assert.deepEqual(uids, ["R1-close", "R1-open", "R1-reg", "R2-open", "R4-close", "R4-open", "R4-reg"], "three per bid; done = 개찰 only; drop = none");
  assert.equal((c.match(/STATUS:CANCELLED/g) || []).length, 3, "cancelled bid's events are marked");
  assert.ok(!c.includes("비밀 메모") && !c.includes("@example.com") && !c.includes(ID("a")), "no memo, email or manage address in the calendar");
  assert.notEqual(token, ID("a"));
  // 재발급: 예전 주소는 닫힌다
  const r = await post(env, `/api/sub/${ID("a")}/cal-reset`, {});
  assert.equal(r.headers.get("location"), `/manage/${ID("a")}/saved?msg=cal#cal`);
  const next = env.DB.q("SELECT cal_token FROM subs")[0].cal_token;
  assert.notEqual(next, token);
  assert.equal((await call(env, `/cal/${token}.ics`)).status, 404);
  assert.equal((await call(env, `/cal/${next}.ics`)).status, 200);
  assert.equal((await call(env, `/cal/${ID("a")}.ics`)).status, 404, "the manage address is not a calendar address");
  assert.equal((await call(env, "/cal/x.ics")).status, 404);
});

test("unsubscribe deletes the 서류함 and clears the cookie", async () => {
  const env = makeEnv({ vars: LOCAL });
  addSub(env, ID("a")); addSub(env, ID("b")); addBid(env, "R1");
  await post(env, `/api/sub/${ID("a")}/save`, { bid_no: "R1" });
  await post(env, `/api/sub/${ID("b")}/save`, { bid_no: "R1" });
  const res = await post(env, `/unsubscribe/${ID("a")}`, {}, { cookie: `__Host-m=${ID("a")}` });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("set-cookie"), /^__Host-m=;.*Max-Age=0/);
  assert.ok((await res.text()).includes("서류함에 담아 둔 공고와 메모를 삭제했습니다"));
  assert.deepEqual(env.DB.q("SELECT sub_id FROM saved_bids").map((x) => x.sub_id), [ID("b")]);
});

test("retention: saved bids survive the normal cut-off, but not past 365 days after closing", async () => {
  const env = makeEnv({ vars: LOCAL });
  const now = new Date("2026-12-08T20:07:00Z");
  const ins = (no, clse) => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,clse_dt,raw,first_seen,updated_at) VALUES (?,?,'000','용역','x',?,'{}','t','t')", `${no}-000`, no, clse);
  ins("keep", "2026-05-01 10:00:00"); ins("gone", "2026-05-01 10:00:00"); ins("ancient", "2025-11-01 10:00:00"); ins("fresh", "2026-12-01 10:00:00");
  env.DB.q("INSERT INTO bid_licenses VALUES ('keep-000','1','1','x',''), ('gone-000','1','1','x','')");
  for (const no of ["keep", "ancient"]) env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,created_at) VALUES (?,?,'t')", ID("a"), no);
  const r = await runRetention(env, now);
  assert.equal(r.bids, 2);
  assert.deepEqual(env.DB.q("SELECT no FROM bids ORDER BY no").map((x) => x.no), ["fresh", "keep"]);
  assert.deepEqual(env.DB.q("SELECT bid_id FROM bid_licenses").map((x) => x.bid_id), ["keep-000"], "child rows follow the same rule");
});
