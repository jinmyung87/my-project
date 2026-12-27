// 읽기 비용: 세어 둔 건수(counts.js)가 직접 센 값과 같은지, 화면이 표 전체를 훑지 않는지, 5분 보관(edge-cache.js)이 개인 화면을 절대 담지 않는지
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { REGIONS, KIND_LIST, AWARD_KEYS, AWARD_SLUG, awardWhere, regionWhere, latestOf, kstNowStr } from "../../src/util.js";
import { SEED_KEYWORDS } from "../../src/pages.js";
import { ACTIVE, BIDS_ONLY, SITEMAP_BIDS, refreshCounts, countKey, totalOf, aggOf, topCatsOf, catsOf, parse } from "../../src/counts.js";
import { cacheUrl, readEdge, writeEdge } from "../../src/edge-cache.js";
import { concentrationBox } from "../../src/features/concentration.js";

const BASE = "http://127.0.0.1:8790", E = encodeURIComponent;
const VARS = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", PAYAPP_MOCK: "1" };
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const days = (n) => new Date(Date.now() + n * 864e5);
async function call(env, path, headers = {}, method = "GET") {
  const ctx = makeCtx();
  const res = await worker.fetch(new Request(BASE + path, { method, redirect: "manual", headers: { "user-agent": "Mozilla/5.0 unit", ...headers } }), env, ctx);
  await ctx.done();
  return res;
}
// 고르게 섞인 공고 n 건 (정정 차수·취소·마감·연습용·지원사업 포함). 값은 번호로만 정해지므로 늘 같다
function seed(env, n = 600) {
  const pick = (a, i) => a[i % a.length];
  const regs = ["", "전국", "부산광역시", "전남광주통합특별시", "전남광주통합특별시 북구", "전라남도 목포시", "경기도 광주시,서울특별시", "강원특별자치도"];
  const meth = ["소액수의견적", "적격심사제", "수의시담", "협상에의한계약", "최저가낙찰제", ""], price = [0, 3e7, 2e8, 5e9];
  for (let i = 0; i < n; i++) for (const ord of i % 11 === 0 ? ["000", "001"] : ["000"]) env.DB.q(
    "INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,award_method,presmpt,category,ntce_dt,clse_dt,regions,first_seen,updated_at,src) VALUES (?,?,?,?,?,'기관',?,?,?,?,?,?,?,?,'t','t',?)",
    `N${i}-${ord}`, `N${i}`, ord, pick(KIND_LIST, i), `${i % 97 === 5 ? "(가상입찰) " : ""}${pick(SEED_KEYWORDS, i * 3)} 공고 ${i}`, `수요기관${i % 40}`, i % 23 === 7 ? "취소공고" : "등록공고",
    pick(meth, i * 5 + 1), pick(price, i + (i >> 3)), i % 9 ? `분류${i % 13}` : "", kst(days(-(i % 20) - 0.01)), i % 31 === 3 ? "" : kst(days((i % 17) - 5.5)), pick(regs, i * 7 + (i >> 4)), i % 53 === 9 ? "bizinfo" : "g2b");
}
const kwSql = (k) => `(name LIKE '%${k}%' OR category LIKE '%${k}%' OR dminstt LIKE '%${k}%')`;

