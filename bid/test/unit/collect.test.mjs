// [WS1] 수집 전체 (node:sqlite + 목 응답): 매시 sync, 시각별 수집기, PC 작업 넣기, 실패·신청 전 처리, 다른 기관, 보관 기간, 읽기 함수, upsert 규칙
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, memR2 } from "./db.mjs";
import { sync } from "../../src/g2b.js";
import { hourly, COLLECTORS } from "../../src/collect/cron.js";
import { upsert, cleanRow, cidOf } from "../../src/collect/tables.js";
import { runRetention } from "../../src/collect/retention.js";
import * as R from "../../src/collect/read.js";
import { _resetRowsPref } from "../../src/collect/g2b-client.js";

const VARS = { G2B_MOCK: "1", SESSION_SECRET: "unit-secret", G2B_SERVICE_KEY: "dummy" };
const at = (h, day = "2026-12-08") => new Date(`${day}T${String(h).padStart(2, "0")}:07:00Z`);
const meta = (env, k) => env.DB.q("SELECT v FROM meta WHERE k=?", k)[0]?.v ?? null;
const svc = (env, s) => JSON.parse(meta(env, `svc:${s}`) || "null");
const count = (d, t, w = "") => d.q(`SELECT COUNT(*) AS n FROM ${t} ${w}`)[0].n;
const set = (env, k, v) => env.DB.q("INSERT INTO settings (k, v, updated_at) VALUES (?, ?, 't') ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, String(v));
const force = (env, o) => env.DB.q("INSERT INTO meta (k, v) VALUES ('mock_force', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", JSON.stringify(o));
const errors = (env) => env.DB.q("SELECT area, msg FROM logs WHERE level='error'");
const PERSONAL = /홍길동|hong@|김집행|kim@example|김대표|이대표|박대표|최대표|정대표/;

test("hourly sync: slim raw, attach, qual, children (only when changed), renotice event, HIST notices, api_usage per op", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: VARS });
  const r = await sync(env, at(1));
  assert.equal(r.count, 8); assert.equal(r.notices, 8); assert.equal(r.events, 1);
  assert.equal(count(env.DB, "bids"), 8);
  assert.doesNotMatch(JSON.stringify(env.DB.q("SELECT * FROM bids")), PERSONAL, "no personal data stored in bids");
  const cctv = env.DB.q("SELECT * FROM bids WHERE name LIKE '%CCTV%'")[0];
  assert.equal(cctv.regions, "부산광역시", "legacy regions column still filled");
  assert.equal(env.DB.q("SELECT licenses FROM bids WHERE name LIKE '%청소%'")[0].licenses, "건물위생관리업");
  assert.deepEqual(env.DB.q("SELECT sido, sigungu FROM bid_regions WHERE bid_id=?", cctv.id), [{ sido: "부산", sigungu: "" }]);
  assert.equal(count(env.DB, "bid_licenses"), 5);
  const first = env.DB.q("SELECT * FROM bids WHERE name LIKE '%청소%'")[0];
  assert.equal(JSON.parse(first.attach).length, 2, "private IP, javascript: and http: attachment URLs dropped");
  assert.equal(Number(meta(env, "attach_rejected")), 3);
  assert.equal(JSON.parse(first.qual).ind, 1);
  assert.equal(JSON.parse(first.raw).ntceInsttOfclTelNo, "02-123-4567");
  assert.deepEqual(env.DB.q("SELECT type, ref FROM bid_events"), [{ type: "renotice", ref: "R26BK00000007" }]);
  assert.equal(env.DB.q("SELECT re_ntce FROM bids WHERE bef_no <> ''")[0].re_ntce, 1);
  assert.equal(count(env.HIST, "notices"), 8);
  assert.equal(env.HIST.q("SELECT sido FROM notices WHERE name LIKE '%CCTV%'")[0].sido, "부산");
  assert.deepEqual(env.DB.q("SELECT DISTINCT service FROM api_usage").map((x) => x.service), ["bid"]);
  assert.ok(env.DB.q("SELECT op FROM api_usage").every((x) => x.op.startsWith("getBidPblancListInfo")));
  assert.equal(svc(env, "bid").state, "ok");
  // 같은 창을 다시 받으면: 면허·지역이 그대로라 자식 행을 다시 쓰지 않는다. first_seen 은 처음 값
  const fs0 = first.first_seen;
  env.DB.q("DELETE FROM meta WHERE k='last_sync'");
  const r2 = await sync(env, at(1));
  assert.equal(r2.children.changed, 0); assert.ok(r2.children.unchanged > 0);
  assert.equal(env.DB.q("SELECT first_seen FROM bids WHERE id=?", first.id)[0].first_seen, fs0);
  assert.deepEqual(errors(env), []);
});

