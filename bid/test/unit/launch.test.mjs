// [출시 정비] 보관 기간 설정, 활용신청 전 서비스 하루 한 번 확인, 자료 유무 표시(has), 열린 공고 다시 받기, DB 크기 표시, 빈 약속 내리기
import { windowStart } from "../../src/collect/specs.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../src/index.js";
import { makeEnv, makeCtx } from "./db.mjs";
import { client, login } from "./flow.mjs";
import { runRetention, retainDaysOf } from "../../src/collect/retention.js";
import { hourly, skipNotEnabled, NOT_ENABLED_RECHECK_MS } from "../../src/collect/cron.js";
import { _resetRowsPref } from "../../src/collect/g2b-client.js";
import { computeHas, refreshHas, loadHas, normalizeHas, hasOf, needsHas, invalidateHas, HAS_NONE } from "../../src/has.js";
import { sync, refetchOpen, refetchStateOf, refetchWhere, REFETCH_KEY, REFETCH_ROWS } from "../../src/g2b.js";
import { dbUsage } from "../../src/monitor.js";
import { normalizeSetting } from "../../src/admin-settings.js";

const BASE = "http://127.0.0.1:8790";
const VARS = { SITE_URL: BASE, G2B_MOCK: "1", EMAIL_MOCK: "1", KAKAO_MOCK: "1", GOOGLE_MOCK: "1", SESSION_SECRET: "unit-secret-123", G2B_SERVICE_KEY: "dummy",
  APP_ENC_KEY: "dGVzdC1rZXktMzItYnl0ZXMtZm9yLWRldi1vbmx5ISE=", ADMIN_KAKAO_IDS: "900001" };
function setup(vars = {}, opts = {}) {
  const env = makeEnv({ vars: { ...VARS, ...vars }, ...opts });
  const fetchFn = async (url, init) => { const ctx = makeCtx(); const r = await worker.fetch(new Request(url, init), env, ctx); await ctx.done(); return r; };
  return { env, cl: client(fetchFn, BASE), fetchFn };
}
const at = (h, day = "2026-12-08") => new Date(`${day}T${String(h).padStart(2, "0")}:07:00Z`);
const meta = (env, k) => env.DB.q("SELECT v FROM meta WHERE k=?", k)[0]?.v ?? null;
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const set = (env, k, v) => env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES (?, ?, 't') ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, String(v));
const EMPTY = { src: {}, ev: {}, agencies: false, concentration: false, stats: false, awards: false, basis: false, summary: false, summary_paid: false };

// ---------------------------------------------------------------- (e) 보관 기간
test("retain_days: setting rule 30~365 integer, bad values fall back to 180", () => {
  assert.equal(retainDaysOf("60"), 60);
  assert.equal(retainDaysOf(365), 365);
  for (const v of ["", null, undefined, "abc", "29", "366", "90.5", "-1", "0"]) assert.equal(retainDaysOf(v), 180, String(v));
  assert.equal(normalizeSetting("retain_days", "90"), "90");
  for (const v of ["29", "366", "1.5", "", "x"]) assert.throws(() => normalizeSetting("retain_days", v), String(v));
});

test("runRetention deletes closed bids after retainDays (default stays 180); children go with them", async () => {
  const env = makeEnv({ vars: VARS });
  const now = at(1);
  const ins = (id, days) => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,clse_dt,first_seen,updated_at) VALUES (?,?,'000','용역','x',?,'t','t')", `${id}-000`, id, kst(new Date(now.getTime() - days * 864e5)));
  ins("d200", 200); ins("d100", 100); ins("d40", 40); ins("d10", 10);
  env.DB.q("INSERT INTO bid_regions (bid_id,sno,raw,sido,sigungu) VALUES ('d100-000','1','서울특별시','서울','')");
  const ids = () => env.DB.q("SELECT id FROM bids ORDER BY id").map((r) => r.id);
  await runRetention(env, now);
  assert.deepEqual(ids(), ["d10-000", "d100-000", "d40-000"], "default 180 days");
  await runRetention(env, now, { retainDays: "bogus" });
  assert.deepEqual(ids(), ["d10-000", "d100-000", "d40-000"], "bad setting = default, never deletes more");
  await runRetention(env, now, { retainDays: "60" });
  assert.deepEqual(ids(), ["d10-000", "d40-000"]);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bid_regions")[0].n, 0);
  await runRetention(env, now, { retainDays: 5 });
  assert.deepEqual(ids(), ["d10-000", "d40-000"], "below the 30-day floor is ignored");
});

