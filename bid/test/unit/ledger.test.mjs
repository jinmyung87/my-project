// [투찰 장부] 사정률 ↔ 금액 계산, 적기·고치기·지우기, 개찰 뒤 비교와 성적 요약, CSV, 접근 조건, 삭제, 나라장터 개찰 결과 자동 채움과 메일(한 번만)
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { invalidateHas } from "../../src/has.js";
import { sendDigests, dayNote, DAY_NOTE, DAY_NOTE_FIRST, DAY_NOTE_BASIS, DAY_NOTE_FIRST_BASIS, DAY_D1_BUDGET } from "../../src/alerts.js";
import { amtOfRate, rateOfAmt, realRate, realFloor, rateTable, floorRange } from "../../src/features/calc-core.js";
import { compare, warningsOf, summaryOf, pickAward, laterAward, resultStmts, AWARDS_SQL, HIDDEN_CORP, RESULT_MAX } from "../../src/features/ledger-core.js";
import { readEntry, settle, csvCell, LEDGER_MAX } from "../../src/features/ledger.js";
import { award, openResult } from "../../src/collect/normalize.js";
import { alertGets, RESULT_HINT } from "../../src/pages.js";

const O = "http://127.0.0.1:8790";
const LOCAL = { SITE_URL: O, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", AI_MOCK: "1" };
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const ID = (c) => c.repeat(32);
const days = (n) => new Date(Date.now() + n * 864e5);
async function call(env, path, init = {}) {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(O + path, { redirect: "manual", ...init, headers: { "user-agent": "Mozilla/5.0 unit", ...(init.headers || {}) } }), env, ctx);
  await ctx.done();
  return res;
}
const get = async (env, path, headers = {}) => { const res = await call(env, path, { headers }); return { res, h: await res.text() }; };
const post = (env, path, fields, headers = {}) => call(env, path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: O, ...headers }, body: new URLSearchParams(fields).toString() });
const addSub = (env, id, o = {}) => {
  const v = { id, email: `${id.slice(0, 3)}@example.com`, keywords: "없는말", confirmed: 1, paid_until: days(5).toISOString(), created_at: new Date().toISOString(), ...o }, k = Object.keys(v);
  env.DB.q(`INSERT INTO subs (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => v[x]));
};
const addBid = (env, no, o = {}) => {
  const v = { id: `${no}-000`, no, ord: "000", kind: "공사", name: `도로 정비 ${no}`, org: "조달청", dminstt: "가나구청", ntce_kind: "등록공고", presmpt: 50000000, ntce_dt: kst(days(-3)), clse_dt: kst(days(2)), openg_dt: kst(days(2.1)), first_seen: kst(days(-3)), updated_at: "t", src: "g2b",
    lwlt_rate: 89.745, bssamt: 55000000, bss_open_dt: kst(days(-1)), rng_lo: -3, rng_hi: 3, a_yn: "N", bss_at: "x", ...o }, k = Object.keys(v);
  env.DB.q(`INSERT INTO bids (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => v[x]));
};
const addRow = (env, sub, no, o = {}) => {
  const v = { sub_id: sub, bid_no: no, name: `도로 정비 ${no}`, org: "가나구청", kind: "공사", openg_dt: kst(days(-1)), created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z", ...o }, k = Object.keys(v);
  env.DB.q(`INSERT INTO ledger (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => v[x]));
};
const led = (env, sub, no) => env.DB.q("SELECT * FROM ledger WHERE sub_id=? AND bid_no=?", sub, no)[0];
const FORM = { base: "55,000,000", rng_lo: "-3", rng_hi: "3", rate: "89.745", a_amt: "", my_s: "", my_amt: "", result: "", plan_price: "", win_amt: "", bidders: "", memo: "" };

// ---------------------------------------------------------------- 계산
test("one arithmetic: amtOfRate equals the calculator's 사정률 table and realFloor equals floorRange, for many values with and without an A amount", () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let i = 0; i < 400; i++) {
    const base = 1000000 + rnd(2000000000), rate = (80000 + rnd(20000)) / 1000, a = i % 2 ? rnd(Math.floor(base / 5)) : 0, s = (970000 + rnd(60001)) / 10000;
    const own = rateTable({ ok: true, args: { base, lo: -3, hi: 3, rate, a } }, String(s)).rows.find((r) => r.own);
    const amt = amtOfRate({ base, s, rate, a });
    assert.equal(`${amt.toLocaleString("ko-KR")}원`, own.bid, JSON.stringify({ base, rate, a, s }));
    // 거꾸로 계산한 사정률: 그 사정률까지는 하한 이상이고, 0.0001% 더 높으면 하한 미달이다
    const back = rateOfAmt({ base, amt, rate, a });
    assert.ok(back >= s && amtOfRate({ base, s: back, rate, a }) <= amt && amtOfRate({ base, s: Math.round(back * 10000 + 1) / 10000, rate, a }) > amt, JSON.stringify({ base, rate, a, s, back }));
    const plan = Math.floor(base * s / 100);
    assert.equal(realFloor(plan, rate, a), floorRange({ base: plan, lo: 0, hi: 0, rate, a }).floorLo);
  }
  // 손으로 확인한 값: 55,000,000 × 99.8765% = 54,932,075, × 89.745% = 49,298,790.7… → 올림
  assert.equal(amtOfRate({ base: 55000000, s: 99.8765, rate: 89.745 }), 49298791);
  assert.equal(rateOfAmt({ base: 55000000, amt: 49298791, rate: 89.745 }), 99.8765);
  assert.equal(realRate(54932075, 55000000), 99.8765);
  // A값: (54,932,075 − 5,000,000) × 0.89745 + 5,000,000 = 49,811,540.7… → 올림
  assert.equal(amtOfRate({ base: 55000000, s: 99.8765, rate: 89.745, a: 5000000 }), 49811541);
  for (const bad of [{ base: 0, s: 100, rate: 90 }, { base: 1.5, s: 100, rate: 90 }, { base: 100, s: 0, rate: 90 }, { base: 100, s: 100, rate: 0 }, { base: 100, s: 100, rate: 90, a: 100 }, { base: 100, s: 100, rate: 90, a: -1 }]) assert.equal(amtOfRate(bad), null, JSON.stringify(bad));
  assert.equal(rateOfAmt({ base: 55000000, amt: 100, rate: 89.745, a: 50000000 }), null, "an amount no 사정률 can give");
});

test("settle: the side that was typed or changed decides; both changed = the amount that was really submitted decides", () => {
  const v = { base: 55000000, rate: 89.745, a_amt: null, my_s: null, my_amt: null };
  assert.deepEqual(settle({ ...v, my_s: 99.8765 }, "N"), { ok: true, my_s: 99.8765, my_amt: 49298791 });
  assert.deepEqual(settle({ ...v, my_amt: 49298791 }, "N"), { ok: true, my_amt: 49298791, my_s: 99.8765 });
  assert.equal(settle({ ...v, my_s: 101, my_amt: 49298791 }, "N").my_s, 99.8765, "both new: the amount wins");
  const prev = { ...v, my_s: 99.8765, my_amt: 49298791 };
  assert.deepEqual(settle({ ...v, my_s: 100, my_amt: 49298791 }, "N", prev), { ok: true, my_s: 100, my_amt: 49359750 }, "only the 사정률 changed");
  assert.equal(settle({ ...v, my_s: 99.8765, my_amt: 49359750 }, "N", prev).my_s, 100, "only the amount changed");
  assert.deepEqual(settle({ ...v, my_s: 99.8765, my_amt: 49298791 }, "N", prev), { ok: true, my_s: 99.8765, my_amt: 49298791 });
  assert.equal(settle({ ...v, base: 56000000, my_s: 99.8765, my_amt: 49298791 }, "N", prev).my_amt, 49298791, "a corrected 기초금액 never changes the submitted amount");
  assert.notEqual(settle({ ...v, base: 56000000, my_s: 99.8765, my_amt: 49298791 }, "N", prev).my_s, 99.8765);
  // 모르면 계산하지 않는다
  assert.match(settle(v, "N").err, /하나는 적어/);
  assert.deepEqual(settle({ ...v, rate: null, my_amt: 40000000 }, "N"), { ok: true, my_amt: 40000000, my_s: null });
  assert.match(settle({ ...v, rate: null, my_s: 99 }, "N").err, /기초금액과 낙찰하한율/);
  assert.match(settle({ ...v, my_s: 99 }, "Y").err, /A값을 적용합니다/);
  assert.deepEqual(settle({ ...v, my_amt: 49298791 }, "Y"), { ok: true, my_amt: 49298791, my_s: null }, "A값 applies but is unknown: no 사정률 is made up");
  assert.equal(settle({ ...v, a_amt: 0, my_s: 99.8765 }, "Y").my_amt, 49298791, "A값 typed as 0 is an answer");
});

test("readEntry: every field is checked on the server; blanks are null", () => {
  const ok = readEntry({ ...FORM, my_s: " 99.8765% ", bidders: "12곳", memo: "a\nb" });
  assert.deepEqual(ok, { ok: true, v: { base: 55000000, a_amt: null, my_amt: null, plan_price: null, win_amt: null, rate: 89.745, rng_lo: -3, rng_hi: 3, my_s: 99.8765, bidders: 12, result: "", memo: "a b" } });
  assert.equal(readEntry({ ...FORM, rng_lo: "−2", rng_hi: "+2.5" }).v.rng_lo, -2);
  assert.deepEqual(readEntry({}).v.base, null);
  for (const [k, bad] of [["base", "5천만"], ["base", "0"], ["base", "99999999999999"], ["my_amt", "1.5"], ["my_amt", "-5"], ["plan_price", "1e9"], ["win_amt", "=1+1"], ["a_amt", "x"], ["a_amt", "54,000,000"], ["rate", "101"], ["rate", "0"], ["rate", "89.7451"], ["my_s", "-0.5"], ["my_s", "9.9"], ["my_s", "99.87654"], ["bidders", "많음"], ["result", "won"], ["rng_lo", ""], ["rng_lo", "3"], ["rng_hi", "11"]])
    assert.equal(readEntry({ ...FORM, [k]: bad }).ok, false, `${k}=${bad}`);
});

test("compare and warnings: actual 사정률, actual floor, 하한 미달, gap to the winner; warnings state facts and never give a value to use", () => {
  const r = { base: 55000000, rng_lo: -3, rng_hi: 3, rate: 89.745, a_yn: "N", a_amt: null, my_s: 99.8765, my_amt: 49298791, plan_price: 55100000, win_amt: 49500000 };
  const c = compare(r);
  assert.deepEqual(c, { s: 100.1818, diff: -0.3053, floor: 49449495, under: true, over: false, gap: -201209, gapPct: -0.3652, gapBase: "예정가격 대비" });
  assert.equal(floorRange({ base: 55100000, lo: 0, hi: 0, rate: 89.745, a: 0 }).floorLo, 49449495);
  assert.equal(compare({ ...r, my_amt: 49449495 }).under, false, "exactly the floor is not below it");
  const noPlan = compare({ ...r, plan_price: null });
  assert.deepEqual([noPlan.s, noPlan.floor, noPlan.under, noPlan.gapBase], [null, null, null, "기초금액 대비"]);
  assert.deepEqual([compare({ ...r, a_yn: "Y" }).floor, compare({ ...r, a_yn: "Y" }).under], [null, null], "unknown A값: no floor");
  assert.equal(compare({ ...r, a_yn: "Y", a_amt: 5000000 }).floor, realFloor(55100000, 89.745, 5000000));
  assert.deepEqual(warningsOf(r), []);
  const high = warningsOf({ ...r, my_amt: 56650001, my_s: 114 });
  assert.equal(high.length, 2);
  assert.match(high[0], /56,650,001원이 .*가장 높은 금액 56,650,000원보다 큽니다/);
  assert.match(high[1], /내 사정률 114%가 공고의 예비가격 범위\(97% ~ 103%\) 밖입니다\.$/);
  assert.equal(warningsOf({ ...r, my_amt: 56650000, my_s: 103 }).length, 0, "the edge itself is fine");
  assert.match(warningsOf({ ...r, my_s: 96.9, my_amt: 47829601 })[0], /범위 안 어디로 정해져도 하한보다 낮은 금액/);
  assert.deepEqual(warningsOf({ ...r, rng_lo: null, rng_hi: null, my_s: 120, my_amt: 60000000 }), [], "no registered range: nothing is claimed");
  assert.match(warningsOf({ ...r, a_yn: "Y", my_s: null })[0], /A값이 비어 있어/);
  for (const t of [...high, ...warningsOf({ ...r, my_s: 90 })]) assert.ok(!/추천|예측|권장|적정|확률/.test(t), t);
});

test("summary: own rows only; the average 사정률 difference appears from 3 comparable rows and says how many", () => {
  const row = (o) => ({ base: 100000000, rate: 90, a_yn: "N", a_amt: null, my_s: 100, my_amt: 90000000, result: "lose", ...o });
  const two = [row({ plan_price: 100100000 }), row({ plan_price: 99800000, result: "win", win_amt: 90000000 }), row({ result: "under" }), row({ result: "fail" }), row({ result: "" }), row({ result: "win", win_amt: null, my_amt: 80000000 })];
  const a = summaryOf(two);
  assert.deepEqual([a.total, a.win, a.lose, a.under, a.fail, a.none, a.winSum, a.n, a.diff, a.abs], [6, 2, 1, 1, 1, 1, 170000000, 2, null, null]);
  const b = summaryOf([...two, row({ plan_price: 100400000 })]);
  assert.deepEqual([b.n, b.diff, b.abs], [3, -0.1, 0.2333], "(-0.1 + 0.2 - 0.4) / 3 and the average size");
});

// ---------------------------------------------------------------- 화면과 쓰기
test("add from the notice: the form is prefilled, the server computes the other side, the row keeps a snapshot, the bid page never shows the manage address", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a"), me = { cookie: `__Host-m=${id}` };
  addSub(env, id); addBid(env, "R26BK001", { name: "청사 <b>보수</b> 공사" });
  // 공고 화면: 이 브라우저가 알림에 묶여 있을 때만 버튼이 있다
  const anon = (await get(env, "/bid/R26BK001-000")).h, mine = (await get(env, "/bid/R26BK001-000", me)).h;
  assert.ok(!anon.includes("ledger-btn"));
  assert.ok(mine.includes('href="/ledger?bid=R26BK001" rel="nofollow" id="ledger-btn"') && !mine.includes(id));
  const go = await call(env, "/ledger?bid=R26BK001", { headers: me });
  assert.deepEqual([go.status, go.headers.get("location")], [303, `/manage/${id}/ledger/edit?bid=R26BK001`]);
  assert.equal((await call(env, "/ledger?bid=%22%3E", { headers: me })).headers.get("location"), `/manage/${id}/ledger`);
  assert.equal((await call(env, "/ledger")).status, 404);

  const { res, h } = await get(env, `/manage/${id}/ledger/edit?bid=R26BK001`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.match(h, /<meta name="robots" content="noindex/);
  assert.ok(h.includes('name="base" type="text" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="55,000,000" value="55,000,000"') && h.includes('value="89.745"') && h.includes('value="-3"') && h.includes('value="3"'));
  assert.ok(/id="lg-my_s"[^>]*value=""/.test(h) && /id="lg-my_amt"[^>]*placeholder=""[^>]*value=""/.test(h), "no 사정률 or amount is filled in for the user");
  assert.ok(h.includes("청사 &lt;b&gt;보수&lt;/b&gt; 공사") && !h.includes("<b>보수</b>"));
  assert.ok(!/실시간|예측|추천|낙찰 확률/.test(h));
  assert.ok(!/<script(?![^>]*src=)[^>]*>/.test(h) && !/ on[a-z]+="/.test(h), "no inline scripts");
  // 차수까지 붙여 넣은 공고번호도 찾는다
  assert.ok((await get(env, `/manage/${id}/ledger/edit?bid=R26BK001-000`)).h.includes('name="bid_no" value="R26BK001"'));

  const r = await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "R26BK001", my_s: "99.8765", memo: "<i>메모</i>" });
  assert.deepEqual([r.status, r.headers.get("location")], [303, `/manage/${id}/ledger/edit?bid=R26BK001&msg=saved`]);
  const row = led(env, id, "R26BK001");
  assert.deepEqual([row.name, row.org, row.kind, row.base, row.rate, row.rng_lo, row.rng_hi, row.a_yn, row.a_amt, row.my_s, row.my_amt, row.result, row.result_src, row.notified], ["청사 <b>보수</b> 공사", "가나구청", "공사", 55000000, 89.745, -3, 3, "N", null, 99.8765, 49298791, "", "", ""]);
  const after = (await get(env, `/manage/${id}/ledger/edit?bid=R26BK001&msg=saved`)).h;
  assert.ok(after.includes("장부에 저장했습니다.") && after.includes("49,298,791원") && after.includes("&lt;i&gt;메모&lt;/i&gt;"));

  // 결과를 적으면 실제 사정률·하한을 계산한다. 결과를 고르지 않았고 하한보다 낮으면 '하한 미달'
  await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "R26BK001", my_s: "99.8765", my_amt: "49,298,791", plan_price: "55,100,000", win_amt: "49,500,000", bidders: "31" });
  assert.deepEqual([led(env, id, "R26BK001").result, led(env, id, "R26BK001").result_src, led(env, id, "R26BK001").my_s], ["under", "me", 99.8765]);
  // 공고 행이 지워져도 장부에는 남고, 고칠 수도 있다
  env.DB.q("DELETE FROM bids");
  const list = (await get(env, `/manage/${id}/ledger`)).h;
  for (const t of ["하한 미달", "실제 사정률 <b>100.1818%</b>", "실제 하한 <b>49,449,495원</b>", "내 금액이 하한보다 150,704원 낮음", "내 금액과의 차이 -201,209원 (예정가격 대비 -0.3652%p)", "참가 업체 31곳", '<span class="lg-name">청사 &lt;b&gt;보수&lt;/b&gt; 공사</span>']) assert.ok(list.includes(t), t);
  assert.equal((await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "R26BK001", my_amt: "49,298,791", result: "lose" })).status, 303);
  assert.deepEqual([led(env, id, "R26BK001").result, led(env, id, "R26BK001").name], ["lose", "청사 <b>보수</b> 공사"]);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM ledger")[0].n, 1);
  // 서류함·관리 화면에서 가는 길
  addBid(env, "R26BK002");
  env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,created_at) VALUES (?,'R26BK002','2026-12-01T00:00:00.000Z')", id);
  const sv = (await get(env, `/manage/${id}/saved`)).h;
  assert.ok(sv.includes(`href="/manage/${id}/ledger/edit?bid=R26BK002">투찰 장부에 적기</a>`) && sv.includes(`href="/manage/${id}/ledger" id="ledger-link"`));
  assert.ok((await get(env, `/manage/${id}`)).h.includes('투찰 장부 <span class="muted">1건</span>'));
});

test("invalid input re-renders the form with what was typed; warnings are shown after saving", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id); addBid(env, "B1"); addBid(env, "BIZ", { src: "bizinfo" }); addBid(env, "PR", { name: "가상입찰 연습" });
  const res = await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "B1", my_s: '99.9"><script>', memo: "남길 메모" });
  const h = await res.text();
  assert.equal(res.status, 400);
  assert.ok(h.includes("사정률은 기초금액을 100으로 본 값") && h.includes("남길 메모") && h.includes("99.9&quot;&gt;&lt;script&gt;") && !h.includes('"><script>'));
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM ledger")[0].n, 0);
  for (const no of ["NOPE", "BIZ", "PR"]) assert.equal((await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: no, my_s: "99" })).status, 404, no);
  assert.equal((await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "a<b", my_s: "99" })).status, 400);
  assert.equal((await get(env, `/manage/${id}/ledger/edit?bid=NOPE`)).res.status, 404);
  assert.equal((await get(env, `/manage/${id}/ledger/edit?bid=PR`)).res.status, 400);
  await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "B1", my_amt: "57,000,000" });
  const warn = (await get(env, `/manage/${id}/ledger`)).h;
  assert.ok(warn.includes("가장 높은 금액 56,650,000원보다 큽니다") && warn.includes("예비가격 범위(97% ~ 103%) 밖입니다"));
  // JSON 으로도 같은 검사
  const j = await call(env, `/api/sub/${id}/ledger`, { method: "POST", headers: { "content-type": "application/json", origin: O }, body: JSON.stringify({ ...FORM, bid_no: "B1", my_s: 99.8765 }) });
  assert.deepEqual(await j.json(), { ok: true, message: "장부에 저장했습니다.", my_s: 99.8765, my_amt: 49298791 });
});

test("access: other sites, unknown or unconfirmed ids are refused; an expired sub can view, download and delete but not write", async () => {
  const env = makeEnv({ vars: LOCAL }), a = ID("a"), x = ID("e");
  addSub(env, a); addSub(env, x, { paid_until: days(-1).toISOString() }); addSub(env, ID("c"), { confirmed: 0 }); addBid(env, "B1");
  addRow(env, x, "B1", { my_amt: 49298791, my_s: 99.8765 }); addRow(env, a, "B1", { memo: "남의 기록", my_amt: 1 });
  const put = (id, headers) => post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "B1", my_s: "99" }, headers);
  assert.equal((await put(a, { origin: "https://evil.example" })).status, 403);
  for (const id of [ID("9"), ID("c")]) {
    assert.equal((await put(id)).status, 404);
    for (const p of ["ledger", "ledger/edit?bid=B1", "ledger.csv"]) assert.equal((await call(env, `/manage/${id}/${p}`)).status, 404, p);
  }
  // 만료: 보기·내려받기는 되고, 적기·고치기는 안 된다
  const { res, h } = await get(env, `/manage/${x}/ledger`);
  assert.equal(res.status, 200);
  assert.ok(h.includes("이용 기간이 끝나 장부는 보기만 됩니다") && h.includes(`/manage/${x}#pay-card`) && h.includes("49,298,791원") && !h.includes("ledger/edit?bid=") && !h.includes("남의 기록"));
  const ed = (await get(env, `/manage/${x}/ledger/edit?bid=B1`)).h;
  assert.ok(ed.includes("이용 기간이 끝나 적을 수 없습니다") && ed.includes("#pay-card") && !ed.includes("<form"));
  assert.equal((await put(x)).status, 403);
  assert.equal(led(env, x, "B1").my_s, 99.8765);
  assert.equal((await call(env, `/manage/${x}/ledger.csv`)).status, 200);
  assert.equal((await post(env, `/api/sub/${x}/ledger-del`, { bid_no: "B1" })).status, 303);
  assert.equal(led(env, x, "B1"), undefined);
  assert.ok(led(env, a, "B1"), "only the own row is deleted");
});

test("cap: at most LEDGER_MAX rows per sub in one statement; existing rows can still be edited; the list filters by result and is paged", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id); addSub(env, ID("b")); addBid(env, "NEW1"); addBid(env, "R0001");
  for (let i = 0; i < LEDGER_MAX; i++) addRow(env, id, `R${String(i).padStart(4, "0")}`, { my_amt: 1000, result: i < 3 ? "win" : "" });
  const res = await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "NEW1", my_s: "99" });
  assert.equal(res.status, 400);
  assert.ok((await res.text()).includes(`${LEDGER_MAX}건까지`));
  assert.equal((await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "R0001", my_s: "99" })).status, 303);
  assert.equal((await post(env, `/api/sub/${ID("b")}/ledger`, { ...FORM, bid_no: "NEW1", my_s: "99" })).status, 303, "the cap is per sub");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM ledger WHERE sub_id=?", id)[0].n, LEDGER_MAX);
  const items = (h) => h.split('<li id="lg-').length - 1;
  const all = (await get(env, `/manage/${id}/ledger`)).h;
  assert.ok(items(all) === 50 && all.includes("1 / 10쪽") && all.includes(`/manage/${id}/ledger?p=2`));
  const win = (await get(env, `/manage/${id}/ledger?r=win`)).h;
  assert.ok(items(win) === 2 && win.includes('class="chip on" href="/manage/' + id + '/ledger?r=win" aria-current="true">낙찰 2</a>'));
  assert.equal(items((await get(env, `/manage/${id}/ledger?r=%22x&p=-3`)).h), 50, "unknown filter and page are ignored");
});