test("stored counts equal a live COUNT for every fixed address", async () => {
  const env = makeEnv({ vars: VARS });
  seed(env);
  const now = new Date(), nowK = kstNowStr(now), soon = kst(new Date(now.getTime() + 2 * 864e5)), week = kst(new Date(now.getTime() - 7 * 864e5));
  const stats = await refreshCounts(env, now);
  const meta = (k) => parse(env.DB.q("SELECT v FROM meta WHERE k=?", k)[0]?.v), counts = meta("counts"), cats = meta("cats");
  const live = (cond) => env.DB.q(`SELECT COUNT(*) AS n, SUM(clse_dt<>'' AND clse_dt<=?) AS closing, SUM(ntce_dt>=?) AS week, SUM(regions<>'' AND regions NOT LIKE '%전국%') AS restricted,
    SUM(presmpt>0 AND presmpt<1e8) AS s, SUM(presmpt>=1e8 AND presmpt<1e9) AS m, SUM(presmpt>=1e9) AS l FROM bids WHERE ${ACTIVE} AND ${BIDS_ONLY} AND ${cond}`, soon, week, nowK)[0];
  const all = live("1");
  assert.ok(all.n > 200);
  assert.deepEqual(stats, { active: all.n, today: env.DB.q(`SELECT COUNT(*) AS n FROM bids WHERE ${ACTIVE} AND ${BIDS_ONLY} AND ntce_dt >= ?`, nowK, nowK.slice(0, 10))[0].n, closing: all.closing });
  const pages = [...KIND_LIST.map((v) => [{ kind: v }, `kind='${v}'`]), ...REGIONS.map((v) => [{ region: v }, regionWhere(v)]),
    ...AWARD_KEYS.map((v) => [{ method: v }, awardWhere([v])]), ...SEED_KEYWORDS.map((v) => [{ q: v }, kwSql(v)])];
  for (const [preset, cond] of pages) {
    const key = countKey(preset), { n, ...agg } = live(cond), label = JSON.stringify(preset);
    assert.equal(totalOf(counts, key), n, label);
    if (n) assert.deepEqual(aggOf(counts, key), agg, label);
    const top = env.DB.q(`SELECT category, COUNT(*) AS n FROM bids WHERE ${ACTIVE} AND ${BIDS_ONLY} AND ${cond} AND category<>'' GROUP BY category ORDER BY n DESC, category LIMIT 8`, nowK);
    assert.deepEqual(topCatsOf(cats, key), top, label);
    // 구분과 겹친 조건 (?kind=용역&region=경기)
    if (!preset.kind) for (const k of KIND_LIST) assert.equal(totalOf(counts, countKey({ ...preset, kind: k })), live(`${cond} AND kind='${k}'`).n, `${label} ${k}`);
  }
  assert.deepEqual(catsOf(cats), env.DB.q(`SELECT category, COUNT(*) AS n FROM bids WHERE ${ACTIVE} AND ${BIDS_ONLY} AND category<>'' GROUP BY category ORDER BY n DESC, category`, nowK));
  // 세어 두지 않은 조건은 '모름'이다 (0건이라고 하지 않는다)
  for (const c of [{ q: "없는말" }, { region: "부산", method: "quote" }, { category: "분류1" }, { src: "lh" }, { ev: "nobid" }, {}]) assert.equal(countKey(c), null, JSON.stringify(c));
  assert.equal(totalOf(null, countKey({ kind: "용역" })), null);
});

test("lists show the same notices and totals with and without stored counts, in every order and on every page", async () => {
  const env = makeEnv({ vars: VARS });
  seed(env);
  const paths = ["/?", "/?sort=clse", "/?sort=amt", "/?page=3", "/?sort=amt&page=4", "/?sort=clse&page=6", `/kind/${E("용역")}?`, `/region/${E("광주")}?`, `/region/${E("전남")}?sort=clse`, `/m/${E(AWARD_SLUG.quote)}?sort=amt`, `/k/${E(SEED_KEYWORDS[0])}?`,
    `/?kind=${E("물품")}&region=${E("부산")}`, `/?q=${E(SEED_KEYWORDS[2])}`, `/?region=${E("부산")}&method=quote`];
  const view = async (p) => { const h = await (await call(env, p)).text(); return { ids: [...h.matchAll(/href="\/bid\/(N\d+-\d+)"/g)].map((m) => m[1]), total: (h.match(/([\d,]+)건/) || [])[1] }; };
  const before = [];
  for (const p of paths) before.push(await view(p));
  await refreshCounts(env);
  for (let i = 0; i < paths.length; i++) assert.deepEqual(await view(paths[i]), before[i], decodeURIComponent(paths[i]));
  assert.ok(before.every((v) => v.ids.length), "every page lists something");
  assert.deepEqual(env.DB.q("SELECT msg FROM logs WHERE level='error'"), []);
});