test("sync without HIST, and with the bid service not enabled (warn, no error, cursor kept)", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: VARS, hist: false });
  assert.equal((await sync(env, at(1))).notices, 0);
  const env2 = makeEnv({ vars: VARS });
  force(env2, { bid: "not_enabled" });
  const r = await sync(env2, at(1));
  assert.equal(r.skipped, "not_enabled");
  assert.equal(svc(env2, "bid").state, "not_enabled");
  assert.equal(meta(env2, "last_sync"), null, "cursor not advanced");
  assert.deepEqual(errors(env2), []);
});

test("hour 1: awards + open results -> HIST awards (status forward only), nobid/rebid events; no prespec", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: VARS });
  const r = await hourly(env, { now: at(1) });
  assert.deepEqual(r.ran, ["scsbid", "openg"]);
  assert.equal(r.results.scsbid.state, "ok"); assert.equal(r.results.openg.state, "ok");
  assert.equal(count(env.HIST, "awards"), 8);
  assert.equal(count(env.HIST, "awards", "WHERE status='awarded'"), 2, "final winners keep 'awarded' over the open-result row");
  assert.doesNotMatch(JSON.stringify(env.HIST.q("SELECT * FROM awards")), PERSONAL);
  assert.deepEqual(env.DB.q("SELECT type FROM bid_events ORDER BY type").map((x) => x.type), ["nobid", "rebid"]);
  assert.equal(count(env.DB, "prespecs"), 0);
  assert.equal(meta(env, "cur_scsbid"), at(1).toISOString());
  assert.equal(svc(env, "scsbid").state, "ok");
  assert.ok(env.DB.q("SELECT op FROM api_usage WHERE service='scsbid'").length >= 6, "api_usage rows carry the op name");
  const last = JSON.parse(meta(env, "collect_last"));
  assert.equal(last.hour, 1); assert.ok(last.budget_left > 0);
  assert.deepEqual(errors(env), []);
});

test("hour 3: prespecs (files filtered, XSS kept as data for escaping); hour 21: plans, contracts, PC jobs, coverage", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: VARS, files: true });
  const r3 = await hourly(env, { now: at(3) });
  assert.ok(r3.ran.includes("prespec"));
  assert.equal(count(env.DB, "prespecs"), 4);
  for (const p of env.DB.q("SELECT files FROM prespecs")) assert.equal(JSON.parse(p.files).length, 1);
  assert.equal(count(env.DB, "prespecs", "WHERE name LIKE '%<img%'"), 1);
  assert.doesNotMatch(JSON.stringify(env.DB.q("SELECT * FROM prespecs")), /정담당|02-999/);

  // 에이전트가 한 번도 연결되지 않았으면 PC 작업을 넣지 않는다
  let r21 = await hourly(env, { now: at(21) });
  assert.equal(r21.results.jobs.state, "off");
  assert.equal(count(env.DB, "orderplans"), 3);
  assert.equal(count(env.HIST, "contracts"), 3);
  assert.doesNotMatch(JSON.stringify(env.HIST.q("SELECT * FROM contracts")), PERSONAL);
  assert.ok(env.DB.q("SELECT msg FROM logs WHERE msg LIKE '%corpList%'")[0].msg.includes("X|X|X"), "unknown corpList logged as structure only");
  assert.doesNotMatch(JSON.stringify(env.DB.q("SELECT msg FROM logs")), PERSONAL);

  env.DB.q("INSERT INTO agents (id, last_seen) VALUES ('pc1', ?)", at(21).toISOString());
  set(env, "agency_sources", "self,lh");
  env.DB.q("INSERT INTO watches (user_id, type, value, created_at) VALUES (1, 'keyword', '청소', 't')");
  await sync(env, at(20, "2026-12-08"));
  r21 = await hourly(env, { now: at(21) });
  assert.equal(r21.results.jobs.state, "ok");
  const jobs = env.DB.q("SELECT type, payload, dedupe FROM jobs ORDER BY dedupe");
  assert.deepEqual(jobs.map((j) => j.type).sort(), ["collect_agency", "collect_agency", "collect_bidders", "compute_stats", "fetch_attachments"]);
  assert.deepEqual(JSON.parse(jobs.find((j) => j.type === "collect_bidders").payload), { cap: 500, day: "2026-12-08", mode: "daily" });
  assert.deepEqual(JSON.parse(jobs.find((j) => j.type === "compute_stats").payload), { yms: ["2026-12", "2026-11"] });
  // 같은 날 다시 돌려도 작업이 늘지 않는다
  await hourly(env, { now: at(21) });
  assert.equal(count(env.DB, "jobs"), 5);
  assert.match(meta(env, "bidder_coverage"), /최근 30일/);
  assert.deepEqual(errors(env), []);
});