// ---------------------------------------------------------------- 내려받기
test("CSV: BOM, CRLF, RFC 4180 quoting, formula-injection guard, no-store", async () => {
  assert.deepEqual(["=1+1", "+82", "-3", "@x", "\t=1", "  =1", "가,나", '가"나', "평범", -3, 1.5, null, NaN].map(csvCell), ["'=1+1", "'+82", "'-3", "'@x", "'\t=1", "'  =1", '"가,나"', '"가""나"', "평범", "-3", "1.5", "", ""]);
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id);
  addRow(env, id, "B1", { name: '=HYPERLINK("http://evil","공고")', base: 55000000, rng_lo: -3, rng_hi: 3, rate: 89.745, a_yn: "N", my_s: 99.8765, my_amt: 49298791, result: "under", result_src: "me", plan_price: 55100000, win_amt: 49500000, bidders: 31, memo: "가격, \"검토\"" });
  const res = await call(env, `/manage/${id}/ledger.csv`), buf = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...buf.slice(0, 3)], [0xef, 0xbb, 0xbf], "UTF-8 BOM");
  assert.equal(res.headers.get("content-type"), "text/csv; charset=utf-8");
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.match(res.headers.get("content-disposition"), /^attachment; filename="bid-ledger-\d{4}-\d{2}-\d{2}\.csv"$/);
  assert.equal(res.headers.get("x-robots-tag"), "noindex");
  const lines = new TextDecoder("utf-8", { ignoreBOM: false }).decode(buf).split("\r\n");
  assert.equal(lines.length, 3); assert.equal(lines[2], "");
  assert.ok(lines[0].startsWith("공고번호,공고명,발주기관,구분,개찰일시,기초금액,"));
  assert.ok(lines[1].startsWith(`B1,"'=HYPERLINK(""http://evil"",""공고"")",가나구청,공사,`));
  assert.ok(lines[1].includes(',55000000,-3,3,89.745,,99.8765,49298791,하한 미달,55100000,100.1818,49449495,예,순공사원가 98% 기준은 계산하지 않음,49500000,-201209,31,직접 적음,"가격, ""검토""",'));
});