test("latestOf: the shorter condition (partial index) still means 'no higher ord exists'", () => {
  const env = makeEnv({ hist: false, histb: false });
  const add = (no, ord) => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,ntce_dt,clse_dt,raw,first_seen,updated_at) VALUES (?,?,?,'용역','x','','','{}','t','t')", `${no}-${ord}`, no, ord);
  for (const [no, ords] of [["A", ["000"]], ["B", ["000", "001"]], ["C", ["001"]], ["D", ["000", "001", "002"]], ["E", ["00", "01"]], ["F", ["0", "1"]], ["G", ["", "000"]], ["H", ["01", "02"]]]) for (const o of ords) add(no, o);
  const full = "NOT EXISTS (SELECT 1 FROM bids n WHERE n.no = bids.no AND n.ord > bids.ord)";
  const ids = (w) => env.DB.q(`SELECT id FROM bids WHERE ${w} AND no <> 'G' ORDER BY id`).map((r) => r.id);
  assert.deepEqual(ids(latestOf("bids")), ids(full));
  assert.deepEqual(ids(latestOf("bids")), ["A-000", "B-001", "C-001", "D-002", "E-01", "F-1", "H-02"]);
});

const plan = (db, sql, ...a) => db.q("EXPLAIN QUERY PLAN " + sql, ...a).map((r) => r.detail).join(" | ");
// 실제로 실행된 문장을 모은다
function spy(DB) {
  const seen = [], real = DB.prepare.bind(DB);
  DB.prepare = (sql) => { seen.push(sql); return real(sql); };
  return seen;
}
test("query plans: partial index for 'latest ord', org index on closed detail pages, primary key for concentration", async () => {
  const env = makeEnv({ vars: VARS });
  seed(env, 80);
  assert.match(plan(env.DB, `SELECT COUNT(*) FROM bids WHERE ${ACTIVE}`, "2026-01-01"), /idx_bids_reord/);
  assert.match(plan(env.DB, `SELECT id FROM bids WHERE ${SITEMAP_BIDS} ORDER BY clse_dt LIMIT 10`, "2026-01-01"), /idx_bids_clse/);
  assert.doesNotMatch(plan(env.DB, `SELECT id FROM bids WHERE ${SITEMAP_BIDS} ORDER BY clse_dt LIMIT 10`, "2026-01-01"), /TEMP B-TREE/);
  const seen = spy(env.DB);
  const id = env.DB.q("SELECT id FROM bids WHERE clse_dt <> '' AND clse_dt < ? AND ntce_kind <> '취소공고' LIMIT 1", kstNowStr())[0].id;
  assert.equal((await call(env, `/bid/${id}`)).status, 200);
  const rel = seen.filter((s) => /FROM bids/.test(s) && /dminstt = \?/.test(s));
  assert.ok(rel.length, "the same-agency query ran");
  const qp = (s) => plan(env.DB, s, ...Array((s.match(/\?/g) || []).length).fill("x"));
  for (const s of rel) assert.match(qp(s), /idx_bids_dminstt/, s);
  // 0009 를 적용하기 전에도: 표 전체를 훑지 않고(마감일 인덱스), 화면은 그대로 열린다
  const with9 = await (await call(env, `/bid/${id}`)).text();
  env.DB.q("DROP INDEX idx_bids_dminstt"); env.DB.q("DROP INDEX idx_bids_reord");
  for (const s of rel) assert.match(qp(s), /idx_bids_clse/, s);
  assert.equal(await (await call(env, `/bid/${id}`)).text(), with9);

  env.HIST.q("INSERT INTO concentration (org_cd,bizno,kind,org,nm,wins,score,run) VALUES ('1234567','1111111111','용역','가온구청','한빛',9,80,'2026-12-01'),('7654321','2222222222','용역','다른구청','다온',9,90,'2026-12-01')");
  const h = spy(env.HIST);
  const box = await concentrationBox(env, "1234567");
  assert.ok(box.includes("한빛") && !box.includes("다온"));
  const org = await (await call(env, "/concentration/o/1234567")).text();
  assert.ok(org.includes("한빛") && !org.includes("다온"));
  const conc = h.filter((s) => /FROM concentration/.test(s) && /org_cd = \?1/.test(s));
  assert.equal(conc.length, 2, "both concentration queries ran");
  for (const s of conc) assert.doesNotMatch(plan(env.HIST, s, "a", 1), /idx_conc_rank|SCAN concentration(?! USING)/, s);
});