test("hourly cron and the daily cleanup both read settings.retain_days", async () => {
  _resetRowsPref();
  const { env } = setup();
  const now = new Date();
  const old = kst(new Date(now.getTime() - 100 * 864e5));
  env.DB.q("INSERT INTO bids (id,no,ord,kind,name,clse_dt,first_seen,updated_at) VALUES ('o1-000','o1','000','용역','x',?,'t','t'), ('o2-000','o2','000','용역','x',?,'t','t')", old, old);
  await hourly(env, { now });
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bids WHERE id LIKE 'o%'")[0].n, 2, "kept at the default 180");
  set(env, "retain_days", "90");
  await hourly(env, { now });
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bids WHERE id LIKE 'o%'")[0].n, 0);
  // 아침 정리(cleanup)도 같은 설정을 쓴다
  env.DB.q("INSERT INTO bids (id,no,ord,kind,name,clse_dt,first_seen,updated_at) VALUES ('o3-000','o3','000','용역','x',?,'t','t')", old);
  set(env, "retain_days", "365");
  let ctx = makeCtx();
  await worker.scheduled({ cron: "0 22 * * *", scheduledTime: Date.now() }, env, ctx); await ctx.done();
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bids WHERE id='o3-000'")[0].n, 1);
  set(env, "retain_days", "90");
  ctx = makeCtx();
  await worker.scheduled({ cron: "0 22 * * *", scheduledTime: Date.now() }, env, ctx); await ctx.done();
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bids WHERE id='o3-000'")[0].n, 0);
  assert.deepEqual(env.DB.q("SELECT area, msg FROM logs WHERE level='error'"), []);
});

// ---------------------------------------------------------------- (c) 활용신청 전 서비스
test("skipNotEnabled: only a recent not_enabled record skips", () => {
  const now = at(5), rec = (state, ms) => JSON.stringify({ state, detail: "", at: new Date(now.getTime() - ms).toISOString() });
  assert.equal(skipNotEnabled(rec("not_enabled", 3600e3), now), true);
  assert.equal(skipNotEnabled(rec("not_enabled", NOT_ENABLED_RECHECK_MS - 1), now), true);
  assert.equal(skipNotEnabled(rec("not_enabled", NOT_ENABLED_RECHECK_MS), now), false, "time to check again");
  assert.equal(skipNotEnabled(rec("not_enabled", -3600e3), now), false, "a record from the future is not trusted");
  for (const s of ["ok", "error", "quota", "off"]) assert.equal(skipNotEnabled(rec(s, 60e3), now), false, s);
  for (const v of [null, undefined, "", "{", "[]", JSON.stringify({ state: "not_enabled" }), JSON.stringify({ state: "not_enabled", at: "x" })]) assert.equal(skipNotEnabled(v, now), false, String(v));
});