// ---------------------------------------------------------------- 삭제
test("deleting a sub deletes its ledger: unsubscribe and the daily cleanup of leftovers; privacy page and robots mention it", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id); addSub(env, ID("b"));
  addRow(env, id, "B1"); addRow(env, ID("b"), "B1"); addRow(env, ID("d"), "B1");
  assert.ok((await get(env, `/unsubscribe/${id}`)).h.includes("서류함과 투찰 장부도 함께 삭제됩니다"));
  const res = await post(env, `/unsubscribe/${id}`, {});
  assert.ok((await res.text()).includes("투찰 장부, 서류함에 담아 둔 공고와 메모를 삭제했습니다"));
  assert.deepEqual(env.DB.q("SELECT sub_id FROM ledger ORDER BY sub_id").map((r) => r.sub_id), [ID("b"), ID("d")]);
  const ctx = makeCtx();
  await worker.scheduled({ cron: "0 22 * * *", scheduledTime: Date.now() }, env, ctx); await ctx.done();
  assert.deepEqual(env.DB.q("SELECT sub_id FROM ledger").map((r) => r.sub_id), [ID("b")], "rows without a sub are cleaned up");
  const terms = (await get(env, "/terms")).h;
  assert.ok(terms.includes("<li>투찰 장부(직접 적은 공고번호") && terms.includes("서류함·투찰 장부: 수신 중단 시 즉시 삭제합니다"));
  assert.ok((await get(env, "/robots.txt")).h.includes("\nDisallow: /ledger\n"));
});

