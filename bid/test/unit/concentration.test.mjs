// [WS5] 기관-업체 수주 집중도: 점수 계산(순수), 행 저장 범위, 화면(목록·기관·공고 상세 상자), 정리
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { buildPairs, scorePair, isPublicBody, longestStreak, levelOf, reasons } from "../../src/collect/concentration.js";
import { cleanRow } from "../../src/collect/tables.js";
import { inScope } from "../../src/jobs.js";
import { runRetention } from "../../src/collect/retention.js";
import { makeEnv, makeCtx, read } from "./db.mjs";
import { client, login } from "./flow.mjs";

const BASE = "http://127.0.0.1:8790";
const VARS = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", SESSION_SECRET: "unit-secret-123",
  APP_ENC_KEY: "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=", ADMIN_KAKAO_IDS: "900001" };
const XSS = `"><script>alert(1)</script>`;

const aw = (o) => ({ status: "awarded", kind: "용역", org_cd: "1111111", org: "가나시청", winner_bizno: "1234567890", winner_nm: "(주)한빛", prtcpt_n: 1, rate: 99.4, amt: 300000000, openg_dt: "2025-03-01 10:00:00", ...o });

test("score parts: sole/share/streak/rate/repeat/amount add up to at most 100", () => {
  const max = scorePair({ wins: 20, sole: 20, known: 20, share: 1, streak: 4, hi: 20, rated: 20, amt: 1e10 });
  assert.equal(max.score, 100);
  const none = scorePair({ wins: 3, sole: 0, known: 0, share: 0, streak: 1, hi: 0, rated: 0, amt: 0 });
  assert.ok(none.score <= 2, String(none.score));
  assert.equal(longestStreak(["2023", "2025", "2024"]), 3);
  assert.equal(longestStreak(["2021", "2023"]), 1);
  assert.deepEqual(levelOf(70).slice(1), ["매우 높음", "lv4"]);
  assert.deepEqual(levelOf(49).slice(1), ["보통", "lv2"]);
});

test("public bodies and same-name winners are excluded; companies with a corp mark are kept", () => {
  assert.equal(isPublicBody("한국지능정보사회진흥원"), true);
  assert.equal(isPublicBody("(사)한국대학스포츠협의회"), true);
  assert.equal(isPublicBody("서울특별시 영등포구"), true);
  assert.equal(isPublicBody("(주)한빛"), false);
  assert.equal(isPublicBody("주식회사 웨이버스"), false);
  assert.equal(isPublicBody(""), true);
});

test("buildPairs: groups by agency+company+kind, needs 3 wins, uses the agency total for share, ignores old and non-awarded rows", () => {
  const rows = [
    aw({ openg_dt: "2023-02-01" }), aw({ openg_dt: "2024-02-01" }), aw({ openg_dt: "2025-02-01", prtcpt_n: 4, rate: 87 }),
    aw({ winner_bizno: "2222222222", winner_nm: "(주)다른", openg_dt: "2025-05-01", prtcpt_n: 5 }),               // 같은 기관 다른 업체 (점유율 분모)
    aw({ openg_dt: "2020-01-01" }),                                                                          // 기간 밖
    aw({ status: "nobid" }),                                                                                 // 유찰
    aw({ winner_bizno: "3333333333", winner_nm: "한국정보진흥원" }), aw({ winner_bizno: "3333333333", winner_nm: "한국정보진흥원" }), aw({ winner_bizno: "3333333333", winner_nm: "한국정보진흥원" }),
    aw({ org_cd: "", winner_bizno: "4444444444" }),
  ];
  const out = buildPairs(rows, { since: "2022-01-01", run: "2026-12-14" });
  assert.equal(out.length, 1, JSON.stringify(out));
  const r = out[0];
  assert.equal(r.wins, 3); assert.equal(r.sole, 2); assert.equal(r.known, 3); assert.equal(r.hi, 2); assert.equal(r.rated, 3);
  assert.equal(r.org_awards, 7, "share denominator counts every awarded row of the agency in the window (incl. the public body)");
  assert.equal(r.streak, 3); assert.equal(r.years, "2023,2024,2025"); assert.equal(r.run, "2026-12-14");
  assert.ok(r.score > 30 && r.score <= 100, String(r.score));
  assert.deepEqual(reasons(r), ["단독 응찰 67% (2/3건)", "기관 낙찰 중 43% (3/7건)", "3년 연속 수주", "낙찰률 99% 이상 2건"]);
  // 같은 기관이라도 구분(물품/용역)이 다르면 따로 센다
  const mixed = buildPairs([aw({}), aw({}), aw({ kind: "물품" })], { run: "x" });
  assert.equal(mixed.length, 0);
  // 발주 기관과 이름이 같은 업체는 뺀다
  assert.equal(buildPairs([1, 2, 3].map(() => aw({ org: "한빛", winner_nm: "(주)한빛" }))).length, 0);
});