test("hourly: a not-enabled service is called once, then skipped until a day later (status and time kept)", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: VARS });
  env.DB.q("INSERT INTO meta (k, v) VALUES ('mock_force', ?)", JSON.stringify({ scsbid: "not_enabled" }));
  const calls = () => env.DB.q("SELECT COALESCE(SUM(n),0) AS n FROM api_usage WHERE service='scsbid'")[0].n;
  const r1 = await hourly(env, { now: at(1) });
  assert.deepEqual(r1.ran, ["scsbid", "openg"]);
  assert.equal(r1.results.scsbid.state, "not_enabled");
  const first = JSON.parse(meta(env, "svc:scsbid")), n1 = calls();
  assert.ok(n1 >= 1);
  const r2 = await hourly(env, { now: at(2) });
  assert.deepEqual(r2.ran, [], "skipped collectors are not in ran");
  assert.equal(r2.results.scsbid.skipped, true); assert.equal(r2.results.openg.skipped, true);
  assert.equal(calls(), n1, "no API call while waiting");
  assert.deepEqual(JSON.parse(meta(env, "svc:scsbid")), first, "status and check time untouched");
  // 다른 서비스는 그대로 돈다
  const r3 = await hourly(env, { now: at(3) });
  assert.deepEqual(r3.ran, ["prespec"]);
  assert.equal(r3.results.prespec.state, "ok");
  // 하루 뒤 다시 확인. 승인됐으면 정상으로 돌아온다
  env.DB.q("UPDATE meta SET v='{}' WHERE k='mock_force'");
  const r4 = await hourly(env, { now: at(1, "2026-12-09") });
  assert.deepEqual(r4.ran, ["scsbid", "openg"]);
  assert.equal(JSON.parse(meta(env, "svc:scsbid")).state, "ok");
  assert.ok(calls() > n1);
  assert.deepEqual(env.DB.q("SELECT area, msg FROM logs WHERE level='error'"), []);
});

// ---------------------------------------------------------------- (d) 자료 유무 표시
test("normalizeHas / hasOf / needsHas: unknown keys dropped, only true counts, missing = nothing", () => {
  assert.deepEqual(normalizeHas(null), HAS_NONE);
  assert.deepEqual(normalizeHas("{"), HAS_NONE);
  const h = normalizeHas(JSON.stringify({ src: { lh: true, evil: true, d2b: 1 }, ev: { nobid: true, cancel: true }, agencies: true, stats: "yes", x: 1 }));
  assert.deepEqual(h, { src: { lh: true }, ev: { nobid: true }, agencies: true, concentration: false, stats: false, awards: false, basis: false, summary: false, summary_paid: false });
  assert.equal(hasOf({}), HAS_NONE); assert.equal(hasOf(null), HAS_NONE);
  assert.equal(hasOf({ HAS: h }), h);
  for (const p of ["/", "/alerts", "/bid/x", "/agencies", "/admin", "/ai-proposal"]) assert.equal(needsHas("GET", p), true, p);
  for (const p of ["/app.js", "/api/e", "/admin/api/settings", "/sitemap.xml", "/sitemap-bids-1.xml", "/robots.txt", "/og.png", "/favicon.svg"]) assert.equal(needsHas("GET", p), false, p);
  assert.equal(needsHas("POST", "/alerts"), false);
});

