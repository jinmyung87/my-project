// [WS1] 수집 E2E: wrangler dev --test-scheduled 에 시각을 정해 크론을 부르고(/__scheduled?cron=..&time=ms), 내 PC D1 세 개를 확인한다.
//   BASE     서버 주소 (기본 http://127.0.0.1:8788)
//   PERSIST  wrangler dev 의 --persist-to 경로
// 목 응답(G2B_MOCK=1)만 쓴다. meta 'mock_force' 로 오류·신청 전 상태를 흉내 내고, 'mock_now' 로 수집 시각을 정한다
// (/__scheduled?time= 값이 Worker 에 닿지 않는 wrangler 판이 있어서. mock_now 는 G2B_MOCK=1 일 때만 읽는다).
import { execSync } from "node:child_process";

const BASE = process.env.BASE || "http://127.0.0.1:8788";
const PERSIST = process.env.PERSIST ? ` --persist-to "${process.env.PERSIST}"` : "";
let passed = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL:", m); if (!process.env.KEEP) process.exit(1); process.exitCode = 1; return; } passed++; console.log("ok -", m); };
const sqlOn = (db, q) => {
  for (let i = 0; ; i++) {
    try { return JSON.parse(execSync(`node node_modules/wrangler/bin/wrangler.js d1 execute ${db} --local --json${PERSIST} --command "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 90000 }))[0].results; }
    catch (e) { if (i >= 2) throw e; execSync("node -e \"setTimeout(()=>{},3000)\""); }
  }
};
const sql = (q) => sqlOn("bid-alert", q), hist = (q) => sqlOn("bid-hist", q), histb = (q) => sqlOn("bid-hist-bidders", q);
const n = (rows) => Number(rows[0]?.n ?? 0);
const meta = (k) => sql(`SELECT v FROM meta WHERE k='${k}'`)[0]?.v ?? null;
const svc = (s) => JSON.parse(meta(`svc:${s}`) || "null");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const day0 = new Date(); day0.setUTCHours(0, 0, 0, 0);
const at = (h) => new Date(day0.getTime() + h * 3600e3 + 7 * 60e3);
// 크론을 부르고, 수집 결과(collect_last)가 그 시각으로 바뀔 때까지 기다린다
async function hourly(h) {
  const t = at(h);
  sql(`INSERT INTO meta (k, v) VALUES ('mock_now', '${t.toISOString()}') ON CONFLICT(k) DO UPDATE SET v=excluded.v`);
  const r = await fetch(`${BASE}/__scheduled?cron=${encodeURIComponent("7 * * * *")}&time=${t.getTime()}`);
  if (!r.ok) throw new Error(`__scheduled ${r.status}`);
  for (let i = 0; i < 20; i++) {
    const last = JSON.parse(meta("collect_last") || "null");
    if (last && last.at === t.toISOString()) return last;
    await sleep(1000);
  }
  throw new Error(`hourly ${h}: collect_last not updated`);
}
const force = (o) => sql(`INSERT INTO meta (k, v) VALUES ('mock_force', '${JSON.stringify(o)}') ON CONFLICT(k) DO UPDATE SET v=excluded.v`);

// 처음 상태: 앞선 E2E 가 남긴 수집 흔적을 지운다 (공고는 그대로). 기능 스위치(feat_*)·한도는 기본값으로 두고, 끝나면 되돌린다
const savedSettings = sql("SELECT k, v FROM settings WHERE k LIKE 'feat!_%' ESCAPE '!' OR k LIKE 'quota!_%' ESCAPE '!'");
sql("DELETE FROM settings WHERE k LIKE 'feat!_%' ESCAPE '!' OR k LIKE 'quota!_%' ESCAPE '!'");
sql("DELETE FROM meta WHERE k LIKE 'cur!_%' ESCAPE '!' OR k LIKE 'svc:%' OR k LIKE 'agency_fields:%' OR k LIKE 'warned:svc:%' OR k IN ('mock_force','mock_now','collect_last','bidder_coverage','status_values_seen'); DELETE FROM prespecs; DELETE FROM orderplans; DELETE FROM bid_events; DELETE FROM jobs; DELETE FROM agents; DELETE FROM api_usage; DELETE FROM bids WHERE src <> 'g2b'; DELETE FROM settings WHERE k='agency_sources'; DELETE FROM logs WHERE area='collect';");
hist("DELETE FROM awards; DELETE FROM contracts; DELETE FROM notices;");

// 1) 1시(UTC): 개찰·낙찰 → HIST awards, 유찰·재입찰 사건. 사전규격은 3시간마다라 아직 없음
let last = await hourly(1);
ok(last.ran.includes("scsbid") && last.ran.includes("openg") && !last.ran.includes("prespec"), "hour 1 runs awards and open results only (no agency source enabled yet)");
ok(n(hist("SELECT COUNT(*) AS n FROM awards")) > 0 && n(hist("SELECT COUNT(*) AS n FROM awards WHERE status='awarded'")) > 0, "HIST awards written, final winners marked awarded");
ok(n(sql("SELECT COUNT(*) AS n FROM bid_events WHERE type IN ('nobid','rebid')")) >= 2, "nobid / rebid events recorded");
ok(svc("scsbid")?.state === "ok" && meta("cur_scsbid") === at(1).toISOString(), "svc:scsbid ok, cursor at the run time");
ok(n(sql("SELECT COUNT(*) AS n FROM api_usage WHERE service='scsbid' AND op <> '*'")) > 0, "api_usage rows per op");
ok(n(sql("SELECT COUNT(*) AS n FROM prespecs")) === 0, "no prespecs at hour 1");
ok(n(sql("SELECT COUNT(*) AS n FROM logs WHERE level='error' AND area IN ('collect','sync')")) === 0, "no collect errors");

// 2) 3시: 사전규격 4종
last = await hourly(3);
ok(last.ran.includes("prespec"), "hour 3 adds prespecs");
ok(n(sql("SELECT COUNT(*) AS n FROM prespecs")) === 4 && meta("cur_prespec") === at(3).toISOString(), "4 prespecs (one per kind), cursor moved");
ok(n(sql("SELECT COUNT(*) AS n FROM prespecs WHERE files LIKE '%10.0.0%' OR files LIKE '%javascript:%'")) === 0, "prespec file URLs filtered");

// 3) 7시: 다른 기관 (켠 출처만, 키는 G2B_SERVICE_KEY 로 대신)
sql("INSERT INTO settings (k, v, updated_at) VALUES ('agency_sources', 'lh,kogas', 't') ON CONFLICT(k) DO UPDATE SET v=excluded.v");
last = await hourly(7);
ok(last.ran.includes("agency:lh") && last.ran.includes("agency:kogas"), "agency collectors run at hour 7");
ok(n(sql("SELECT COUNT(*) AS n FROM bids WHERE src='lh' AND id LIKE 'lh:%'")) > 0 && n(sql("SELECT COUNT(*) AS n FROM bids WHERE src='kogas'")) > 0, "agency bids stored with src and id prefix");
ok(n(sql("SELECT COUNT(*) AS n FROM bids WHERE src='d2b'")) === 0, "sources not enabled are not fetched");
ok(svc("lh")?.state === "ok", "svc:lh ok");

// 4) 실패: 개찰 API 오류는 다른 수집을 막지 않고, 커서를 움직이지 않는다. 신청 전은 오류가 아니다
const cur = meta("cur_scsbid");
force({ scsbid: "error", prespec: "not_enabled" });
last = await hourly(9);
ok(meta("cur_scsbid") === cur && last.ran.includes("prespec"), "failing collector keeps its cursor");
ok(svc("scsbid")?.state === "error" && svc("prespec")?.state === "not_enabled", "svc status: error / not_enabled");
await hourly(12);
ok(n(sql("SELECT COUNT(*) AS n FROM logs WHERE level='warn' AND msg LIKE '%prespec%활용신청 전%'")) === 1, "not-enabled warning once a day");
force({});
await hourly(13);
ok(meta("cur_scsbid") === at(13).toISOString() && svc("scsbid")?.state === "ok", "after recovery the cursor moves again");

// 5) 21시: 발주계획·계약 + PC 작업 (에이전트가 연결된 적이 있을 때만)
last = await hourly(21);
ok((last.results?.jobs?.state ?? "off") === "off" && n(sql("SELECT COUNT(*) AS n FROM jobs")) === 0, "no PC jobs before an agent has connected");
ok(n(sql("SELECT COUNT(*) AS n FROM orderplans")) === 3 && n(hist("SELECT COUNT(*) AS n FROM contracts")) >= 3, "hour 21: orderplans and HIST contracts");
ok(!/김대표|홍길동|kim@example/.test(JSON.stringify(hist("SELECT * FROM contracts"))), "no personal data in contracts");
sql(`INSERT INTO agents (id, last_seen) VALUES ('e2e-pc', '${new Date().toISOString()}')`);
sql("DELETE FROM meta WHERE k='cur_plan' OR k='cur_cntrct'");
last = await hourly(21);
const types = sql("SELECT type FROM jobs ORDER BY type").map((r) => r.type);
ok(types.includes("compute_stats") && types.includes("collect_agency") && types.includes("collect_bidders"), `PC jobs queued: ${[...new Set(types)].join(",")}`);
ok(JSON.parse(sql("SELECT payload FROM jobs WHERE type='compute_stats'")[0].payload).yms.length === 2, "compute_stats payload: this and last month");
await hourly(21);
ok(sql("SELECT COUNT(*) AS n FROM jobs")[0].n === types.length, "same day again: no duplicate jobs");
ok(n(histb("SELECT COUNT(*) AS n FROM bidder_coverage")) >= 0 && typeof meta("bidder_coverage") === "string", "bidder coverage text written");

// 6) 22시(UTC) 크론: 메일·정리만, WS1 수집기는 돌지 않는다
const before = meta("collect_last");
await fetch(`${BASE}/__scheduled?cron=${encodeURIComponent("0 22 * * *")}&time=${at(22).getTime()}`);
await sleep(3000);
ok(meta("collect_last") === before, "the 22:00 run leaves the collectors alone");

// 7) 화면은 그대로 뜬다 (새 출처 공고가 있어도)
const home = await fetch(BASE + "/");
ok(home.status === 200 && !(await home.text()).includes("<img src=x"), "home page still 200, no raw XSS sample");

// 뒷정리: 다른 E2E 가 기대하는 상태로
sql("DELETE FROM agents WHERE id='e2e-pc'; DELETE FROM jobs; DELETE FROM bids WHERE src <> 'g2b'; DELETE FROM settings WHERE k='agency_sources'; DELETE FROM meta WHERE k IN ('mock_force','mock_now');");
const q = (x) => `'${String(x).replace(/'/g, "''")}'`;
if (savedSettings.length) sql(`INSERT INTO settings (k, v, updated_at) VALUES ${savedSettings.map((r) => `(${q(r.k)}, ${q(r.v)}, 't')`).join(", ")} ON CONFLICT(k) DO UPDATE SET v=excluded.v`);
console.log(`DATA E2E PASSED (${passed} checks)`);