test("a failing collector does not block the others and does not move its cursor; not-enabled warns once a day", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: VARS });
  await hourly(env, { now: at(0) });
  const cur = meta(env, "cur_scsbid");
  force(env, { scsbid: "error", prespec: "not_enabled" });
  const r = await hourly(env, { now: at(3) });
  assert.equal(r.results.scsbid.state, "error"); assert.equal(r.results.openg.state, "error");
  assert.equal(meta(env, "cur_scsbid"), cur, "cursor kept on failure");
  assert.equal(r.results.prespec.state, "not_enabled");
  assert.equal(svc(env, "prespec").state, "not_enabled");
  assert.equal(svc(env, "scsbid").state, "error");
  await hourly(env, { now: at(6) });
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM logs WHERE msg LIKE '%prespec: 활용신청 전%'")[0].n, 1, "one warning per day");
  assert.deepEqual(errors(env), [], "not enabled is not an error");
  // 고쳐지면 커서가 다시 움직인다 (빠진 기간을 받는다)
  force(env, {});
  await hourly(env, { now: at(7) });
  assert.equal(meta(env, "cur_scsbid"), at(7).toISOString());
});

test("other agencies (API sources, recent 2 days): src + id prefix, D2B duplicates skipped, K-water -> HIST contracts, keys required", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: { ...VARS, BIZINFO_KEY: "biz" } });
  set(env, "agency_sources", "lh,d2b,kogas,kwater,bizinfo,self");
  const r = await hourly(env, { now: at(1) });
  for (const s of ["lh", "d2b", "kogas", "kwater", "bizinfo"]) assert.equal(r.results[`agency:${s}`].state, "ok", s);
  assert.equal(r.results["agency:self"].state, "off");
  assert.deepEqual(env.DB.q("SELECT src FROM bids ORDER BY src").map((x) => x.src), ["bizinfo", "d2b", "kogas", "lh"]);
  assert.ok(env.DB.q("SELECT id, src FROM bids").every((b) => b.id.startsWith(`${b.src}:`)));
  assert.equal(env.DB.q("SELECT kind FROM bids WHERE src='bizinfo'")[0].kind, "지원사업");
  assert.equal(count(env.HIST, "contracts", "WHERE id LIKE 'kwater:%'"), 1);
  assert.doesNotMatch(JSON.stringify(env.HIST.q("SELECT * FROM contracts")), PERSONAL);
  assert.ok(meta(env, "agency_fields:lh").includes("bidNum"));
  assert.equal(svc(env, "lh").state, "ok");
  // 꺼진 출처는 받지 않는다. 키가 없으면 '꺼짐' 상태
  const env2 = makeEnv({ vars: { G2B_MOCK: "1" } });
  set(env2, "agency_sources", "lh,bizinfo");
  const r2 = await hourly(env2, { now: at(7) });
  assert.equal(r2.results["agency:lh"].state, "off"); assert.equal(r2.results["agency:bizinfo"].state, "off");
  assert.equal(count(env2.DB, "bids"), 0);
  assert.equal((await hourly(env2, { now: at(2) })).ran.some((x) => x.startsWith("agency:")), false, "only at the agency hours");
});