test("computeHas: open other-agency bids, recent events, HIST aggregates; feature switch and missing HIST respected", async () => {
  const env = makeEnv({ vars: VARS });
  const now = at(1), open = kst(new Date(now.getTime() + 864e5)), closed = kst(new Date(now.getTime() - 864e5));
  assert.deepEqual(await computeHas(env, now), EMPTY);
  const bid = (id, src, clse, nk = "등록공고") => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,ntce_kind,clse_dt,first_seen,updated_at,src) VALUES (?,?,'000','용역','x',?,?,'t','t',?)", id, id, nk, clse, src);
  bid("lh:1", "lh", open); bid("d2b:1", "d2b", closed); bid("kogas:1", "kogas", open, "취소공고"); bid("g1", "g2b", open);
  env.DB.q("INSERT INTO bid_events (bid_id,type,at,ref,detail) VALUES ('g1','renotice',?,'',''), ('g1','nobid',?,'',''), ('g1','cancel',?,'','')",
    now.toISOString(), new Date(now.getTime() - 40 * 864e5).toISOString(), now.toISOString());
  env.HIST.q("INSERT INTO org_profile (org_cd,kind,org,awards) VALUES ('111','전체','가나시청',5)");
  env.HIST.q("INSERT INTO stats_month (dim,key,ym,kind,notices,awards) VALUES ('all','','2026-11','용역',1,1)");
  let h = await computeHas(env, now);
  assert.deepEqual(h.src, { lh: true }, "closed and cancelled bids do not count");
  assert.deepEqual(h.ev, { renotice: true }, "events older than 30 days and unknown types do not count");
  assert.equal(h.agencies, true); assert.equal(h.stats, true); assert.equal(h.concentration, false); assert.equal(h.awards, false);
  set(env, "feat_agencies", "0");
  h = await computeHas(env, now);
  assert.equal(h.agencies, false, "feature switched off by the admin");
  assert.deepEqual(await computeHas(makeEnv({ vars: VARS, hist: false }), now), EMPTY);
});

test("refreshHas writes meta 'has'; loadHas caches per DB and tolerates a missing row", async () => {
  invalidateHas();
  const env = makeEnv({ vars: VARS });
  assert.deepEqual(await loadHas(env), HAS_NONE);
  env.HIST.q("INSERT INTO concentration (org_cd,bizno,kind,org,nm,wins,score,run) VALUES ('1','1234567890','용역','o','n',3,60,'2026-12-01')");
  await refreshHas(env, at(1));
  const saved = JSON.parse(meta(env, "has"));
  assert.equal(saved.concentration, true); assert.equal(saved.at, at(1).toISOString());
  assert.equal((await loadHas(env)).concentration, true, "refresh drops the cached value");
  env.DB.q("DELETE FROM meta WHERE k='has'");
  assert.equal((await loadHas(env)).concentration, true, "cached for 60 seconds");
  assert.equal((await loadHas(env, Date.now() + 61_000)).concentration, false);
  assert.deepEqual(await loadHas({}), HAS_NONE);
});

test("pages: footer, home shortcuts and /alerts promise the analysis pages only after data exists (hourly cron records it)", async () => {
  invalidateHas();
  _resetRowsPref();
  const { env, fetchFn } = setup();
  let home = await (await fetchFn(`${BASE}/`)).text();
  let alerts = await (await fetchFn(`${BASE}/alerts`)).text();
  for (const t of [home, alerts]) assert.ok(!t.includes('href="/agencies"') && !t.includes('href="/concentration"') && !t.includes('href="/stats"'), "no links to empty pages");
  assert.ok(!home.includes("/?src=") && !home.includes("/?ev="), "no shortcuts to empty lists");
  assert.ok(home.includes('href="/ai-proposal"') && home.includes('href="/c"'));
  assert.ok(!alerts.includes("발주기관 분석"), "no promise of an empty feature");
  assert.ok(alerts.includes("정정·취소 알림") && alerts.includes("관심공고 서류함") && alerts.includes("참고용"));
  assert.doesNotMatch(alerts, /예측|추천|낙찰 확률/);
  // 자료가 생기고 크론이 한 번 돌면 다시 보인다
  env.HIST.q("INSERT INTO org_profile (org_cd,kind,org,awards) VALUES ('111','전체','가나시청',5)");
  env.HIST.q("INSERT INTO concentration (org_cd,bizno,kind,org,nm,wins,score,run) VALUES ('1','1234567890','용역','o','n',3,60,'2026-12-01')");
  env.HIST.q("INSERT INTO stats_month (dim,key,ym,kind,notices,awards) VALUES ('all','','2026-11','용역',1,1)");
  env.DB.q("INSERT INTO bids (id,no,ord,kind,name,ntce_kind,clse_dt,first_seen,updated_at,src) VALUES ('lh:9','lh:9','000','공사','LH 공사','등록공고',?,'t','t','lh')", kst(new Date(Date.now() + 864e5)));
  const ctx = makeCtx();
  await worker.scheduled({ cron: "7 * * * *", scheduledTime: Date.now() }, env, ctx); await ctx.done();
  assert.ok(meta(env, "has"), "hourly cron wrote meta 'has'");
  home = await (await fetchFn(`${BASE}/`)).text();
  alerts = await (await fetchFn(`${BASE}/alerts`)).text();
  assert.ok(home.includes('· <a href="/agencies">발주기관</a> · <a href="/concentration">수주 집중도</a>'));
  assert.ok(home.includes('href="/?src=lh"') && !home.includes('href="/?src=d2b"') && home.includes('href="/stats"'));
  assert.ok(alerts.includes("발주기관 분석") && alerts.includes('href="/agencies"'));
  assert.deepEqual(env.DB.q("SELECT area, msg FROM logs WHERE level='error'"), []);
});