test("landing pages, /c and the sitemaps read stored counts instead of counting again", async () => {
  const env = makeEnv({ vars: VARS });
  seed(env);
  await refreshCounts(env);
  const seen = spy(env.DB);
  for (const p of [`/kind/${E("용역")}`, `/region/${E("부산")}`, `/region/${E("광주")}`, `/k/${E(SEED_KEYWORDS[0])}`, `/m/${E(AWARD_SLUG.quote)}`, "/c", "/sitemap.xml", "/sitemap-pages.xml", "/"]) {
    seen.length = 0;
    assert.equal((await call(env, p)).status, 200, p);
    const counting = seen.filter((s) => /FROM bids/.test(s) && /COUNT\(|SUM\(|GROUP BY/.test(s));
    assert.deepEqual(counting, [], decodeURIComponent(p));
  }
  // 처음 배포한 직후(세어 둔 값이 없을 때): 사이트맵이 한 번 세어 적어 두고, 다음부터는 읽기만 한다
  env.DB.q("DELETE FROM meta WHERE k IN ('counts','cats','counts_state')");
  const a = await (await call(env, "/sitemap-pages.xml")).text();
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM meta WHERE k IN ('counts','cats')")[0].n, 2);
  seen.length = 0;
  assert.equal(await (await call(env, "/sitemap-pages.xml")).text(), a);
  assert.ok(!seen.some((s) => /FROM bids/.test(s) && /GROUP BY/.test(s)));
});

test("crons write the counts: hourly with categories, morning without; categories only every 3 hours", async () => {
  const env = makeEnv({ vars: VARS });
  seed(env, 60);
  const cron = async (c) => { const ctx = makeCtx(); await worker.scheduled({ cron: c }, env, ctx); await ctx.done(); };
  await cron("7 * * * *");
  const m = () => Object.fromEntries(env.DB.q("SELECT k, v FROM meta").map((r) => [r.k, r.v]));
  assert.ok(m().stats && parse(m().counts).n && parse(m().cats).list && parse(m().counts_state).sm_n > 0);
  const t0 = new Date(), at = (h) => new Date(t0.getTime() + h * 3600e3);
  await refreshCounts(env, t0); const c0 = m().cats;
  await refreshCounts(env, at(1)); assert.equal(m().cats, c0, "1 hour later: categories are not counted again");
  assert.equal(parse(m().counts).at, at(1).toISOString());
  await refreshCounts(env, at(4), { cats: false }); assert.equal(m().cats, c0);
  await refreshCounts(env, at(4)); assert.notEqual(m().cats, c0);
});

test("a long search word is cut to D1's 50-byte LIKE limit instead of failing", async () => {
  const env = makeEnv({ vars: VARS });
  env.DB.q("INSERT INTO bids (id,no,ord,kind,name,ntce_kind,ntce_dt,clse_dt,raw,first_seen,updated_at) VALUES ('L-000','L','000','용역',?,'등록공고','2026-01-01 00:00:00','','{}','t','t')", "가나다라마바사아자차카타파하거너더러 공고");
  const real = env.DB.prepare.bind(env.DB), pats = [];
  env.DB.prepare = (sql) => { const st = real(sql), bind = st.bind.bind(st); st.bind = (...a) => { pats.push(...a.filter((x) => typeof x === "string" && x.startsWith("%"))); return bind(...a); }; return st; };
  const h = await (await call(env, `/?q=${E("가나다라마바사아자차카타파하거너더러")}`)).text();
  assert.ok(h.includes("/bid/L-000"));
  assert.ok(pats.length && pats.every((p) => Buffer.byteLength(p) <= 50), pats.join());
});

// ---------------------------------------------------------------- 5분 보관
class FakeCache {
  constructor() { this.m = new Map(); this.fail = false; }
  async match(r) { if (this.fail) throw new Error("down"); const e = this.m.get(r.url); return e ? new Response(e.body, { status: 200, headers: e.headers }) : undefined; }
  async put(r, res) {
    if (this.fail) throw new Error("down");
    this.m.set(r.url, { body: await res.text(), headers: [...res.headers] });
  }
}
async function withCache(fn) {
  const had = globalThis.caches, c = new FakeCache();
  Object.defineProperty(globalThis, "caches", { value: { default: c }, configurable: true, writable: true });
  try { return await fn(c); } finally { Object.defineProperty(globalThis, "caches", { value: had, configurable: true, writable: true }); }
}
const CV = { ...VARS, EDGE_CACHE: "1" };

test("edge cache: which requests may use it, and how the address is normalised", () => {
  const env = { SITE_URL: "https://x.example" }, O = "https://x.example";
  const u = (path, init = {}, e = env) => { const r = new Request(O + path, init), v = cacheUrl(r, new URL(r.url), e); return v && decodeURIComponent(v.pathname + v.search); };
  assert.equal(u("/"), "/");
  assert.equal(u("/?utm_source=mail&fbclid=1&page=1&sort=new"), "/");
  assert.equal(u(`/?page=2&q=${E(" 청소 ")}&kind=${E("용역")}&x=<b>`), "/?q=청소&kind=용역&page=2");
  assert.equal(u(`/?kind=${E("용역")}&q=${E("청소")}&page=2`), "/?q=청소&kind=용역&page=2");
  assert.equal(u("/?kind=evil&region=nowhere&method=zz&src=zz&ev=zz&page=-3&sort=zz"), "/");
  assert.equal(u("/?page=99999"), "/?page=100");
  assert.equal(u(`/kind/${E("용역")}?q=x&sort=clse&utm_medium=a`), "/kind/용역?sort=clse");
  assert.equal(u("/bid/R1-000?utm_source=mail"), "/bid/R1-000");
  assert.equal(u("/sitemap-bids-2.xml?x=1"), "/sitemap-bids-2.xml");
  for (const p of ["/bid/R1-000.ics", "/manage/abc", "/manage/abc/saved", "/save/abc/R1", "/me", "/me/profile", "/admin", "/admin/keys", "/login", "/confirm/x", "/unsubscribe/x", "/api/subscribe", "/saved", "/robots.txt", "/app.js", "/terms", "/bid/a/b"]) assert.equal(u(p), null, p);
  assert.equal(u("/", { headers: { cookie: "sid=1" } }), null, "any cookie");
  assert.equal(u("/", { headers: { authorization: "Bearer x" } }), null);
  assert.equal(u("/", { method: "HEAD" }), null);
  assert.equal(u("/", { method: "POST", body: "x" }), null);
  assert.equal(u("/", {}, { ...env, EDGE_CACHE: "0" }), null, "off switch");
  assert.equal(u("/", {}, { SITE_URL: BASE }), null, "off on my PC");
});

test("edge cache: only a public 200 page without Set-Cookie is stored", async () => withCache(async (c) => {
  const url = new URL(BASE + "/"), H = { "content-type": "text/html; charset=utf-8" };
  const w = (headers, status = 200, env = {}) => writeEdge(url, new Response("x", { status, headers }), env);
  assert.equal(await w({ ...H, "set-cookie": "a=1" }), false);
  assert.equal(await w({ ...H, "cache-control": "no-store, private" }), false);
  assert.equal(await w({ ...H, "cache-control": "private" }), false);
  assert.equal(await w(H, 404), false);
  assert.equal(await w(H, 200, { USER: { id: 1 } }), false);
  assert.equal(await w({ "content-type": "application/json" }), false);
  assert.equal(c.m.size, 0);
  assert.equal(await w({ ...H, "cache-control": "public, max-age=0", vary: "Cookie" }), true);
  const [[, kept]] = [...c.m];
  assert.equal(new Headers(kept.headers).get("cache-control"), "public, max-age=300", "stored for 5 minutes");
  const got = await readEdge(url);
  assert.deepEqual([got.res.headers.get("cache-control"), got.res.headers.get("vary"), got.res.headers.get("x-keep-cc"), got.res.headers.get("x-keep-hits")], ["public, max-age=0", "Cookie", null, null]);
  c.fail = true;
  assert.equal(await readEdge(url), null, "a broken cache is the same as a miss");
  assert.equal(await w(H), false);
}));

test("edge cache in the worker: same page for guests, never for cookie holders; visits and searches are still counted", async () => withCache(async (c) => {
  const env = makeEnv({ vars: CV });
  seed(env, 120);
  await refreshCounts(env);
  const first = await call(env, `/?q=${E("공고")}&utm_source=naver`);
  const h1 = await first.text();
  assert.equal(c.m.size, 1);
  const seen = spy(env.DB);
  const second = await call(env, `/?utm_source=kakao&q=${E("공고")}`, { "cf-connecting-ip": "9.9.9.9" });
  assert.equal(await second.text(), h1);
  assert.ok(!seen.some((s) => /FROM bids/.test(s)), "a hit does not read the notices table");
  const pub = (r) => Object.fromEntries([...r.headers]);
  assert.deepEqual(pub(second), pub(first), "the visitor sees the same headers");
  assert.ok(!h1.includes("naver"), "nothing from the address of the first visitor is kept");
  assert.equal(env.DB.q("SELECT n FROM searches WHERE q='공고'")[0].n, 2, "both searches are counted");
  assert.deepEqual(env.DB.q("SELECT src FROM events WHERE name='site_visited' ORDER BY src").map((r) => r.src), ["kakao", "naver"], "both visits are counted with their own source");
  // 봇은 검색어 집계에 들어가지 않는다 (보관된 화면이어도)
  await call(env, `/?q=${E("공고")}`, { "user-agent": "Googlebot/2.1" });
  assert.equal(env.DB.q("SELECT n FROM searches WHERE q='공고'")[0].n, 2);

  // 관리 쿠키가 있는 사람의 공고 화면(서류함 버튼)은 보관하지 않고, 손님 화면을 받지도 않는다
  const id = "b".repeat(32), bid = env.DB.q("SELECT id FROM bids WHERE clse_dt > ? AND ntce_kind <> '취소공고' AND name NOT LIKE '%가상%' LIMIT 1", kstNowStr())[0].id;
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES (?,'s@example.com','청소',1,'2099-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')", id);
  const size = c.m.size;
  const mine = await (await call(env, `/bid/${bid}`, { cookie: `__Host-m=${id}` })).text();
  assert.equal(c.m.size, size, "a request with a cookie stores nothing");
  const guest = await (await call(env, `/bid/${bid}`)).text();
  assert.equal(c.m.size, size + 1);
  assert.ok(!guest.includes(id) && ![...c.m.values()].some((e) => e.body.includes(id)), "no manage id in any stored page");
  env.DB.q("UPDATE bids SET name='바뀐 이름' WHERE id=?", bid);
  assert.ok((await (await call(env, `/bid/${bid}`, { cookie: "x=1" })).text()).includes("바뀐 이름"), "cookie holders always get a fresh page");
  assert.equal(await (await call(env, `/bid/${bid}`)).text(), guest);
  assert.ok(mine.includes("서류함에 담기") && !guest.includes("서류함에 담기"), "the save button is only on the cookie holder's page");
  // 없는 주소·관리 주소·로그인 화면은 담기지 않는다
  const n = c.m.size;
  for (const p of ["/bid/none-000", `/manage/${id}`, "/login", "/admin", `/c/${E("없는분류")}`, "/api/none"]) await call(env, p);
  assert.equal(c.m.size, n);
  assert.deepEqual(env.DB.q("SELECT msg FROM logs WHERE level='error'"), []);
}));