test("retention slices delete child rows first; raw nulled after 30 days; HIST/HISTB once a day", async () => {
  const env = makeEnv({ vars: VARS });
  const now = new Date("2026-12-08T20:07:00Z");
  env.DB.q("INSERT INTO bids (id,no,ord,kind,name,clse_dt,raw,first_seen,updated_at) VALUES ('old-000','old','000','용역','x','2026-05-01 10:00:00','{}','t','t'), ('mid-000','mid','000','용역','y','2026-10-01 10:00:00','{\"a\":1}','t','t'), ('new-000','new','000','용역','z','2026-12-30 10:00:00','{\"a\":1}','t','t')");
  for (const id of ["old-000", "new-000"]) {
    env.DB.q("INSERT INTO bid_licenses VALUES (?, '1', '1', 'x', '')", id);
    env.DB.q("INSERT INTO bid_regions VALUES (?, '1', '서울', '서울', '')", id);
    env.DB.q("INSERT INTO bid_events (bid_id, type, at) VALUES (?, 'nobid', 't')", id);
  }
  env.DB.q("INSERT INTO bid_events (bid_id, type, at) VALUES ('ghost-000', 'nobid', 't')");
  env.HIST.q("INSERT INTO notices (id,no,kind,name,ntce_dt) VALUES ('n1','n1','용역','x','2020-01-01 00:00:00'), ('n2','n2','용역','y','2026-01-01 00:00:00')");
  env.HISTB.q("INSERT INTO bidders VALUES ('b','000','000',1,'1234567890','x',1,1), ('c','000','000',1,'1234567890','x',1,1)");
  env.HISTB.q("INSERT INTO bidder_coverage VALUES ('b','000','2022-01-01T00:00:00Z'), ('c','000','2026-12-01T00:00:00Z')");
  const r = await runRetention(env, now, { daily: true });
  assert.equal(r.bids, 1);
  assert.deepEqual(env.DB.q("SELECT id FROM bids ORDER BY id").map((x) => x.id), ["mid-000", "new-000"]);
  for (const t of ["bid_licenses", "bid_regions"]) assert.deepEqual(env.DB.q(`SELECT bid_id FROM ${t}`).map((x) => x.bid_id), ["new-000"], t);
  assert.deepEqual(env.DB.q("SELECT bid_id FROM bid_events").map((x) => x.bid_id), ["new-000"], "orphan event swept by the daily pass");
  assert.equal(env.DB.q("SELECT raw FROM bids WHERE id='mid-000'")[0].raw, null);
  assert.notEqual(env.DB.q("SELECT raw FROM bids WHERE id='new-000'")[0].raw, null);
  assert.deepEqual(env.HIST.q("SELECT id FROM notices").map((x) => x.id), ["n2"]);
  assert.deepEqual(env.HISTB.q("SELECT no FROM bidders").map((x) => x.no), ["c"]);
  // 바인딩이 없어도 오류 없이 지나간다
  const env2 = makeEnv({ hist: false, histb: false });
  const r2 = await runRetention(env2, now, { daily: true });
  assert.ok(Object.values(r2).every((v) => typeof v === "number"));
});

test("upsert rules: awards status only moves forward, events keep the first value, unknown columns dropped, attachment URLs rechecked, companies get cid", async () => {
  const env = makeEnv({ vars: VARS });
  const base = { id: "A-000-0-000", no: "A", ord: "000", kind: "용역" };
  await upsert(env, "awards", [{ ...base, status: "awarded", status_raw: "최종낙찰", winner_nm: "x" }]);
  await upsert(env, "awards", [{ ...base, status: "opened", status_raw: "개찰완료", winner_nm: "" }]);
  assert.deepEqual(env.HIST.q("SELECT status, status_raw, winner_nm FROM awards"), [{ status: "awarded", status_raw: "최종낙찰", winner_nm: "x" }]);
  await upsert(env, "awards", [{ ...base, status: "canceled", status_raw: "취소" }]);
  assert.equal(env.HIST.q("SELECT status FROM awards")[0].status, "canceled");
  await upsert(env, "bid_events", [{ bid_id: "A-000", type: "nobid", at: "2026-12-01T00:00:00Z", detail: "" }]);
  await upsert(env, "bid_events", [{ bid_id: "A-000", type: "nobid", at: "2026-12-02T00:00:00Z", detail: "참가자 1인" }]);
  await upsert(env, "bid_events", [{ bid_id: "A-000", type: "nobid", at: "2026-12-03T00:00:00Z", detail: "다른 값" }]);
  assert.deepEqual(env.DB.q("SELECT at, detail FROM bid_events"), [{ at: "2026-12-01T00:00:00Z", detail: "참가자 1인" }]);
  const c = cleanRow("attachments", { bid_id: "B", sno: 1, name: "a", url: "https://10.0.0.1/x", evil: "1", status: "new" });
  assert.equal(c.url, ""); assert.equal(c.status, "blocked"); assert.ok(!("evil" in c));
  assert.equal(cleanRow("bids", { name: "no id" }), null, "rows without a primary key are skipped");
  await upsert(env, "companies", [{ bizno: "1234567890", nm: "(주)x", cid: "ffffffffffffffff", wins: 1 }]);
  const row = env.HIST.q("SELECT cid FROM companies")[0];
  assert.equal(row.cid, await cidOf(env, "1234567890")); assert.notEqual(row.cid, "ffffffffffffffff");
  assert.match(row.cid, /^[0-9a-f]{16}$/);
  const none = await upsert({ DB: env.DB }, "notices", [{ id: "x", no: "x", kind: "용역", name: "x", ntce_dt: "t" }]);
  assert.equal(none.missing, true, "missing binding -> skipped, no throw");
});