test("AI proposal landing: no dead-end button while ai_enabled=0", async () => {
  const { env, fetchFn } = setup();
  let t = await (await fetchFn(`${BASE}/ai-proposal`)).text();
  assert.ok(t.includes("베타 준비 중") && !t.includes("공고에서 요청하기"));
  set(env, "ai_enabled", "1");
  t = await (await fetchFn(`${BASE}/ai-proposal`)).text();
  assert.ok(t.includes("공고에서 요청하기") && !t.includes('id="ap-soon"'));
});

// ---------------------------------------------------------------- (b) 열린 공고 다시 받기
const page = (items, total) => new Response(JSON.stringify({ response: { header: { resultCode: "00", resultMsg: "정상" }, body: { items, totalCount: total ?? items.length, numOfRows: REFETCH_ROWS, pageNo: 1 } } }), { headers: { "content-type": "application/json" } });
const kindOfUrl = (u) => (/Thng/.test(u) ? "thng" : /Servc/.test(u) ? "servc" : "cnstwk");

test("refetchOpen fills only empty budget/category/raw keys of rows that exist; no new rows, first_seen kept, idempotent", async () => {
  const env = makeEnv({ vars: { ...VARS, G2B_MOCK: "0", G2B_API_VERSION: "02" } });
  const insBid = (id, o = {}) => env.DB.q("INSERT INTO bids (id,no,ord,kind,name,budget,category,raw,first_seen,updated_at) VALUES (?,?,'000',?,'x',?,?,?,'2026-12-01 10:00:00','2026-12-01 10:00:00')",
    `${id}-000`, id, o.kind || "공사", o.budget ?? null, o.category ?? "", o.raw === undefined ? JSON.stringify({ bidBeginDt: "2026-12-02 09:00", opengPlce: "예전 장소" }) : o.raw);
  insBid("C1"); insBid("C2", { budget: 777, category: "기존분류" }); insBid("T1", { kind: "물품" }); insBid("C3", { raw: null });
  const items = {
    cnstwk: [
      { bidNtceNo: "C1", bidNtceOrd: "000", bdgtAmt: "5,000,000", mainCnsttyNm: "토목공사업", bidBeginDt: "2026-12-09 09:00", opengPlce: "새 장소", dcmtgOprtnDt: "2026-12-05 14:00", pqApplDocRcptDt: "2026-12-06 18:00", ntceInsttOfclNm: "홍길동" },
      { bidNtceNo: "C2", bidNtceOrd: "000", bdgtAmt: "9", mainCnsttyNm: "건축공사업", chgDt: "2026-12-03 10:00" },
      { bidNtceNo: "C3", bidNtceOrd: "000", bdgtAmt: "100", mainCnsttyNm: "조경공사업", chgDt: "2026-12-03 10:00" },
      { bidNtceNo: "NEW", bidNtceOrd: "000", bdgtAmt: "1", mainCnsttyNm: "x" },
      { bidNtceOrd: "000" },
    ],
    thng: [{ bidNtceNo: "T1", bidNtceOrd: "000", asignBdgtAmt: "300", dtilPrdctClsfcNoNm: "데스크톱컴퓨터" }],
    servc: [],
  };
  const urls = [];
  const fetchImpl = async (u) => { urls.push(String(u)); return page(items[kindOfUrl(String(u))]); };
  const r = await refetchOpen(env, { now: at(1), fetchImpl });
  assert.equal(r.ok, true, r.error); assert.equal(r.done, true); assert.equal(r.calls, 3); assert.equal(r.seen, 6); assert.equal(r.where, "끝");
  assert.ok(urls.every((u) => u.includes("BidPublicInfoService02/getBidPblancListInfo") && u.includes("inqryDiv=1") && u.includes("numOfRows=999")), urls[0]);
  const row = (id) => env.DB.q("SELECT budget, category, raw, first_seen, updated_at FROM bids WHERE id=?", `${id}-000`)[0];
  const c1 = row("C1"), raw1 = JSON.parse(c1.raw);
  assert.equal(c1.budget, 5000000); assert.equal(c1.category, "토목공사업");
  assert.equal(raw1.dcmtgOprtnDt, "2026-12-05 14:00"); assert.equal(raw1.pqApplDocRcptDt, "2026-12-06 18:00");
  assert.equal(raw1.bidBeginDt, "2026-12-02 09:00", "values already stored are not replaced");
  assert.equal(raw1.opengPlce, "예전 장소");
  assert.ok(!c1.raw.includes("홍길동"), "personal fields never stored");
  assert.equal(c1.first_seen, "2026-12-01 10:00:00", "first_seen untouched: no alert is re-sent");
  const c2 = row("C2");
  assert.equal(c2.budget, 777); assert.equal(c2.category, "기존분류"); assert.equal(JSON.parse(c2.raw).chgDt, "2026-12-03 10:00");
  const c3 = row("C3");
  assert.equal(c3.budget, 100); assert.equal(c3.category, "조경공사업"); assert.equal(c3.raw, null, "a cleared raw stays cleared");
  assert.deepEqual([row("T1").budget, row("T1").category], [300, "데스크톱컴퓨터"]);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bids")[0].n, 4, "never creates rows");
  assert.equal(r.filled, 4);
  assert.ok(env.DB.q("SELECT SUM(n) AS n FROM api_usage WHERE service='bid'")[0].n >= 3, "calls are metered");
  // 다시 돌려도 바뀌는 행이 없다
  const again = await refetchOpen(env, { now: at(2), fetchImpl });
  assert.equal(again.done, true); assert.equal(again.runFilled, 0); assert.equal(again.filled, 0, "a finished run starts a new one");
});

