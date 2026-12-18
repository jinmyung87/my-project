// [WS6] 발주기관 분석: 계산(순수)·바뀐 줄 고르기·저장 범위·화면(목록·기관·공고 상세 상자)·이용권 잠금·정리
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { buildOrgProfiles, pickChanged, rowHash, orgKey, orgNotes, KIND_ALL } from "../../src/collect/orgprofile.js";
import { cleanRow } from "../../src/collect/tables.js";
import { inScope } from "../../src/jobs.js";
import { runRetention } from "../../src/collect/retention.js";
import { makeEnv, makeCtx, read } from "./db.mjs";
import { client, login } from "./flow.mjs";
import { refreshHas } from "../../src/has.js";

const BASE = "http://127.0.0.1:8790";
const VARS = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", SESSION_SECRET: "unit-secret-123",
  APP_ENC_KEY: "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=", ADMIN_KAKAO_IDS: "900001" };
const XSS = `"><script>alert(1)</script>`;
const aw = (o) => ({ org_cd: "111", org: "가나시청", kind: "용역", status: "awarded", winner_bizno: "1234567890", winner_nm: "(주)한빛", prtcpt_n: 1, amt: 100000000, openg_dt: "2025-03-01 10:00:00", ...o });

test("buildOrgProfiles: one '전체' row plus one row per kind, sole/participants/top share/nobids, min awards, window", () => {
  const rows = [
    aw({}), aw({ openg_dt: "2024-05-01" }), aw({ prtcpt_n: 9, winner_bizno: "2222222222", winner_nm: "(주)둘" }),
    aw({ kind: "물품", prtcpt_n: 4 }), aw({ status: "nobid", winner_bizno: "" }),
    aw({ openg_dt: "2019-01-01" }),                       // 기간 밖
    aw({ org_cd: "" }), aw({ winner_bizno: "x" }),        // 기관 코드·사업자번호 없는 행은 빼기
    aw({ org_cd: "222", org: "작은기관" }),               // 3건 미만
  ];
  const out = buildOrgProfiles(rows, { since: "2022-01-01" });
  const all = out.find((r) => r.org_cd === "111" && r.kind === KIND_ALL);
  const svc = out.find((r) => r.org_cd === "111" && r.kind === "용역");
  assert.ok(all && svc, JSON.stringify(out));
  assert.equal(out.find((r) => r.kind === "물품"), undefined, "물품 1건은 3건 미만이라 줄 없음");
  assert.equal(out.find((r) => r.org_cd === "222"), undefined);
  assert.equal(all.awards, 4); assert.equal(all.nobids, 1); assert.equal(all.sole, 2); assert.equal(all.known, 4);
  assert.equal(all.sole_pct, 50); assert.equal(all.avg_prtcpt, 3.8); assert.equal(all.firms, 2);
  assert.equal(all.top_pct, 75); assert.equal(all.top_nm, "(주)한빛");
  assert.deepEqual(JSON.parse(all.years).map((y) => [y.y, y.n]), [["2024", 1], ["2025", 3]]);
  assert.deepEqual(JSON.parse(all.kinds).map((k) => [k.k, k.n]), [["용역", 3], ["물품", 1]]);
  assert.equal(JSON.parse(all.tops)[0].n, 3);
  assert.equal(svc.years, "", "구분 줄에는 연도별 JSON 을 싣지 않는다");
  assert.equal(svc.awards, 3); assert.equal(svc.nobids, 1);
});

test("pickChanged: only new/changed rows, removed rows as awards=0, daily cap, removed first", () => {
  const rows = buildOrgProfiles([aw({}), aw({}), aw({}), aw({ org_cd: "333", org: "셋" }), aw({ org_cd: "333" }), aw({ org_cd: "333" })]);
  const sent = new Map(rows.map((r) => [orgKey(r), rowHash(r)]));
  assert.equal(pickChanged(rows, sent).send.length, 0, "nothing changed");
  sent.set(`999|${KIND_ALL}`, "dead");
  const changed = rows.map((r) => (r.org_cd === "111" && r.kind === KIND_ALL ? { ...r, awards: 7 } : r));
  const p = pickChanged(changed, sent, { updated: "2026-12-14" });
  assert.deepEqual(p.send.map((r) => [r.org_cd, r.awards]), [["999", 0], ["111", 7]]);
  assert.equal(p.send[1].updated, "2026-12-14");
  assert.deepEqual(p.marks[0], [`999|${KIND_ALL}`, null]);
  const capped = pickChanged(changed, new Map(), { max: 2 });
  assert.equal(capped.send.length, 2); assert.equal(capped.left, rows.length - 2);
});

