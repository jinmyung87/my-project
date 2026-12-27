// [아침 나눠 보내기] 07:00~07:55 의 실행들이 수집·메일·보고·정리를 나눠 맡는지: 실행당 D1 50번·외부 호출 50번 안, 모두 한 번씩, 이어받기, 끊김, 다음 날로 넘김
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { morning, restOf, MORNING_CRON, MORNING_AGAIN, MORNING_D1, MORNING_EXT } from "../../src/morning.js";
import { sendDigests, REMIND_SUBJECT } from "../../src/alerts.js";
import { award } from "../../src/collect/normalize.js";
import { makeEnv, makeCtx, read } from "./db.mjs";

const O = "http://127.0.0.1:8790";
const LOCAL = { SITE_URL: O, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1", BIZ_INFO: "상호|대표|123-45-67890||op@example.com|010|주소" };
const D1_LIMIT = 50; // Cloudflare 무료 요금제: 실행 1회의 D1 질의 수 (batch 하나 = 1번)
const crons = JSON.parse(read("wrangler.toml").match(/^crons = (\[.*\])\s*$/m)[1]), AM = crons.find((c) => / 22 \* \* \*$/.test(c));
const iso = (d, t = Date.now()) => new Date(t + d * 864e5).toISOString();
const kst = (d, t = Date.now()) => new Date(t + d * 864e5 + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const insert = (env, table, o) => { const k = Object.keys(o); env.DB.q(`INSERT INTO ${table} (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...k.map((x) => o[x])); };
const nid = (i) => String(i).padStart(32, "0");
const addSub = (env, i, o = {}) => insert(env, "subs", { id: nid(i), email: `s${i}@example.com`, keywords: "청소", confirmed: 1, paid_until: "2099-01-01T00:00:00.000Z", created_at: iso(-10), confirmed_at: iso(-10), ...o });
const digests = (env) => env.DB.q("SELECT to_email, COUNT(*) AS n FROM outbox WHERE to_email LIKE 's%' AND subject LIKE '[입찰알리미]%' AND subject NOT LIKE '%멈춥니다%' GROUP BY to_email");
const count = (env, sql, ...a) => env.DB.q(sql, ...a)[0].n;
const state = (env) => JSON.parse(env.DB.q("SELECT v FROM meta WHERE k='morning'")[0].v);

/** DB·HIST·HISTB 의 질의를 함께 세고, 한 실행에서 max 번을 넘으면 D1 처럼 실패한다. 실행을 시작할 때 begin() */
function limit(env, max = D1_LIMIT) {
  const s = { n: 0, over: 0, max, begin() { s.n = 0; } };
  const hit = () => { if (++s.n > s.max) { s.over++; throw new Error("D1_ERROR: too many queries in one invocation"); } };
  for (const k of ["DB", "HIST", "HISTB"]) {
    const d = env[k];
    if (!d) continue;
    const wrap = (st) => ({ _raw: st, bind: (...a) => wrap(st.bind(...a)), ...Object.fromEntries(["first", "all", "run", "raw"].map((f) => [f, async (...a) => { hit(); return st[f](...a); }])) });
    env[k] = { q: d.q.bind(d), sync: d.sync, prepare: (q) => wrap(d.prepare(q)), batch: async (l) => { hit(); return d.batch(l.map((x) => x._raw ?? x)); } };
  }
  return s;
}
/** 크론 한 번. minute = 22시 몇 분의 실행인지 */
async function run(env, minute = 0, cron = AM) {
  const ctx = makeCtx(), t = new Date(); t.setUTCHours(22, minute, 0, 0);
  await worker.scheduled({ cron, scheduledTime: t.getTime() }, env, ctx); await ctx.done();
}

test("the trigger in wrangler.toml is the one the worker handles, runs several times between 07:00 and 08:00, and fits the free plan's five", () => {
  assert.equal(AM, MORNING_CRON);
  assert.ok(!crons.includes(MORNING_AGAIN) && crons.length <= 5 && new Set(crons).size === crons.length);
  assert.ok(MORNING_D1 < D1_LIMIT && MORNING_EXT < 50);
});

test("48 subscribers with a 50-query limit per run: everyone gets exactly one mail, and the report, the cleanup and the licence list still run", async () => {
  const env = makeEnv({ vars: LOCAL });
  // 가장 무거운 아침: 계정에 연결된 구독(구역 자료·회사 정보·참가자격), 서류함·장부의 개찰 결과, 만료 안내·확인 전 재안내
  for (let i = 0; i < 48; i++) {
    const linked = i % 8 === 0;
    if (linked) { insert(env, "users", { id: i + 1, provider: "kakao", provider_id: String(i), created_at: "t" }); insert(env, "company_profiles", { user_id: i + 1, bizno: "9998877777", updated_at: "t" }); }
    addSub(env, i, { ...(linked ? { user_id: i + 1 } : {}), ...(i % 12 === 5 ? { paid_until: iso(2.5) } : {}), ...(i % 10 === 3 ? { lic: "건물위생관리업" } : {}) });
  }
  for (let i = 100; i < 106; i++) addSub(env, i, { email: `p${i}@example.com`, confirmed: 0, confirmed_at: null, created_at: iso(-1), paid_until: null });
  insert(env, "bids", { id: "W1-000", no: "W1", ord: "000", kind: "공사", name: "도로 정비", org: "조달청", ntce_kind: "등록공고", ntce_dt: kst(-20), clse_dt: kst(-3), openg_dt: kst(-2.9), first_seen: kst(-20), updated_at: "t", src: "g2b" });
  for (const i of [1, 2]) insert(env, "ledger", { sub_id: nid(i), bid_no: "W1", name: "도로 정비", kind: "공사", openg_dt: kst(-2.9), my_amt: 1000, created_at: "t", updated_at: "t" });
  const aw = award({ bidNtceNo: "W1", bidNtceOrd: "000", bidClsfcNo: "0", rbidNo: "000", bidNtceNm: "도로 정비", prtcptCnum: "3", bidwinnrNm: "가", bidwinnrBizno: "1112233333", sucsfbidAmt: "2000", sucsfbidRate: "90", rlOpengDt: kst(-2.9) }, "공사", new Date());
  env.HIST.q(`INSERT INTO awards (${Object.keys(aw).join(",")}) VALUES (${Object.keys(aw).map(() => "?").join(",")})`, ...Object.values(aw));
  insert(env, "logs", { at: iso(-40), level: "info", area: "x", msg: "옛 기록" });

  const lim = limit(env), used = [], sent = [];
  let runs = 0;
  for (let min = 0; min < 60; min += 5) {
    lim.begin();
    const before = count(env, "SELECT COUNT(*) AS n FROM outbox");
    await run(env, min); runs++;
    used.push(lim.n); sent.push(count(env, "SELECT COUNT(*) AS n FROM outbox") - before);
  }
  assert.equal(lim.over, 0, `no run goes over the limit: ${used}`);
  assert.ok(Math.max(...used) <= MORNING_D1 && Math.max(...sent) * 2 <= 50, `${used} / ${sent}`);
  const d = digests(env);
  assert.deepEqual([d.length, d.every((x) => x.n === 1)], [48, true], "everyone once");
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '%멈춥니다%'"), 4, "expiry notices");
  assert.equal(count(env, "SELECT COUNT(DISTINCT to_email) AS n FROM outbox WHERE subject LIKE '%멈춥니다%'"), 4);
  assert.deepEqual([count(env, "SELECT COUNT(*) AS n FROM outbox WHERE subject=?", REMIND_SUBJECT), count(env, "SELECT COUNT(DISTINCT to_email) AS n FROM outbox WHERE subject=?", REMIND_SUBJECT)], [6, 6]);
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM ledger WHERE notified <> ''"), 2);
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM daily"), 1, "the daily row");
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM outbox WHERE to_email='op@example.com'"), 1, "one report to the operator");
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM logs WHERE msg='옛 기록'"), 0, "cleanup ran");
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM meta WHERE k='top_licenses'"), 1);
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM logs WHERE level='error'"), 0);
  assert.equal(used.at(-1), 1, "a run with nothing left to do reads one row");
  assert.ok(!count(env, "SELECT COUNT(*) AS n FROM daily WHERE json LIKE '%아침 메일을 아직%'"));
});

test("mails left at 07:40: the report and the cleanup go first, and the report says that mails are waiting", async () => {
  const env = makeEnv({ vars: LOCAL });
  for (let i = 0; i < 60; i++) addSub(env, i);
  const lim = limit(env);
  await run(env, 0);
  const first = digests(env).length;
  assert.ok(first > 5 && first < 60 && count(env, "SELECT COUNT(*) AS n FROM daily") === 0, `${first} mails, no report yet`);
  lim.begin(); await run(env, 40);
  assert.equal(lim.over, 0);
  const d = JSON.parse(env.DB.q("SELECT json FROM daily")[0].json);
  assert.ok(d.alerts.some((x) => x.includes(`아침 메일을 아직 다 보내지 못함 (지금까지 ${first}통)`)), JSON.stringify(d.alerts));
  assert.deepEqual([state(env).report, state(env).clean, state(env).top], ["ok", "ok", "ok"]);
  assert.ok(digests(env).length > first, "the rest of that run goes to mails");
});

test("what a morning could not send starts the next one, before the others; nobody is always last", async () => {
  const env = makeEnv({ vars: LOCAL }), lim = limit(env), T = Date.parse("2026-12-14T22:00:00Z");
  for (let i = 0; i < 40; i++) addSub(env, i, { confirmed_at: "2026-12-01T00:00:00.000Z" });
  const bid = (no, t) => insert(env, "bids", { id: `${no}-000`, no, ord: "000", kind: "용역", name: `${no} 청사 청소`, org: "기관", ntce_kind: "등록공고", presmpt: 1, ntce_dt: kst(-1, t), clse_dt: "2099-01-01 10:00:00", first_seen: kst(-0.1, t), updated_at: "t", src: "g2b" });
  // 하루에 실행 한 번만 있었던 아침 셋
  const one = async (day) => { lim.begin(); await morning({ ...env }, { origin: O, now: new Date(T + day * 864e5), minute: 0, sync: async () => {}, clean: async () => {}, top: async () => {} }); return env.DB.q("SELECT to_email AS e FROM outbox WHERE to_email LIKE 's%' ORDER BY id").map((x) => Number(x.e.slice(1, x.e.indexOf("@")))); };
  bid("A1", T);
  const a = await one(0), n = a.length;
  assert.deepEqual(a, Array.from({ length: n }, (_, i) => i)); assert.ok(n >= 10 && n < 40, String(n));
  bid("A2", T + 864e5);
  const b = (await one(1)).slice(n);
  assert.equal(b[0], n, "starts after the last subscriber of the day before");
  assert.deepEqual(new Set([...a, ...b]).size, Math.min(40, n + b.length));
  const html = env.DB.q("SELECT html FROM outbox WHERE to_email=?", `s${n}@example.com`)[0].html;
  assert.ok(html.includes("A1 청사 청소") && html.includes("A2 청사 청소"), "the late mail carries the notices of both days");
  assert.ok(state(env).carry === 1);
  assert.equal(lim.over, 0);
  // 순서 규칙: 어제 멈춘 자리 다음부터 한 바퀴
  const ids = (l) => l.map((x) => x.id).join(""), S = [..."cabd"].map((id) => ({ id }));
  assert.deepEqual([ids(restOf(S)), ids(restOf(S, { at: "b" })), ids(restOf(S, { from: "b" })), ids(restOf(S, { from: "b", at: "d" })), ids(restOf(S, { from: "b", at: "a" })), ids(restOf(S, { from: "b", at: "b" }))], ["abcd", "cd", "cdab", "ab", "b", ""]);
});

test("a run that dies half-way: the next one waits until it is surely gone, then goes on without a second mail to anyone", async () => {
  const env = makeEnv({ vars: LOCAL }), lim = limit(env, 26), now = Date.now;
  for (let i = 0; i < 30; i++) addSub(env, i);
  await run(env, 0);
  const n = digests(env).length;
  assert.ok(lim.over > 0 && n > 0 && n < 30, `the database stopped answering after ${n} mails`);
  lim.max = D1_LIMIT; lim.over = 0;
  lim.begin(); await run(env, 0);
  assert.equal(digests(env).length, n, "still locked: two runs never send at the same time");
  try {
    Date.now = () => now() + 5 * 60e3;
    for (const m of [5, 10, 15]) { lim.begin(); await run(env, m); }
  } finally { Date.now = now; }
  const d = digests(env);
  assert.deepEqual([d.length, d.every((x) => x.n === 1), lim.over], [30, true, 0]);
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM daily"), 1);
});

test("two runs at once: only one takes the morning", async () => {
  const env = makeEnv({ vars: LOCAL });
  for (let i = 0; i < 4; i++) addSub(env, i);
  await Promise.all([run(env, 0), run(env, 0)]);
  await run(env, 5);
  const d = digests(env);
  assert.deepEqual([d.length, d.every((x) => x.n === 1)], [4, true]);
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM outbox WHERE to_email='op@example.com'"), 1);
});

test("a mail service that keeps failing: external calls stay under 50 per run (two tries a mail), nobody is marked as mailed, and tomorrow tries again", async () => {
  const env = makeEnv({ vars: { ...LOCAL, EMAIL_MOCK: "0", RESEND_API_KEY: "k", MAIL_FROM: "a@example.com" } });
  for (let i = 0; i < 40; i++) addSub(env, i);
  const orig = globalThis.fetch, timer = globalThis.setTimeout, lim = limit(env), calls = [];
  let n = 0;
  globalThis.fetch = async () => { n++; return new Response("busy", { status: 500 }); };
  globalThis.setTimeout = (fn, _ms, ...a) => timer(fn, 0, ...a);
  try { for (let m = 0; m < 60; m += 5) { n = 0; lim.begin(); await run(env, m); calls.push(n); } } finally { globalThis.fetch = orig; globalThis.setTimeout = timer; }
  assert.ok(calls[0] + 20 <= 50 && Math.max(...calls) <= 50 && Math.max(...calls) > 20, `${calls}`);
  assert.equal(lim.over, 0);
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM subs WHERE last_sent IS NOT NULL"), 0);
  assert.equal(count(env, "SELECT COUNT(DISTINCT to_email) AS n FROM outbox WHERE status LIKE 'error%' AND to_email LIKE 's%'"), 40, "each tried once this morning");
  assert.equal(await sendDigests({ ...env, EMAIL_MOCK: "1" }, O, new Date()), 40, "nothing was lost");
});

test("no SITE_URL: no mail with broken links, one error a day, and the report and the cleanup still run", async () => {
  const env = makeEnv({ vars: { G2B_MOCK: "0", EMAIL_MOCK: "0" } });
  addSub(env, 1);
  const go = () => morning({ ...env }, { origin: "", minute: 0, sync: async () => {}, clean: async () => {}, top: async () => {} });
  assert.deepEqual([await go(), await go()], ["done", "idle"]);
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM logs WHERE level='error' AND area='config'"), 1);
  assert.deepEqual([count(env, "SELECT COUNT(*) AS n FROM outbox"), count(env, "SELECT COUNT(*) AS n FROM daily")], [0, 1]);
});

test("a chore that fails is tried again in the next run, three times at most", async () => {
  const env = makeEnv({ vars: LOCAL });
  let tries = 0;
  const go = () => morning({ ...env }, { origin: O, minute: 0, sync: async () => {}, clean: async () => { tries++; throw new Error("x"); }, top: async () => {} }), out = [];
  for (let i = 0; i < 5; i++) out.push(await go());
  assert.deepEqual([tries, out], [3, ["more", "more", "done", "idle", "idle"]]);
  assert.equal(count(env, "SELECT COUNT(*) AS n FROM outbox WHERE to_email='op@example.com'"), 1, "the report is not sent again");
});