test("refetchOpen works in slices: resumes from the saved page, keeps the window, stops instead of skipping on a short page, saves progress on errors", async () => {
  const env = makeEnv({ vars: { ...VARS, G2B_MOCK: "0", G2B_API_VERSION: "02" } });
  const full = (n, p) => Array.from({ length: n }, (_, i) => ({ bidNtceNo: `P${p}N${i}`, bidNtceOrd: "000" }));
  const seen = [];
  let fail = false;
  const fetchImpl = async (u) => {
    const url = new URL(String(u)), k = kindOfUrl(url.pathname), p = Number(url.searchParams.get("pageNo"));
    seen.push(`${k}:${p}:${url.searchParams.get("inqryBgnDt")}`);
    if (fail) return new Response("<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR</returnAuthMsg><returnReasonCode>22</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>");
    if (k === "thng") return page(p === 1 ? full(REFETCH_ROWS, 1) : full(5, 2), REFETCH_ROWS + 5);
    return page([]);
  };
  const r1 = await refetchOpen(env, { now: at(1), fetchImpl, pages: 1 });
  assert.equal(r1.done, false); assert.equal(r1.where, "물품 2쪽"); assert.equal(r1.seen, REFETCH_ROWS);
  const st1 = refetchStateOf(meta(env, REFETCH_KEY));
  assert.equal(st1.page, 2); assert.equal(st1.k, 0);
  fail = true;
  const bad = await refetchOpen(env, { now: at(2), fetchImpl, pages: 4 });
  assert.equal(bad.ok, false); assert.match(bad.error, /22|LIMITED/); assert.equal(bad.where, "물품 2쪽", "position kept on error");
  fail = false;
  const r2 = await refetchOpen(env, { now: at(3), fetchImpl });
  assert.equal(r2.done, true); assert.equal(r2.seen, REFETCH_ROWS + 5);
  assert.deepEqual(seen.map((s) => s.split(":").slice(0, 2).join(":")), ["thng:1", "thng:2", "thng:2", "servc:1", "cnstwk:1"]);
  assert.equal(new Set(seen.map((s) => s.split(":")[2])).size, 1, "the same 7-day window for the whole run");
  // 쪽 크기가 예상과 다르면 건너뛰지 않고 멈춘다
  const short = await refetchOpen(env, { now: at(4), fetchImpl: async () => page(full(100, 1), 5000) });
  assert.equal(short.ok, false); assert.match(short.error, /쪽 크기/); assert.equal(short.where, "물품 1쪽");
  // restart: 새 창으로 처음부터
  const re = await refetchOpen(env, { now: at(5), fetchImpl, restart: true, pages: 1 });
  assert.equal(re.where, "물품 2쪽"); assert.equal(refetchStateOf(meta(env, REFETCH_KEY)).to, at(5).toISOString());
  // 한 쪽 크기를 줄여 처음부터: 시작할 때 정한 크기를 끝까지 쓴다 (모르는 값은 999)
  const sizes = [];
  const small = async (u) => { sizes.push(new URL(String(u)).searchParams.get("numOfRows")); return page([]); };
  const s300 = await refetchOpen(env, { now: at(6), fetchImpl: small, restart: true, rows: "300" });
  assert.equal(s300.done, true); assert.deepEqual(sizes, ["300", "300", "300"]);
  assert.equal(refetchStateOf(meta(env, REFETCH_KEY)).rows, 300);
  sizes.length = 0;
  await refetchOpen(env, { now: at(7), fetchImpl: small, rows: "12345" });
  assert.deepEqual(sizes, ["999", "999", "999"]);
  assert.equal(refetchStateOf("{"), null); assert.equal(refetchStateOf(JSON.stringify({ from: "x", to: "y" })), null);
  assert.equal(refetchWhere(null), "");
});