// ---------------------------------------------------------------- 약속은 자료가 있을 때만
test("automatic results are promised only when award data exists (has.awards)", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id);
  const set = (awards) => { env.DB.q("INSERT INTO meta (k,v) VALUES ('has',?1) ON CONFLICT(k) DO UPDATE SET v=?1", JSON.stringify({ awards })); invalidateHas(); };
  try {
    set(false);
    let h = (await get(env, `/manage/${id}/ledger`)).h;
    assert.ok(h.includes("저절로 가져오는 기능은 아직 연결되지 않았습니다") && h.includes("직접 적어 주세요") && !h.includes("다음 메일에서 한 번 알려"));
    assert.ok(!(await get(env, `/manage/${id}/saved`)).h.includes("낙찰·유찰 결과가 등록되면"));
    addBid(env, "B1");
    const errPage = async () => (await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "B1" })).text();
    assert.ok((await errPage()).includes("아직 연결되지 않았습니다"));
    assert.ok(!(await get(env, "/alerts")).h.includes(RESULT_HINT), "no award data: a result cannot start a day mail");
    assert.ok(alertGets({ HAS: { awards: false } }).includes("투찰 장부") && !alertGets({ HAS: { awards: false } }).includes("개찰 결과 알림"));
    set(true);
    h = (await get(env, `/manage/${id}/ledger`)).h;
    assert.ok(h.includes("비어 있는 칸(결과·낙찰금액·참가 업체 수)만 저절로 채우고") && !h.includes("아직 연결되지 않았습니다"));
    assert.ok(!(await errPage()).includes("아직 연결되지 않았습니다"), "the re-rendered form says the same");
    assert.ok((await get(env, `/manage/${id}/saved`)).h.includes("낙찰·유찰 결과가 등록되면"));
    assert.ok(alertGets({ HAS: { awards: true } }).includes("개찰 결과 알림"));
    assert.ok((await get(env, "/alerts")).h.split(RESULT_HINT).length - 1 >= 2, "the form hint and the FAQ both say that a result alone starts a day mail");
    assert.ok((await get(env, `/manage/${id}`)).h.includes(RESULT_HINT), "so does the form on the manage page");
  } finally { invalidateHas(); }
});