test("read helpers for pages: extras, children, events, prespecs, plans, expiring contracts, companies, status", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: VARS });
  await sync(env, at(1));
  await hourly(env, { now: at(21) });
  await hourly(env, { now: at(3, "2026-12-09") });
  const cctv = env.DB.q("SELECT id FROM bids WHERE name LIKE '%CCTV%'")[0].id;
  const x = await R.bidExtras(env, cctv);
  assert.equal(x.regions[0].sido, "부산"); assert.ok(x.attach.length >= 1); assert.equal(typeof x.qual, "object");
  const m = await R.childrenFor(env, [cctv, "nope"]);
  assert.equal(m.get(cctv).regions.length, 1); assert.deepEqual(m.get("nope"), { licenses: [], regions: [] });
  const ev = await R.eventsSince(env, "2026-01-01T00:00:00Z");
  assert.ok(ev.some((e) => e.type === "renotice" && e.name));
  assert.equal((await R.eventsSince(env, "2026-01-01T00:00:00Z", ["bogus"])).length, 0);
  assert.equal((await R.newPrespecs(env, "2026-12-01 00:00:00")).length, count(env.DB, "prespecs"));
  assert.equal((await R.newPrespecs(env, "2026-12-01 00:00:00", 2)).length, 2, "limit");
  assert.equal((await R.newOrderplans(env, "2026-12-01 00:00:00")).length, 3);
  assert.equal((await R.plansBetween(env, "2026-12", "2027-12")).length, 3);
  assert.equal((await R.expiringContracts(env, "2026-01-01", "2026-12-31")).length, 1);
  await upsert(env, "companies", [{ bizno: "1234567890", nm: "(주)테스트상사", wins: 2 }]);
  const cid = env.HIST.q("SELECT cid FROM companies")[0].cid;
  assert.equal((await R.companyByCid(env, cid)).nm, "(주)테스트상사");
  assert.equal(await R.companyByCid(env, "' OR 1=1 --"), null);
  assert.equal((await R.searchCompanies(env, "(주)테")).length, 1);
  assert.equal((await R.searchCompanies(env, "테스트")).length, 1, "substring fallback");
  assert.ok((await R.winsOf(env, "1234567890")).length >= 1);
  assert.equal(await R.bidCountOf(env, "1234567890"), 0);
  const st = await R.collectStatus(env);
  assert.equal(st.services.bid.state, "ok"); assert.ok(st.cursors.cur_plan); assert.ok(st.last.ran.length);
  // HIST 가 없으면 빈 값
  const bare = makeEnv({ hist: false, histb: false });
  assert.deepEqual(await R.expiringContracts(bare, "2026-01-01", "2026-12-31"), []);
  assert.equal(await R.companyByCid(bare, "0123456789abcdef"), null);
  assert.equal(await R.bidCountOf(bare, "1"), null);
  assert.equal(R.SRC_LABEL.g2b, "나라장터");
});

test("collector table is consistent with the spec schedule", () => {
  const byName = Object.fromEntries(COLLECTORS.map((c) => [c.name, c]));
  assert.ok(byName.scsbid.when(5) && byName.openg.when(5));
  assert.ok(byName.prespec.when(3) && !byName.prespec.when(4));
  assert.ok(byName.plan.when(21) && byName.cntrct.when(21) && !byName.plan.when(20));
  assert.ok(memR2());
});

test("hourly bid sync: not-enabled bid service warns once a day, not every hour", async () => {
  _resetRowsPref();
  const env = makeEnv({ vars: VARS });
  force(env, { bid: "not_enabled" });
  const r1 = await sync(env, at(1));
  const r2 = await sync(env, at(2));
  assert.equal(r1.skipped, "not_enabled"); assert.equal(r2.skipped, "not_enabled");
  assert.equal(svc(env, "bid").state, "not_enabled");
  assert.equal(env.DB.q("SELECT COUNT(*) AS n FROM logs WHERE area='sync' AND msg LIKE '%입찰공고 수집 건너뜀%'")[0].n, 1, "one warning per day");
  assert.deepEqual(errors(env), []);
});