test("admin: 열린 공고 다시 받기 button (admin + CSRF only), DB size vs the 500MB free cap, retain_days form", async () => {
  _resetRowsPref();
  const { env, cl, fetchFn } = setup();
  // 목 응답의 공고번호는 조회 시작일로 정해진다: 다시 받기와 같은 7일 창으로 먼저 수집해 둔다
  env.DB.q("INSERT INTO meta (k, v) VALUES ('last_sync', ?)", new Date(windowStart(Date.now()) + 15 * 60e3).toISOString());
  await sync(env, new Date());
  const total = env.DB.q("SELECT COUNT(*) n FROM bids")[0].n;
  assert.ok(total > 0);
  env.DB.q("UPDATE bids SET budget=NULL, category=''");
  // 손님·일반 사용자는 404
  assert.equal((await fetchFn(`${BASE}/admin/api/refetch`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "op=run" })).status, 404);
  const other = client(fetchFn, BASE);
  await login(other, "kakao", "123456");
  assert.equal((await other.form("/admin/api/refetch", { _csrf: await other.csrf("/account"), op: "run" })).status, 404);
  await login(cl, "kakao", "900001");
  const h0 = await (await cl.get("/admin")).text();
  assert.ok(h0.includes('id="refetch"') && h0.includes("아직 실행한 적이 없습니다") && h0.includes("빈 값만"));
  assert.ok(h0.includes("무료 한도 500MB 대비") && h0.includes('id="db-pct-DB"'));
  const csrf = await cl.csrf("/admin");
  assert.equal((await cl.form("/admin/api/refetch", { op: "run" })).status, 403, "CSRF token required");
  assert.match((await cl.form("/admin/api/refetch", { _csrf: csrf, op: "drop" })).headers.get("location"), /err=invalid/);
  assert.match((await cl.form("/admin/api/refetch", { _csrf: csrf, op: "restart", rows: "5000" })).headers.get("location"), /err=invalid&f=rows/);
  assert.equal(meta(env, "refetch_state"), null, "nothing ran on bad input");
  const r = await cl.form("/admin/api/refetch", { _csrf: csrf, op: "run" });
  assert.equal(r.status, 303);
  const filled = Number((/^\/admin\?ok=refetched&n=(\d+)$/.exec(r.headers.get("location")) || [])[1]);
  assert.ok(filled >= 8, r.headers.get("location"));
  // 목은 조회 창마다 공고번호가 달라 일부만 겹친다: 채웠다고 한 수만큼 빈 값이 줄었는지 본다
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bids WHERE budget IS NULL OR category=''")[0].n, total - filled, "empty values filled again");
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bids WHERE budget IS NOT NULL AND category<>''")[0].n, filled);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM bids")[0].n, total);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM audit WHERE action='refetch_open'")[0].n, 1);
  const h1 = await (await cl.get(r.headers.get("location"))).text();
  assert.ok(h1.includes("끝까지 다시 받았습니다") && h1.includes("마지막 실행"));
  // 보관 기간 설정 (재인증 뒤 저장)
  await login(cl, "kakao", "900001", { reauth: true, next: "/admin/settings" });
  const sp = await (await cl.get("/admin/settings")).text();
  assert.ok(sp.includes('id="retain_days"') && sp.includes('value="180"') && sp.includes("되돌릴 수 없습니다"));
  const c2 = await cl.csrf("/admin/settings");
  const base = { _csrf: c2, ai_engine: "api", ai_cli_auth: "api_key", ai_model: "claude-opus-5-5", ai_monthly_budget_usd: "100", ai_step_budget_usd: "15", ai_user_monthly_limit: "3" };
  assert.match((await cl.form("/admin/api/settings", { ...base, retain_days: "10" })).headers.get("location"), /err=invalid&f=retain_days/);
  assert.equal(env.DB.q("SELECT COUNT(*) n FROM settings WHERE k='retain_days'")[0].n, 0);
  assert.equal((await cl.form("/admin/api/settings", { ...base, retain_days: "90" })).headers.get("location"), "/admin/settings?ok=saved");
  assert.equal(env.DB.q("SELECT v FROM settings WHERE k='retain_days'")[0].v, "90");
  assert.ok((await (await cl.get("/admin/settings")).text()).includes('id="retain_days" name="retain_days" inputmode="numeric" value="90"'));
  assert.deepEqual(env.DB.q("SELECT area, msg FROM logs WHERE level='error'"), []);
});

test("dbUsage: percent of the 500MB free cap, warn from 70%, bad from 90%, unknown size = null", () => {
  const MB = 1024 * 1024;
  assert.deepEqual(dbUsage(107.7 * MB), { mb: 107.7, pct: 21.5, level: "" });
  assert.equal(dbUsage(350 * MB).level, "warn");
  assert.equal(dbUsage(450 * MB).level, "bad");
  assert.equal(dbUsage(600 * MB).pct, 120);
  for (const v of [null, undefined, NaN, -1, "x"]) assert.equal(dbUsage(v), null, String(v));
  assert.equal(dbUsage(0).pct, 0);
});