test("orgNotes: plain sentences for low competition, frequent sole bids, dominant winner, many nobids", () => {
  const t = orgNotes({ awards: 10, nobids: 5, avg_prtcpt: 2.1, sole_pct: 60, top_pct: 70 });
  assert.equal(t.length, 4);
  assert.deepEqual(orgNotes({ awards: 10, nobids: 0, avg_prtcpt: 12, sole_pct: 5, top_pct: 10 }), []);
});

test("rows: cleanRow, write scope, migration equals schema", () => {
  const r = cleanRow("org_profile", { org_cd: "111", kind: KIND_ALL, awards: "4", sole_pct: "50.5", evil: 1 });
  assert.equal(r.awards, 4); assert.equal(r.sole_pct, 50.5); assert.equal(r.evil, undefined);
  assert.ok(inScope("compute_stats", "HIST", "org_profile"));
  assert.ok(!inScope("collect_bidders", "HIST", "org_profile"));
  const mig = read("migrations/hist/0004_org_profile.sql").split("\n").filter((l) => !l.startsWith("--")).join("\n").trim();
  assert.ok(read("schema-hist.sql").includes(mig));
});

function setup() {
  const env = makeEnv({ vars: VARS, hist: true, histb: true });
  const fetchFn = async (url, init) => { const ctx = makeCtx(); const r = await worker.fetch(new Request(url, init), env, ctx); await ctx.done(); return r; };
  return { env, fetchFn, user: () => client(fetchFn, BASE) };
}
const insP = (env, o) => env.HIST.q(`INSERT INTO org_profile (org_cd,kind,org,awards,nobids,amt,sole,known,sole_pct,avg_prtcpt,firms,top_pct,top_nm,years,kinds,tops,last_dt,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  o.org_cd, o.kind ?? KIND_ALL, o.org ?? "가나시청", o.awards ?? 20, o.nobids ?? 2, o.amt ?? 5e9, o.sole ?? 8, o.known ?? 20, o.sole_pct ?? 40, o.avg_prtcpt ?? 3.5, o.firms ?? 6, o.top_pct ?? 45, o.top_nm ?? "(주)한빛",
  o.years ?? JSON.stringify([{ y: "2024", n: 8, amt: 2e9, sole: 3, known: 8 }, { y: "2025", n: 12, amt: 3e9, sole: 5, known: 12 }]),
  o.kinds ?? JSON.stringify([{ k: "용역", n: 15, amt: 4e9 }, { k: "물품", n: 5, amt: 1e9 }]),
  o.tops ?? JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ b: `10000000${String(i).padStart(2, "0")}`, nm: i === 0 ? `(주)일등 ${XSS}` : `(주)업체${i}`, n: 9 - i, amt: 1e9, sole: 2 }))),
  o.last_dt ?? "2025-12-01", "2026-12-14");
const member = (env, kakaoId) => {
  const u = env.DB.q("SELECT id FROM users WHERE provider_id=?", kakaoId)[0];
  env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at) VALUES (?,?,?,1,?,?)", `s${kakaoId}`, `m${kakaoId}@example.com`, "청소", new Date(Date.now() + 5 * 864e5).toISOString(), new Date().toISOString());
  env.DB.q("UPDATE subs SET user_id=? WHERE id=?", u.id, `s${kakaoId}`);
};

test("not ready: /agencies and /agency/<code> explain collection instead of crashing (also without HIST)", async () => {
  const { fetchFn } = setup();
  const t = await (await fetchFn(`${BASE}/agencies`)).text();
  assert.ok(t.includes("과거 개찰 결과를 모으는 중입니다") && t.includes('content="noindex'));
  const e2 = makeEnv({ vars: VARS, hist: false, histb: false });
  const r = await worker.fetch(new Request(`${BASE}/agency/111`), e2, makeCtx());
  assert.equal(r.status, 200);
  assert.equal((await fetchFn(`${BASE}/agency/${encodeURIComponent("<x>")}`)).status, 404);
});

test("agency page: public summary/notes/years/kinds, top 3 only, recent awards locked; member sees all, company links, opt-out hidden", async () => {
  const { env, fetchFn, user } = setup();
  insP(env, { org_cd: "111" });
  insP(env, { org_cd: "111", kind: "용역", awards: 15, avg_prtcpt: 2.5, years: "", kinds: "", tops: "[]" });
  env.HIST.q("INSERT INTO awards (id,no,ord,kind,name,org,org_cd,category,openg_dt,prtcpt_n,winner_bizno,winner_nm,amt,rate,status,updated_at) VALUES ('A1','N1','000','용역','청사 청소 용역','가나시청','111','청소','2025-11-01 10:00:00',1,'1000000001','(주)업체1',150000000,99.2,'awarded','x')");
  env.HIST.q("INSERT INTO awards (id,no,ord,kind,name,org,org_cd,category,openg_dt,prtcpt_n,winner_bizno,winner_nm,amt,rate,status,updated_at) VALUES ('A2','N2','000','용역','시설 관리','가나시청','111','관리','2025-10-01 10:00:00',NULL,'','',0,NULL,'nobid','x')");
  env.DB.q("INSERT INTO company_optout (bizno, created_at, note) VALUES ('1000000002', ?, '')", new Date().toISOString());
  const r = await fetchFn(`${BASE}/agency/111`);
  const t = await r.text();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "public, max-age=300");
  assert.match(r.headers.get("vary") || "", /Cookie/i);
  assert.ok(t.includes("가나시청 입찰 분석") && t.includes("평균 참가 업체") && t.includes("3.5곳") && t.includes('<link rel="canonical"'));
  assert.ok(t.includes("입찰 전에 볼 점") && t.includes("한 업체가 가져갔습니다"));
  assert.ok(!t.includes("<script>alert(1)"), "escaped");
  assert.ok(t.includes("(주)업체2") === false && t.includes("(비공개 업체)"), "opted-out name hidden");
  assert.ok(!t.includes("(주)업체3"), "only top 3 for visitors");
  assert.ok(t.includes("상위 수주 업체 6곳 전체") && t.includes("최근 개찰 결과 (낙찰 업체"), "locked boxes shown");
  assert.ok(!t.includes("청사 청소 용역"), "recent awards hidden for visitors");
  assert.ok(!/1000000001|100-00-/.test(t), "no business numbers");
  assert.ok(t.includes('href="/login?next=%2Fagency%2F111"'));
  // 로그인했지만 이용권 없음
  const u = user(); await login(u, "kakao", "700001");
  const t2 = await (await u.get("/agency/111")).text();
  assert.ok(t2.includes("무료 체험으로 시작") && !t2.includes("청사 청소 용역"));
  // 이용권 있음
  member(env, "700001");
  const r3 = await u.get("/agency/111");
  const t3 = await r3.text();
  assert.match(r3.headers.get("cache-control") || "", /private/);
  assert.ok(t3.includes("(주)업체5") && t3.includes("청사 청소 용역") && t3.includes("유찰") && t3.includes('class="solo"'));
  assert.match(t3, /href="\/company\/[0-9a-f]{16}"/);
  assert.ok(!t3.includes("맞춤 알림 이용권을 쓰는 계정"), "no lock for members");
  assert.equal((await fetchFn(`${BASE}/agency/999`)).status, 404);
});

test("agencies list: sorts, kind/min filters, search escaping, visitors get 10 rows and a lock, members get 50 and paging", async () => {
  const { env, fetchFn, user } = setup();
  for (let i = 0; i < 14; i++) insP(env, { org_cd: String(100 + i), org: `기관${String(i).padStart(2, "0")}`, awards: 30 - i, avg_prtcpt: 2 + i, sole_pct: i * 3 });
  insP(env, { org_cd: "900", org: `용역전문 ${XSS}`, kind: "용역", awards: 6, avg_prtcpt: 1.2, sole_pct: 80, years: "", kinds: "", tops: "[]" });
  insP(env, { org_cd: "901", org: "지운기관", awards: 0 });
  const r = await fetchFn(`${BASE}/agencies`);
  const t = await r.text();
  assert.equal(r.status, 200);
  assert.ok(t.includes("기관00") && t.includes("기관09") && !t.includes("기관10"), "10 rows for visitors");
  assert.ok(t.includes("나머지 기관 목록과 다음 쪽") && !t.includes('rel="next'));
  assert.ok(!t.includes("지운기관"), "awards=0 rows are hidden");
  assert.ok(t.includes('<link rel="canonical"'));
  const low = await (await fetchFn(`${BASE}/agencies?sort=low&min=3`)).text();
  assert.ok(low.indexOf("기관00") < low.indexOf("기관01") && low.includes('content="noindex'));
  const sole = await (await fetchFn(`${BASE}/agencies?sort=sole&min=3`)).text();
  assert.ok(sole.indexOf("기관13") > 0 && sole.indexOf("기관13") < sole.indexOf("기관12"));
  const k = await (await fetchFn(`${BASE}/agencies?kind=${encodeURIComponent("용역")}&min=5`)).text();
  assert.ok(k.includes("용역전문 &quot;") && !k.includes("기관00") && !k.includes("<script>alert(1)"));
  const m = await (await fetchFn(`${BASE}/agencies?min=30`)).text();
  assert.ok(m.includes("기관00") && !m.includes("기관01"));
  const q = await (await fetchFn(`${BASE}/agencies?q=${encodeURIComponent("관0")}&min=3`)).text();
  assert.ok(q.includes("기관05") && !q.includes("기관10"));
  const pctq = await (await fetchFn(`${BASE}/agencies?q=${encodeURIComponent("%%")}&min=3`)).text();
  assert.ok(pctq.includes("이 조건에 맞는 기관이 없습니다"));
  const short = await (await fetchFn(`${BASE}/agencies?q=a`)).text();
  assert.ok(short.includes("두 글자 이상"));
  const u = user(); await login(u, "kakao", "700002"); member(env, "700002");
  const mt = await (await u.get("/agencies?min=3")).text();
  assert.ok(mt.includes("기관13") && !mt.includes("나머지 기관 목록"));
  const mp = await (await u.get("/agencies?min=3&page=2")).text();
  assert.ok(mp.includes("이 조건에 맞는 기관이 없습니다") && mp.includes('rel="prev'));
});

test("bid detail shows the agency box; sitemap lists /agencies once data exists; pricing mentions the analysis", async () => {
  const { env, fetchFn } = setup();
  insP(env, { org_cd: "111", avg_prtcpt: 2 });
  const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
  env.DB.q(`INSERT INTO bids (id,no,ord,kind,name,org,dminstt,ntce_kind,ntce_dt,clse_dt,first_seen,updated_at,src,org_cd) VALUES ('B1-000','B1','000','용역','청사 관리','가나시청','가나시청','등록공고',?,?,?,?,'g2b','111')`, now, now, now, now);
  const d = await (await fetchFn(`${BASE}/bid/B1-000`)).text();
  assert.ok(d.includes('id="agency-box"') && d.includes('href="/agency/111"') && d.includes("경쟁이 적은 편"));
  const sm = await (await fetchFn(`${BASE}/sitemap-pages.xml`)).text();
  assert.ok(sm.includes("/agencies<"), sm.slice(0, 400));
  // 요금 안내의 약속은 자료가 있다고 기록된 뒤에만 나온다 (매시 크론이 meta 'has' 에 적는다. src/has.js)
  const before = await (await fetchFn(`${BASE}/alerts`)).text();
  assert.ok(!before.includes("발주기관 분석") && !before.includes('href="/agencies"'));
  await refreshHas(env);
  const a = await (await fetchFn(`${BASE}/alerts`)).text();
  assert.ok(a.includes("발주기관 분석") && a.includes('href="/agencies"'));
});

test("member check: trial counts, expired does not, unconfirmed does not, admin always", async () => {
  const { env, user } = setup();
  insP(env, { org_cd: "111" });
  const u = user(); await login(u, "kakao", "700003");
  const id = env.DB.q("SELECT id FROM users WHERE provider_id='700003'")[0].id;
  const put = (paid, confirmed) => { env.DB.q("DELETE FROM subs"); env.DB.q("INSERT INTO subs (id,email,keywords,confirmed,paid_until,created_at,user_id) VALUES ('x','a@example.com','k',?,?,?,?)", confirmed, paid, new Date().toISOString(), id); };
  const sees = async () => (await (await u.get("/agency/111")).text()).includes("(주)업체5");
  put(new Date(Date.now() - 864e5).toISOString(), 1); assert.equal(await sees(), false, "expired");
  put(new Date(Date.now() + 864e5).toISOString(), 0); assert.equal(await sees(), false, "unconfirmed");
  put(new Date(Date.now() + 864e5).toISOString(), 1); assert.equal(await sees(), true, "active (trial or paid)");
  const adm = user(); await login(adm, "kakao", "900001");
  assert.ok((await (await adm.get("/agency/111")).text()).includes("(주)업체5"), "admin");
});

test("daily retention removes awards=0 rows only", async () => {
  const env = makeEnv({ vars: VARS, hist: true, histb: true });
  insP(env, { org_cd: "1", awards: 0 }); insP(env, { org_cd: "2" });
  await runRetention(env, new Date(), { daily: true });
  assert.deepEqual(env.HIST.q("SELECT org_cd FROM org_profile").map((r) => r.org_cd), ["2"]);
});