// ---------------------------------------------------------------- 나라장터 개찰 결과 → 장부 채움 + 메일 한 번
const M0 = new Date("2026-12-14T22:00:00Z"), M1 = new Date("2026-12-15T22:00:00Z"), M2 = new Date("2026-12-16T22:00:00Z"), D1 = new Date("2026-12-15T03:00:00Z");
const OPEN = "2026-12-10 11:00:00", LIVE = "2099-01-01T00:00:00.000Z";
const put = (env, row) => { const k = Object.keys(row); env.HIST.q(`INSERT OR REPLACE INTO awards (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => row[x])); };
const won = (env, no, o = {}) => put(env, award({ bidNtceNo: no, bidNtceOrd: "000", bidClsfcNo: "0", rbidNo: "000", bidNtceNm: `공사 ${no}`, dminsttNm: "가나구청", prtcptCnum: "31", bidwinnrNm: "(주)낙찰건설", bidwinnrBizno: "1112233333", bidwinnrCeoNm: "홍길동", sucsfbidAmt: "49500000", sucsfbidRate: "89.837", rlOpengDt: OPEN, ...o }, "공사", M0));
const failed = (env, no, o = {}) => put(env, openResult({ bidNtceNo: no, bidNtceOrd: "000", bidClsfcNo: "0", rbidNo: "000", bidNtceNm: `공사 ${no}`, progrsDivCdNm: "유찰", prtcptCnum: "1", opengDt: OPEN, ...o }, "공사", M0));
const mails = (env, to) => env.DB.q("SELECT subject, html FROM outbox WHERE to_email=? ORDER BY id", to);
const live = (env, id, o = {}) => addSub(env, id, { email: `${id}@example.com`, paid_until: LIVE, last_sent: "2026-12-13T22:00:00.000Z", confirmed_at: "2026-12-01T00:00:00.000Z", ...o });
const past = (env, no, o = {}) => addBid(env, no, { first_seen: "2026-12-01 10:00:00", ntce_dt: "2026-12-01 10:00:00", clse_dt: "2026-12-10 10:00:00", openg_dt: OPEN, ...o });

test("award rows fill only the empty cells, and the next mail tells each result exactly once", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  live(env, "s"); live(env, "t"); live(env, "ended", { paid_until: "2026-12-02T00:00:00.000Z" });
  for (const no of ["W1", "W2", "F1", "WAIT", "S1", "S2", "S3"]) past(env, no);
  const base = { openg_dt: OPEN, base: 55000000, rate: 89.745, a_yn: "N", my_s: 99.8765, my_amt: 49298791 };
  addRow(env, "s", "W1", base);
  addRow(env, "s", "W2", { ...base, win_amt: 49000000, bidders: 5, result: "lose", result_src: "me", memo: "내 메모" });
  addRow(env, "s", "F1", base); addRow(env, "s", "WAIT", base); addRow(env, "ended", "W1", base);
  const save = (sub, no, status) => env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES (?,?,?,'2026-12-05T00:00:00.000Z')", sub, no, status);
  save("t", "S1", "done"); save("t", "S2", "join"); save("t", "S3", "review"); save("s", "W1", "done");
  // 낙찰 자료가 없을 때: 아무 일도 없다
  assert.equal(await sendDigests(env, "https://x", M0), 0);
  assert.equal(led(env, "s", "W1").win_amt, null);

  won(env, "W1"); won(env, "W2"); failed(env, "F1"); failed(env, "WAIT", { progrsDivCdNm: "개찰완료" }); won(env, "S1"); failed(env, "S2"); won(env, "S3"); won(env, "W1X", { sucsfbidAmt: "1" });
  const M0b = new Date(M0.getTime() + 60e3);
  assert.equal(await sendDigests(env, "https://x", M0b), 2);
  let r = led(env, "s", "W1");
  assert.deepEqual([r.win_amt, r.win_rate, r.bidders, r.result, r.result_src, r.plan_price, r.my_amt, r.notified], [49500000, 89.837, 31, "", "g2b", null, 49298791, M0b.toISOString()], "whether I won is not guessed without my 사업자번호");
  r = led(env, "s", "W2");
  assert.deepEqual([r.win_amt, r.win_rate, r.bidders, r.result, r.result_src, r.memo, r.updated_at], [49000000, null, 5, "lose", "me", "내 메모", "2026-12-01T00:00:00.000Z"], "own entries are never overwritten");
  r = led(env, "s", "F1");
  assert.deepEqual([r.result, r.win_amt, r.bidders, r.result_src], ["fail", null, 1, "g2b"]);
  assert.deepEqual([led(env, "s", "WAIT").notified, led(env, "s", "WAIT").result, led(env, "ended", "W1").win_amt], ["", "", null], "an opening without a final result, and an expired sub, are left alone");

  const [m, ...rest] = mails(env, "s@example.com");
  assert.equal(rest.length, 0);
  assert.match(m.subject, /^\[입찰알리미\] 개찰 결과 · 도로 정비 \S+ 외 2건$/);
  assert.equal(m.html.split("개찰 결과 3건").length - 1, 1, "one block");
  for (const t of ["낙찰금액 49,500,000원 · 낙찰률 89.837% · 참가 업체 31곳 · 낙찰 업체 (주)낙찰건설", "내 투찰금액 49,298,791원 · 낙찰금액과의 차이 -201,209원", "유찰 · 참가 업체 1곳", "/bid/W1-000", "/manage/s/ledger", "결과마다 한 번만 알리고"]) assert.ok(m.html.includes(t), t);
  assert.ok(!m.html.includes("홍길동") && !m.html.includes("1112233333"), "no personal name, no 사업자번호");
  assert.ok(!/실시간|예측|추천/.test(m.html));
  const t = mails(env, "t@example.com");
  assert.ok(t.length === 1 && t[0].html.includes("개찰 결과 2건") && t[0].html.includes("/bid/S1-000") && t[0].html.includes("/bid/S2-000") && !t[0].html.includes("/bid/S3-000"), "서류함: only 참가 예정 and 투찰 완료");

  // 다시 보내지 않는다. 알린 뒤에 서류함에서 장부로 옮겨 적어도, 상태를 바꿔도 마찬가지다
  addRow(env, "t", "S1", base); env.DB.q("UPDATE saved_bids SET status='join' WHERE sub_id='s'");
  assert.equal(await sendDigests(env, "https://x", M1), 0);
  assert.equal(await sendDigests(env, "https://x", M2), 0);
  r = led(env, "t", "S1");
  assert.deepEqual([r.win_amt, r.notified], [49500000, M0b.toISOString()], "a row added after the mail is filled without a second mail");
  // 결과가 나중에 나온 공고는 그때 한 번
  won(env, "WAIT");
  assert.equal(await sendDigests(env, "https://x", new Date(M2.getTime() + 864e5)), 1);
  assert.ok(mails(env, "s@example.com")[1].subject.startsWith("[입찰알리미] 개찰 결과 · 도로 정비 WAIT"));
});

test("a failed send is not marked: the result goes into the next mail; hidden companies are not named", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "0", RESEND_API_KEY: "k", MAIL_FROM: "a@example.com" } });
  live(env, "s"); past(env, "W1"); addRow(env, "s", "W1", { openg_dt: OPEN, my_amt: 49298791 }); won(env, "W1");
  env.DB.q("INSERT INTO company_optout (bizno, created_at) VALUES ('1112233333','t')");
  const orig = globalThis.fetch, origTimer = globalThis.setTimeout, sentBodies = [];
  let ok = false;
  globalThis.fetch = async (_u, init) => { if (ok) sentBodies.push(String(init?.body || "")); return new Response(ok ? "{}" : "bad", { status: ok ? 200 : 400 }); };
  globalThis.setTimeout = (fn, _ms, ...a) => origTimer(fn, 0, ...a);
  try {
    assert.equal(await sendDigests(env, "https://x", M0), 0);
    assert.deepEqual([led(env, "s", "W1").notified, led(env, "s", "W1").win_amt], ["", 49500000]);
    ok = true;
    assert.equal(await sendDigests(env, "https://x", M1), 1);
    assert.equal(await sendDigests(env, "https://x", M2), 0);
  } finally { globalThis.fetch = orig; globalThis.setTimeout = origTimer; }
  assert.equal(sentBodies.length, 1);
  assert.ok(sentBodies[0].includes(`낙찰 업체 ${HIDDEN_CORP}`) && !sentBodies[0].includes("낙찰건설"));
});

test("editing a row filled from 나라장터: the source label stays while its numbers stay, and turns to 직접 적음 when they are changed", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id); addBid(env, "B1");
  addRow(env, id, "B1", { base: 55000000, rate: 89.745, rng_lo: -3, rng_hi: 3, a_yn: "N", my_s: 99.8765, my_amt: 49298791, win_amt: 49500000, win_rate: 89.837, bidders: 31, result_src: "g2b", notified: "2026-12-14T22:00:00.000Z" });
  const f = { ...FORM, bid_no: "B1", my_s: "99.8765", my_amt: "49,298,791", win_amt: "49,500,000", bidders: "31", plan_price: "54,000,000", result: "lose" };
  await post(env, `/api/sub/${id}/ledger`, f);
  let r = led(env, id, "B1");
  assert.deepEqual([r.result, r.plan_price, r.result_src, r.win_rate, r.notified], ["lose", 54000000, "g2b", 89.837, "2026-12-14T22:00:00.000Z"]);
  assert.ok((await get(env, `/manage/${id}/ledger`)).h.includes("비어 있던 칸을 나라장터 개찰 결과로 채웠습니다"));
  await post(env, `/api/sub/${id}/ledger`, { ...f, win_amt: "49,600,000" });
  r = led(env, id, "B1");
  assert.deepEqual([r.win_amt, r.result_src, r.win_rate], [49600000, "me", null]);
});

test("result of my own company: 낙찰 only when the 사업자번호 on the account matches, 패찰 only when number and amount both differ", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  env.DB.q("INSERT INTO users (id, provider, provider_id, created_at) VALUES (7,'kakao','1','t'),(8,'kakao','2','t')");
  env.DB.q("INSERT INTO company_profiles (user_id, bizno, updated_at) VALUES (7,'1112233333','t'),(8,'9998877777','t')");
  live(env, "win", { user_id: 7 }); live(env, "lose", { user_id: 8 });
  for (const no of ["W1", "W2"]) { past(env, no); won(env, no); }
  addRow(env, "win", "W1", { openg_dt: OPEN, my_amt: 49500000 });
  addRow(env, "lose", "W1", { openg_dt: OPEN, my_amt: 49298791 });
  addRow(env, "lose", "W2", { openg_dt: OPEN, my_amt: 49500000 });
  await sendDigests(env, "https://x", M0);
  assert.deepEqual([led(env, "win", "W1").result, led(env, "lose", "W1").result, led(env, "lose", "W2").result], ["win", "lose", ""], "same amount under another number (공동수급) stays open");
});

test("pickAward: the latest 차수 and 재입찰 decide; different results per 분류 give no single amount", () => {
  const a = (id, o = {}) => ({ id, no: "N", ord: id.split("-")[1], status: "awarded", amt: 100, rate: 90, prtcpt_n: 3, winner_bizno: "1", winner_nm: "가", ...o });
  assert.equal(pickAward([]), null);
  assert.equal(pickAward([a("N-000-0-000", { status: "nobid", amt: null, winner_bizno: "" }), a("N-000-0-001", { amt: 200 })]).amt, 200);
  assert.equal(pickAward([a("N-001-0-000", { status: "canceled", amt: null }), a("N-000-0-009")]).status, "canceled");
  // 더 새 재입찰·차수·분류가 아직 끝나지 않았으면 앞의 유찰은 최종 결과가 아니다
  const nobid = { status: "nobid", amt: null, winner_bizno: "" }, opened = { status: "opened", amt: null, winner_bizno: "" };
  assert.equal(pickAward([a("N-000-0-000", nobid), a("N-001-0-000", opened)]), null, "a newer 차수 is open");
  assert.equal(pickAward([a("N-000-0-000", nobid), a("N-000-0-001", opened)]), null, "a 재입찰 is running");
  assert.equal(pickAward([a("N-000-1-000", nobid), a("N-000-2-000", opened)]), null, "another 분류 is still open");
  assert.equal(pickAward([a("N-000-0-000", nobid)], "001"), null, "a newer 차수 of the notice has no result row yet");
  assert.equal(pickAward([a("N-000-0-000", nobid)], "000").status, "nobid");
  assert.equal(pickAward([a("N-000-0-000", opened), a("N-000-0-001", nobid)]).status, "nobid", "an older round that never got a final row does not block");
  assert.deepEqual([pickAward([a("N-000-0-000", nobid)]).key, pickAward([a("N-000-0-000", nobid), a("N-000-0-002")]).key], ["open:0:0", "done:0:2"]);
  assert.deepEqual([["open:0:1", "open:0:0"], ["done:0:0", "open:0:0"], ["done:1:0", "open:0:3"], ["open:0:0", "open:0:0"], ["done:0:0", "open:1:0"], ["done:1:0", ""], ["done:1:0", null]].map(([k, old]) => laterAward(k, old)), [true, true, true, false, false, false, false]);
  const m = pickAward([a("N-000-1-000"), a("N-000-2-000", { amt: 300, winner_bizno: "2" })]);
  assert.deepEqual([m.multi, m.amt, m.nm, m.status], [2, null, "", "awarded"]);
  assert.equal(pickAward([a("N-000-1-000", { status: "nobid", amt: null, winner_bizno: "" }), a("N-000-2-000", { status: "nobid", amt: null, winner_bizno: "" })]).multi, 0);
});

test("유찰 → 재공고·재입찰 → 낙찰: the 유찰 is not told while a newer round is open, and the later award is told and filled once", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } }), M = (n) => new Date(M0.getTime() + n * 864e5), send = (n) => sendDigests(env, "https://x", M(n));
  live(env, "s"); live(env, "t");
  for (const no of ["R1", "R2", "R3", "R4"]) past(env, no);
  const base = { openg_dt: OPEN, base: 55000000, rate: 89.745, a_yn: "N", my_s: 99.8765, my_amt: 49298791 };
  for (const no of ["R1", "R2", "R4"]) addRow(env, "s", no, base);
  addRow(env, "s", "R3", { ...base, result: "fail", result_src: "me", bidders: 1 });
  env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES ('t','R1','done','2026-12-05T00:00:00.000Z')");
  failed(env, "R1"); failed(env, "R3");
  failed(env, "R2"); failed(env, "R2", { rbidNo: "001", progrsDivCdNm: "개찰완료" });           // 재입찰 진행 중
  failed(env, "R4"); past(env, "R4", { id: "R4-001", ord: "001", clse_dt: "2026-12-20 10:00:00", openg_dt: "2026-12-20 11:00:00", first_seen: "2026-12-12 10:00:00" }); // 재공고가 이미 올라옴
  assert.equal(await send(0), 2);
  assert.deepEqual(["R1", "R2", "R3", "R4"].map((no) => [led(env, "s", no).result, !!led(env, "s", no).notified, led(env, "s", no).res_open]), [["fail", true, "open:0:0"], ["", false, null], ["fail", true, "open:0:0"], ["", false, null]]);
  assert.ok(!mails(env, "s@example.com")[0].html.includes("도로 정비 R2") && !mails(env, "s@example.com")[0].html.includes("도로 정비 R4"), "a notice whose 재입찰 or 재공고 is open is not told as 유찰");
  assert.equal(await send(1), 0, "the 유찰 is told once");
  // 재입찰이 진행되는 동안에는 다시 알리지 않고, 낙찰되면 한 번 더 알린다
  failed(env, "R1", { bidNtceOrd: "001", progrsDivCdNm: "개찰완료", opengDt: "2026-12-16 11:00:00" });
  assert.equal(await send(2), 0);
  won(env, "R1", { bidNtceOrd: "001", rlOpengDt: "2026-12-16 11:00:00" }); won(env, "R2", { rbidNo: "001" }); won(env, "R3", { rbidNo: "001" });
  assert.equal(await send(3), 2);
  let r = led(env, "s", "R1");
  assert.deepEqual([r.result, r.win_amt, r.win_rate, r.bidders, r.result_src, r.my_amt, r.res_open], ["", 49500000, 89.837, 31, "g2b", 49298791, ""], "the 유찰 filled from 나라장터 gives way to the award");
  r = led(env, "s", "R3");
  assert.deepEqual([r.result, r.bidders, r.result_src], ["fail", 1, "me"], "an own entry stays");
  const [, again] = mails(env, "s@example.com"), [, other] = mails(env, "t@example.com");
  assert.ok(again.html.includes("개찰 결과 3건") && again.html.split("앞서 유찰이나 취소로 알려 드린 공고의 새 결과").length - 1 === 2, "R1 and R3 were told before, R2 was not");
  assert.ok(other.html.includes("낙찰금액 49,500,000원") && other.html.includes("앞서 유찰이나 취소로 알려 드린"), "the same for a notice that is only in the 서류함");
  assert.equal(env.DB.q("SELECT res_open FROM saved_bids WHERE sub_id='t'")[0].res_open, "");
  assert.equal(await send(4), 0, "and never again");
  // 예전(0013 전) 행: 표시가 NULL 이면 다시 알리지 않는다
  const old = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  live(old, "s"); past(old, "R1"); addRow(old, "s", "R1", { ...base, result: "fail", result_src: "g2b", notified: "2026-12-11T22:00:00.000Z" }); won(old, "R1", { rbidNo: "001" });
  assert.equal(await sendDigests(old, "https://x", M0), 0);
});

test("day slot: a result alone sends one noon mail whose heading says what it carries; fixed D1 calls stay within the note in alerts.js", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  live(env, "s", { freq: 3, last_sent: M0.toISOString() });
  past(env, "W1"); past(env, "W2");
  addRow(env, "s", "W1", { openg_dt: OPEN, my_amt: 49298791 });
  won(env, "W1");
  let calls = 0;
  const meter = (db) => { const p = db.prepare.bind(db), b = db.batch.bind(db); db.batch = (l) => { calls++; return b(l); }; db.prepare = (q) => { const wrap = (st) => { for (const k of ["first", "all", "run"]) { const f = st[k].bind(st); st[k] = (...x) => { calls++; return f(...x); }; } const bd = st.bind.bind(st); st.bind = (...x) => wrap(bd(...x)); return st; }; return wrap(p(q)); }; };
  meter(env.DB); meter(env.HIST);
  assert.equal(await sendDigests(env, "https://x", D1, { slot: "day" }), 1);
  // 이 실행의 D1 호출 = 고정 몫 + 이 구독의 몫 1 (발송 기록·구독 갱신·알림 표시를 batch 하나로). 고정 몫은 10회 안이고(운영 키 1회는 worker 가 쓴다), 합쳐서 50 안이다
  assert.ok(calls - 1 <= 9 && DAY_D1_BUDGET + 10 <= 50, `calls ${calls}`);
  const [m] = mails(env, "s@example.com");
  assert.equal(m.subject, "[입찰알리미 낮 소식] 개찰 결과 · 도로 정비 W1");
  assert.ok(m.html.includes("낮 소식 · 개찰 결과 1건") && m.html.includes(dayNote({ res: true })));
  const n = calls;
  assert.equal(await sendDigests(env, "https://x", M1), 0, "not repeated in the morning");
  assert.ok(calls > n);
  assert.deepEqual([dayNote(), dayNote({ first: true }), dayNote({ news: true }), dayNote({ first: true, news: true })], [DAY_NOTE, DAY_NOTE_FIRST, DAY_NOTE_BASIS, DAY_NOTE_FIRST_BASIS]);
  assert.ok(dayNote({ res: true, news: true }).includes("기초금액 소식, 투찰한 공고의 개찰 결과만 담습니다"));
});

test("queries stay bounded: one awards query for all subs by primary-key range, candidates by the partial index; more than one mail's worth carries over", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  const plan = env.HIST.q(`EXPLAIN QUERY PLAN ${AWARDS_SQL}`, "[]").map((r) => r.detail).join(" | ");
  assert.match(plan, /SEARCH a USING INDEX sqlite_autoindex_awards_1 \(id>\? AND id<\?\)/);
  assert.ok(!/SCAN a\b/.test(plan), plan);
  for (let i = 0; i < 40; i++) { live(env, `s${i}`); addRow(env, `s${i}`, "W1", { openg_dt: OPEN }); }
  for (let i = 0; i < RESULT_MAX + 5; i++) { addRow(env, "s0", `M${i}`, { openg_dt: "2026-12-09 11:00:00" }); won(env, `M${i}`); }
  won(env, "W1");
  let hist = 0; const p = env.HIST.prepare.bind(env.HIST); env.HIST.prepare = (q) => { hist++; return p(q); };
  assert.equal(await sendDigests(env, "https://x", M0), 40);
  assert.equal(hist, 1);
  const first = mails(env, "s0@example.com")[0].html;
  assert.ok(first.includes(`개찰 결과 ${RESULT_MAX}건`) && first.includes("외 6건은 다음 메일에서"));
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM ledger WHERE sub_id='s0' AND notified=''")[0].n, 6);
  assert.equal(await sendDigests(env, "https://x", M1), 1);
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM ledger WHERE notified=''")[0].n, 0);
  // 부분 색인을 쓴다. 실제 후보 질의도 두 색인(알리기 전 · 유찰로 알린 뒤)만 타고 장부 전체를 훑지 않는다
  const [cand] = resultStmts(env, M0), full = env.DB.q(`EXPLAIN QUERY PLAN ${cand.sql}`, ...cand.args).map((r) => r.detail).join(" | ");
  assert.ok(/idx_ledger_wait/.test(full) && /idx_ledger_open/.test(full) && !/SCAN ledger\b(?! USING INDEX idx_ledger_)/.test(full), full);
  const cp = env.DB.q("EXPLAIN QUERY PLAN SELECT sub_id FROM ledger l WHERE l.notified='' AND (l.openg_dt BETWEEN 'a' AND 'b' OR (l.openg_dt='' AND l.created_at >= 'c'))").map((r) => r.detail).join(" | ");
  assert.match(cp, /idx_ledger_wait/);
});

// ---------------------------------------------------------------- 누구의 장부인지, 틀린 금액을 막는 문구
test("every ledger page says whose ledger it is, and a browser bound to another alert is told and can switch", async () => {
  const env = makeEnv({ vars: LOCAL }), a = ID("a"), b = ID("b"), mine = { cookie: `__Host-m=${b}` };
  addSub(env, a, { email: "aaa@example.com" }); addSub(env, b, { email: "bbb@example.com" }); addBid(env, "B1");
  for (const p of ["ledger", "ledger/edit?bid=B1"]) {
    const other = (await get(env, `/manage/${a}/${p}`, mine)).h, own = (await get(env, `/manage/${b}/${p}`, mine)).h;
    assert.ok(other.includes('id="ledger-who">적는 곳: <b>aa***@example.com</b>') && own.includes('id="ledger-who">적는 곳: <b>bb***@example.com</b>'), p);
    assert.ok(other.includes('id="bound-other"') && other.includes("bb***@example.com") && other.includes(`action="/api/sub/${a}/bind"`) && other.includes('name="to" value="ledger"'), p);
    assert.ok(!own.includes('id="bound-other"') && !other.includes("aaa@example.com") && !other.includes("bbb@example.com") && !other.includes(b), "masked, and the other address is not shown");
  }
  // 바꾸면 쓰던 화면으로 돌아온다
  const go = async (f) => { const r = await post(env, `/api/sub/${a}/bind`, f, mine); assert.ok(r.headers.get("set-cookie").startsWith(`__Host-m=${a};`)); return r.headers.get("location"); };
  assert.equal(await go({ to: "ledger", bid_no: "B1" }), `/manage/${a}/ledger/edit?bid=B1&msg=bound`);
  assert.equal(await go({ to: "ledger", bid_no: '"><x' }), `/manage/${a}/ledger?msg=bound`);
  assert.equal(await go({}), `/manage/${a}/saved?msg=bound`);
  assert.ok((await get(env, `/manage/${a}/ledger?msg=bound`, { cookie: `__Host-m=${a}` })).h.includes("버튼은 이 장부로 옵니다"));
  // 공고 화면의 장부 버튼 옆에도 (마감된 공고에서도)
  addBid(env, "B2", { clse_dt: kst(days(-1)), openg_dt: kst(days(-0.9)) });
  for (const no of ["B1", "B2"]) { const { h } = await get(env, `/bid/${no}-000`, mine); assert.ok(h.includes('id="ledger-btn"') && h.includes('id="ledger-who"') && h.includes("bb***@example.com") && !h.includes(b), no); }
});

test("an automatic 하한 미달 goes away when the typo that caused it is corrected; one chosen by hand stays", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id); addBid(env, "B1");
  const save = async (o) => { assert.equal((await post(env, `/api/sub/${id}/ledger`, { ...FORM, bid_no: "B1", my_amt: "49,500,000", ...o })).status, 303); const r = led(env, id, "B1"); return [r.result, r.result_src]; };
  assert.deepEqual(await save({ plan_price: "56,100,000" }), ["under", "me"], "floor 50,346,945");
  assert.equal((await save({ plan_price: "55,100,000", result: "under" }))[0], "", "the form sends back 하한 미달; the floor is now 49,449,495");
  assert.ok(!(await get(env, `/manage/${id}/ledger`)).h.includes('class="lg-r under"'));
  assert.equal((await save({ plan_price: "55,100,000", result: "under" }))[0], "under", "chosen by hand");
  assert.equal((await save({ plan_price: "55,100,000", result: "under", memo: "x" }))[0], "under", "and it stays on the next save");
  assert.equal((await save({ plan_price: "56,100,000", result: "lose" }))[0], "lose", "a chosen result is never replaced");
});

test("a row whose computed 사정률 is out of the typed range can be saved again; a typed 사정률 is kept when nothing can be computed", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a");
  addSub(env, id); addBid(env, "B1", { kind: "용역", bssamt: 5000000000, lwlt_rate: 47.995, a_yn: null });
  const f = { ...FORM, base: "5,000,000,000", rate: "47.995", bid_no: "B1", my_amt: "3,900,000,000" };
  assert.equal((await post(env, `/api/sub/${id}/ledger`, f)).status, 303);
  assert.equal(led(env, id, "B1").my_s, 162.5169);
  const back = /id="lg-my_s"[^>]*value="([^"]*)"/.exec((await get(env, `/manage/${id}/ledger/edit?bid=B1`)).h)[1];
  assert.equal((await post(env, `/api/sub/${id}/ledger`, { ...f, my_s: back, memo: "한 줄" })).status, 303, "the value the form itself printed");
  assert.deepEqual([led(env, id, "B1").my_s, led(env, id, "B1").my_amt, led(env, id, "B1").memo], [162.5169, 3900000000, "한 줄"]);
  assert.equal((await post(env, `/api/sub/${id}/ledger`, { ...f, my_s: "162.5" })).status, 400, "a newly typed one is still checked");
  assert.equal(readEntry({ ...FORM, my_s: "162.5169" }).ok, false);
  // 하한율을 몰라 계산할 수 없는 공고: 둘 다 적으면 둘 다 남는다
  const v = { base: 55000000, rate: null, a_amt: null, my_s: 99.5, my_amt: 49000000 };
  assert.deepEqual(settle(v, "N"), { ok: true, my_amt: 49000000, my_s: 99.5 });
  assert.equal(settle({ ...v, rate: 89.745 }, "Y").my_s, 99.5, "unknown A값");
  assert.deepEqual(settle({ ...v, my_s: 99.7 }, "N", v), { ok: true, my_amt: 49000000, my_s: 99.7 }, "a corrected 사정률 is kept");
  assert.equal(settle({ ...v, my_amt: 48000000 }, "N", v).my_s, null, "the 사정률 of the old amount is not kept beside a new amount");
});

test("공사: the 98% 순공사원가 rule and an unknown A값 are said wherever a floor is shown, on screen and in the CSV", async () => {
  const env = makeEnv({ vars: LOCAL }), id = ID("a"), RULE = "순공사원가(재료비·노무비·경비와 그 부가가치세)의 98% 기준";
  addSub(env, id);
  const row = { base: 55000000, rate: 89.745, my_s: 100, my_amt: 49500000, plan_price: 55100000 };
  addRow(env, id, "KNOWN", { ...row, a_yn: "N" });
  let h = (await get(env, `/manage/${id}/ledger`)).h;
  assert.ok(h.includes("내 금액은 낙찰하한율 기준 하한 이상") && h.includes('id="ledger-net"') && h.includes(RULE) && !h.includes("A값을 확인하지 못해"));
  // A값 적용 여부를 모르는 공사: 하한 이상이라고 말하지 않는다. 미달은 A값이 있어도 미달이다
  env.DB.q("UPDATE ledger SET a_yn=NULL");
  h = (await get(env, `/manage/${id}/ledger`)).h;
  assert.ok(h.includes("실제 하한 <b>49,449,495원</b> (A값을 확인하지 못해 넣지 않고 계산)") && !h.includes("하한 이상</"), "no verdict");
  assert.ok(!h.includes("내 금액은 낙찰하한율 기준 하한 이상"));
  const csv = async () => (await (await call(env, `/manage/${id}/ledger.csv`)).text()).split("\r\n");
  assert.ok((await csv())[0].includes("실제 하한(낙찰하한율 기준),하한 미달,하한 계산 참고,"));
  assert.ok((await csv())[1].includes(',49449495,확인 필요,"A값을 확인하지 못해 넣지 않고 계산, 순공사원가 98% 기준은 계산하지 않음",'));
  env.DB.q("UPDATE ledger SET my_amt=49000000");
  assert.ok((await csv())[1].includes(",49449495,예,") && (await get(env, `/manage/${id}/ledger`)).h.includes("(하한 미달)"));
  // 공사가 아니거나 100억원 이상이면 98% 기준을 말하지 않는다
  env.DB.q("UPDATE ledger SET kind='용역'");
  h = (await get(env, `/manage/${id}/ledger`)).h;
  assert.ok(!h.includes(RULE) && h.includes("(하한 미달)") && (await csv())[1].includes(",49449495,예,,"));
  env.DB.q("UPDATE ledger SET kind='공사', a_yn='N', base=12000000000, plan_price=12000000000, my_amt=11000000000");
  assert.ok(!(await get(env, `/manage/${id}/ledger`)).h.includes(RULE));
});

test("without the ledger table (migration not applied yet) the morning mail still carries the 서류함", async () => {
  const env = makeEnv({ vars: { EMAIL_MOCK: "1" } });
  env.DB.sync.exec("DROP TABLE ledger");
  live(env, "s"); past(env, "S1", { clse_dt: "2026-12-17 06:00:00", openg_dt: "2026-12-17 07:00:00", bssamt: null, bss_at: null });
  env.DB.q("INSERT INTO saved_bids (sub_id,bid_no,status,created_at) VALUES ('s','S1','join','2026-12-05T00:00:00.000Z')");
  assert.equal(await sendDigests(env, "https://x", M0), 1);
  assert.ok(mails(env, "s@example.com")[0].html.includes("내 서류함 일정 1건"));
});