test("rows: cleanRow keeps only known columns; only compute_stats may write HIST.concentration; migration matches schema", () => {
  const r = cleanRow("concentration", { org_cd: "1", bizno: "1234567890", kind: "용역", score: "88", run: "2026-12-14", evil: "x" });
  assert.equal(r.score, 88); assert.equal(r.evil, undefined);
  assert.equal(cleanRow("concentration", { org_cd: "1", kind: "용역" }), null, "primary key required");
  assert.ok(inScope("compute_stats", "HIST", "concentration"));
  assert.ok(!inScope("backfill_g2b", "HIST", "concentration"));
  const mig = read("migrations/hist/0003_concentration.sql").split("\n").filter((l) => !l.startsWith("--")).join("\n").trim();
  assert.ok(read("schema-hist.sql").includes(mig), "schema-hist.sql [WS5] must equal the migration");
});

function setup(opts = {}) {
  const env = makeEnv({ vars: { ...VARS, ...(opts.vars || {}) }, hist: opts.hist ?? true, histb: true });
  const fetchFn = async (url, init) => { const ctx = makeCtx(); const r = await worker.fetch(new Request(url, init), env, ctx); await ctx.done(); return r; };
  return { env, fetchFn, user: () => client(fetchFn, BASE) };
}
const ins = (env, o) => env.HIST.q(`INSERT INTO concentration (org_cd,bizno,kind,org,nm,wins,sole,known,org_awards,hi,rated,amt,years,streak,first_dt,last_dt,score,run)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, o.org_cd || "1111111", o.bizno || "1234567890", o.kind || "용역", o.org || "가나시청", o.nm || "(주)한빛",
  o.wins ?? 10, o.sole ?? 9, o.known ?? 10, o.org_awards ?? 20, o.hi ?? 8, o.rated ?? 10, o.amt ?? 5e9, o.years || "2023,2024,2025", o.streak ?? 3, "2023-01-01", "2025-12-01", o.score ?? 80, o.run || "2026-12-14");

test("no data yet: /concentration explains that results are being collected (200, noindex), no crash without HIST", async () => {
  const { fetchFn } = setup();
  const r = await fetchFn(`${BASE}/concentration`);
  const t = await r.text();
  assert.equal(r.status, 200);
  assert.ok(t.includes("과거 낙찰 결과를 모으는 중입니다") && t.includes('name="robots" content="noindex'), t.slice(0, 300));
  const { fetchFn: f2 } = setup({ hist: false });
  assert.equal((await f2(`${BASE}/concentration`)).status, 200);
  assert.equal((await f2(`${BASE}/concentration/o/1111111`)).status, 200);
});

test("list: latest run only, ordered by score, filters, escaping, disclaimer, opt-out hidden, no bizno shown", async () => {
  const { env, fetchFn } = setup();
  ins(env, { bizno: "1234567890", nm: `(주)한빛 ${XSS}`, score: 92 });
  ins(env, { bizno: "2222222222", nm: "(주)두번째", score: 60, kind: "물품", wins: 5 });
  ins(env, { bizno: "3333333333", nm: "(주)빠진업체", score: 99 });
  ins(env, { bizno: "4444444444", nm: "(주)예전계산", score: 99, run: "2026-12-01" });
  env.DB.q("INSERT INTO company_optout (bizno, created_at, note) VALUES ('3333333333', ?, '')", new Date().toISOString());
  const r = await fetchFn(`${BASE}/concentration`);
  const t = await r.text();
  assert.equal(r.status, 200);
  assert.ok(!t.includes("<script>alert(1)"), "escaped");
  assert.ok(t.indexOf("(주)한빛 &quot;") > 0 && t.indexOf("(주)한빛 &quot;") < t.indexOf("두번째"), "score order");
  assert.ok(!t.includes("빠진업체"), "opted-out company hidden");
  assert.ok(!t.includes("예전계산"), "older run hidden");
  assert.ok(!t.includes("1234567890") && !t.includes("123-45"), "no business number on the public page");
  assert.ok(t.includes("위법·부정을 뜻하지 않습니다") && t.includes('href="/concentration/o/1111111"') && t.includes("단독 응찰 90% (9/10건)"));
  assert.ok(t.includes('<link rel="canonical"') && !t.includes('content="noindex'), "unfiltered list is indexable");
  assert.equal(r.headers.get("cache-control"), "public, max-age=600");
  assert.ok(!t.includes('href="/company/'), "company detail link only for logged-in users");
  const k = await (await fetchFn(`${BASE}/concentration?kind=${encodeURIComponent("물품")}&min=3`)).text();
  assert.ok(k.includes("두번째") && !k.includes("(주)한빛 &quot;") && k.includes('content="noindex'));
  const m = await (await fetchFn(`${BASE}/concentration?min=10`)).text();
  assert.ok(m.includes("(주)한빛 &quot;") && !m.includes("두번째"), "min wins filter");
  const q = await (await fetchFn(`${BASE}/concentration?q=${encodeURIComponent("두번")}&min=3`)).text();
  assert.ok(q.includes("두번째") && !q.includes("(주)한빛 &quot;"), "name search");
  const pct = await (await fetchFn(`${BASE}/concentration?q=${encodeURIComponent("%%")}&min=3`)).text();
  assert.ok(pct.includes("이 조건에 맞는 조합이 없습니다"), "LIKE wildcards are escaped");
});

test("logged-in users get the company detail link; agency page; bid detail box for the bid's agency", async () => {
  const { env, fetchFn, user } = setup();
  ins(env, { bizno: "1234567890", nm: "(주)한빛", score: 85 });
  ins(env, { bizno: "2222222222", nm: "(주)낮은점수", score: 40 });
  const u = user();
  await login(u, "kakao", "700001");
  const t = await (await u.get("/concentration")).text();
  assert.match(t, /href="\/company\/[0-9a-f]{16}"/);
  const o = await fetchFn(`${BASE}/concentration/o/1111111`);
  const ot = await o.text();
  assert.equal(o.status, 200);
  assert.ok(ot.includes("가나시청 수주 집중도") && ot.includes("낮은점수") && ot.includes('href="/stats/o/1111111"'));
  assert.equal((await fetchFn(`${BASE}/concentration/o/9999999`)).status, 404);
  assert.equal((await fetchFn(`${BASE}/concentration/o/${encodeURIComponent("<x>")}`)).status, 404);
  const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
  env.DB.q(`INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,ntce_dt,clse_dt,first_seen,updated_at,src,org_cd) VALUES ('B1-000','B1','000','용역','청사 관리','가나시청','가나시청','등록공고',?,?,?,?,'g2b','1111111')`, now, now, now, now);
  const d = await (await fetchFn(`${BASE}/bid/B1-000`)).text();
  assert.ok(d.includes('id="conc-box"') && d.includes("(주)한빛") && !d.includes("낮은점수"), "box shows score ≥ 50 only");
});

test("daily retention removes rows from older runs only", async () => {
  const env = makeEnv({ vars: VARS, hist: true, histb: true });
  ins(env, { bizno: "1111111111", run: "2026-12-01" });
  ins(env, { bizno: "2222222222", run: "2026-12-14" });
  await runRetention(env, new Date(), { daily: true });
  assert.deepEqual(env.HIST.q("SELECT bizno FROM concentration").map((r) => r.bizno), ["2222222222"]);
});
