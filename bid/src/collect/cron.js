// [WS1] 매시 크론 수집기 배분 (명세 2.1). index.js 가 매시 7분에 hourly() 를 부른다 (예전 sync() 다음).
// - 입찰공고 자체(bids, 면허·지역, 첨부, 참가자격, 재공고 사건, HIST 공고 이력)는 src/g2b.js 의 sync() 가 받는다 (OWNS_SYNC=false).
// - 여기서는: 낙찰·개찰(매시), 사전규격(3시간마다), 발주계획·계약 + PC 작업 넣기(21시 UTC = 06시 KST),
//   다른 기관 API(6시간마다, 최근 2일), 보관 기간 정리, 멈춘 작업 되돌리기, PC 에이전트 상태 확인.
// - 수집기마다 따로 try/catch. 성공했을 때만 커서(meta cur_*)를 옮긴다. 하나가 실패해도 다른 것은 돈다.
// - 활용신청 전(SERVICE_KEY_IS_NOT_REGISTERED 등)은 오류가 아니라 '신청 전' 상태로 남긴다 (경고는 하루 한 번). /admin 이 meta 'svc:<서비스>' 를 보여 준다.
// - 무료 요금제에서도 돌도록 가볍게: 외부 호출은 실행당 COLLECT_BUDGET 회까지, D1 질의는 묶어서 보낸다.
//   (meta·settings 는 시작할 때 한 번 읽고, 커서·상태·사용량은 끝에 한 번의 batch 로 쓴다)
// 이 파일만 Worker 전용이다. src/collect 밖 모듈(platform·jobs·crypto·monitor·mock)은 hourly() 안에서 동적으로 읽는다.
// PC 에이전트는 src/collect 를 복사해 쓰지만 이 파일의 hourly() 는 부르지 않는다.
import { fetchFamily, callPaged, NotEnabledError, QuotaError, BudgetError, G2BRangeError } from "./g2b-client.js";
import { KIND_LABEL } from "./specs.js";
import { award, openResult, eventOfStatus, prespec, orderplan, contract, bidId, dropDiag } from "./normalize.js";
import { upsert } from "./tables.js";
import { localMeter } from "./quota.js";
import { allowedHosts } from "./urls.js";
import { AGENCY_SPECS, enabledSources, agencyUrl, fieldNames } from "./agency.js";
import { runRetention } from "./retention.js";
import { kwCol } from "./keyword.js";

// index.js 가 쓰는 이름 (바꾸지 않는다)
export const OWNS_SYNC = false;

export const COLLECT_BUDGET = 28;             // 실행당 외부 호출 (예전 sync 몫 18 + IndexNow 2 와 합쳐 50 아래)
const MAX_BACK_MS = 6.9 * 864e5;              // 멈췄다 돌 때 되돌아보는 한도. 날짜로 7일이 넘으면 collectWindow 가 두 번으로 나눠 묻는다
const OVERLAP_MS = 30 * 60e3;                 // 커서보다 30분 앞부터 다시 받는다
const W3 = ["thng", "servc", "cnstwk"];       // Worker 는 외자(frgcpt)를 낙찰·계약에서 받지 않는다 (PC 백필이 받는다)

const kstDay = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const kstYm = (d, add = 0) => { const k = new Date(d.getTime() + 9 * 3600e3); const t = k.getUTCFullYear() * 12 + k.getUTCMonth() + add; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
const kstStr = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const short = (e) => String(e?.message || e).replace(/serviceKey=[^&\s]+/gi, "serviceKey=***").slice(0, 160);

/**
 * G2B 수집기 표. when(hour): 이번 시각(UTC 시)에 돌지. back: 커서가 없을 때 처음 받을 기간. needs: 있어야 하는 바인딩.
 * write(ctx, rowsByKind) → { written, events?, unknown? }
 */
export const COLLECTORS = [
  { name: "scsbid", service: "scsbid", family: "award", kinds: W3, cursor: "cur_scsbid", when: () => true, back: 864e5, needs: "HIST", write: writeAwards },
  { name: "openg", service: "scsbid", family: "openg", kinds: W3, cursor: "cur_openg", when: () => true, back: 864e5, write: writeOpeng },
  { name: "prespec", service: "prespec", family: "list", kinds: ["thng", "servc", "cnstwk", "frgcpt"], cursor: "cur_prespec", when: (h) => h % 3 === 0, back: 2 * 864e5, write: writePrespec },
  { name: "plan", service: "plan", family: "list", kinds: W3, cursor: "cur_plan", when: (h) => h === 21, back: 2 * 864e5, write: writePlan },
  { name: "cntrct", service: "cntrct", family: "list", kinds: W3, cursor: "cur_cntrct", when: (h) => h === 21, back: 2 * 864e5, needs: "HIST", write: writeContracts },
];
// 다른 기관 API 를 받는 시각 (UTC 1·7·13·19시 = KST 10·16·22·04시). 다른 무거운 시각(3의 배수, 21시)과 겹치지 않게
export const AGENCY_HOURS = [1, 7, 13, 19];
export const RETENTION_DAILY_HOUR = 20;
// 활용신청 전(not_enabled)으로 기록된 서비스는 이 시간이 지나야 다시 불러 본다 (매시 헛호출을 하루 한 번으로)
export const NOT_ENABLED_RECHECK_MS = 23 * 3600e3;
/** meta 'svc:<서비스>' 값과 지금 시각 → 이번 실행에서 건너뛸지. 값이 없거나 읽을 수 없으면 건너뛰지 않는다 */
export function skipNotEnabled(raw, now) {
  let s = null;
  try { s = raw ? JSON.parse(raw) : null; } catch {}
  if (!s || s.state !== "not_enabled") return false;
  const at = Date.parse(s.at);
  return Number.isFinite(at) && now.getTime() - at >= 0 && now.getTime() - at < NOT_ENABLED_RECHECK_MS;
}

const has = (env, name) => !!(env?.[name] && typeof env[name].prepare === "function");

// ---------------------------------------------------------------- 기록 함수
async function writeAwards(ctx, byKind) {
  let written = 0;
  for (const [kind, items] of byKind) written += (await upsert(ctx.env, "awards", items.map((it) => dropDiag(award(it, kind, ctx.now))), { now: ctx.now })).written;
  return { written };
}
async function writeOpeng(ctx, byKind) {
  const awards = [], events = [], unknown = new Set();
  for (const [kind, items] of byKind) for (const it of items) {
    const a = openResult(it, kind, ctx.now);
    awards.push(a);
    if (a.status === "unknown" && a.status_raw) unknown.add(a.status_raw);
    const ev = eventOfStatus(a.status);
    if (ev) events.push({ bid_id: bidId(a.no, a.ord), type: ev, at: ctx.now.toISOString(), ref: String(it?.rbidNo ?? it?.rbidNtceNo ?? "").slice(0, 10), detail: "" });
  }
  let written = 0;
  if (has(ctx.env, "HIST")) written = (await upsert(ctx.env, "awards", awards, { now: ctx.now })).written;
  if (events.length) await upsert(ctx.env, "bid_events", events, { now: ctx.now });
  for (const u of unknown) ctx.unknownStatus.add(u);
  return { written, events: events.length, hist: has(ctx.env, "HIST") };
}
async function writePrespec(ctx, byKind) {
  const rows = [];
  for (const [kind, items] of byKind) for (const it of items) {
    const r = prespec(it, kind, { hosts: ctx.hosts, nowKst: kstStr(ctx.now) });
    ctx.rejected += r._rejected || 0;
    if (r.id) rows.push(dropDiag(r));
  }
  return { written: (await upsert(ctx.env, "prespecs", rows, { hosts: ctx.hosts, now: ctx.now })).written };
}
async function writePlan(ctx, byKind) {
  const rows = [];
  for (const [kind, items] of byKind) for (const it of items) { const r = orderplan(it, kind, { nowKst: kstStr(ctx.now) }); if (r.id && !r.id.startsWith("-")) rows.push(dropDiag(r)); }
  return { written: (await upsert(ctx.env, "orderplans", rows, { now: ctx.now })).written };
}
async function writeContracts(ctx, byKind) {
  const rows = [], shapes = new Set();
  for (const [kind, items] of byKind) for (const it of items) {
    const r = contract(it, kind, ctx.now);
    // corpList 를 못 읽었으면 값 없이 구조만 남긴다 (예: [X^X^X]) [verify]
    if (!r._corpOk && r._corpShape) shapes.add(r._corpShape);
    if (r.id) rows.push(dropDiag(r));
  }
  if (shapes.size) await ctx.warnOnce("corplist_shape", "collect", `계약 corpList 형식을 읽지 못함 (구조만): ${[...shapes].slice(0, 3).join(" | ")}`);
  return { written: (await upsert(ctx.env, "contracts", rows, { now: ctx.now })).written };
}

// ---------------------------------------------------------------- 오류 → 상태
function stateOf(e) {
  if (e instanceof NotEnabledError) return "not_enabled";
  if (e instanceof QuotaError) return "quota";
  if (e instanceof BudgetError) return "budget";
  return "error";
}
// 한 서비스에 여러 수집기가 있으면 가장 나쁜 상태를 보인다
const STATE_RANK = { ok: 0, off: 1, budget: 2, quota: 3, error: 4, not_enabled: 5 };

/** G2B 수집기 하나: 기간을 정해 kind 마다 받고, 다 받은 뒤 기록한다. 기간 오류(07)면 1일 창으로 한 번 더 */
async function runCollector(ctx, c) {
  const { env, now } = ctx;
  if (c.needs && !has(env, c.needs)) return { state: "off", detail: `${c.needs} 바인딩 없음` };
  const cur = ctx.meta[c.cursor];
  const curT = cur ? Date.parse(cur) : NaN;
  const from = new Date(Number.isFinite(curT) ? Math.max(curT - OVERLAP_MS, now.getTime() - MAX_BACK_MS) : now.getTime() - c.back);
  const byKind = [];
  let calls = 0;
  for (const kind of c.kinds) {
    const base = { env, service: c.service, family: c.family, kind, from, to: now, fetchImpl: ctx.fetchImpl, meter: ctx.meter.meter, budget: ctx.budget, log: ctx.log };
    const before = ctx.budget.left;
    let r;
    try { r = await fetchFamily(base); }
    catch (e) {
      if (!(e instanceof G2BRangeError)) throw e;
      await ctx.log("warn", `${c.name}: 조회 기간 오류 → 1일 창으로 다시 받음`);
      r = await fetchFamily({ ...base, maxDays: 1 });
    }
    calls += before - ctx.budget.left;
    byKind.push([KIND_LABEL[kind], r.items]);
  }
  const w = await c.write(ctx, byKind);
  ctx.cursors[c.cursor] = now.toISOString();
  return { state: "ok", n: byKind.reduce((s, [, x]) => s + x.length, 0), calls, ...w };
}

// ---------------------------------------------------------------- 다른 기관 (최근 2일, API 가 있는 출처만)
async function runAgency(ctx, src) {
  const { env, now, d } = ctx;
  const spec = AGENCY_SPECS[src];
  if (!spec?.worker) return { state: "off", detail: "PC 작업(collect_agency)으로만 받습니다" };
  if (spec.db === "HIST" && !has(env, "HIST")) return { state: "off", detail: "HIST 바인딩 없음" };
  const own = await d.secretOrEnv(env, spec.key);
  const key = own || (spec.keyRequired ? null : env.G2B_SERVICE_KEY || null);
  if (!key) return { state: "off", detail: `${spec.key} 없음` };
  const from = new Date(now.getTime() - 2 * 864e5);
  const r = await callPaged({
    env, service: src, op: "", base: agencyUrl(src, ctx.settings[`agency_url_${src}`]), key, keyParam: spec.keyParam,
    noPaging: !!spec.noPaging, noType: !!spec.noType, params: spec.params(from, now), fetchImpl: ctx.fetchImpl, meter: ctx.meter.meter, budget: ctx.budget, log: ctx.log,
    maxPages: 5,
  });
  const rows = r.items.map((it) => { try { return spec.norm(it, now); } catch { return null; } }).filter(Boolean);
  // 처음 보는 응답 모양: 키 이름만 남긴다 (값 없이). 필드 이름 후보가 맞는지 확인할 때 쓴다 [verify]
  const names = fieldNames(r.items).join(",");
  if (names && ctx.meta[`agency_fields:${src}`] !== names) ctx.metaOut[`agency_fields:${src}`] = names;
  const w = await upsert(env, spec.table, rows, { now, hosts: ctx.hosts });
  return { state: "ok", n: r.items.length, written: w.written, skipped: r.items.length - rows.length };
}

// ---------------------------------------------------------------- 하루 한 번 PC 작업 넣기 (21시 UTC)
/** 작업 여러 개를 한 번의 batch 로 넣는다 (dedupe 가 같으면 넣지 않는다). jobs = [{type, payload, dedupe, priority}] → 새로 넣은 수 */
async function enqueueMany(env, d, list, now) {
  const stmts = [];
  for (const j of list) {
    const v = d.jobs.validatePayload(j.type, j.payload);
    if (!v.ok) { await d.logEvent(env, "warn", "collect", `작업을 넣지 않음 (${j.type}): ${v.error}`); continue; }
    stmts.push(env.DB.prepare(`INSERT INTO jobs (id, type, status, priority, payload, dedupe, attempts, max_attempts, run_after, created_at)
      VALUES (?1, ?2, 'queued', ?3, ?4, ?5, 0, 3, ?6, ?6) ON CONFLICT(dedupe) DO NOTHING`).bind(d.jobs.newJobId(), j.type, j.priority ?? 5, JSON.stringify(v.payload), j.dedupe, now.toISOString()));
  }
  if (!stmts.length) return 0;
  let n = 0;
  for (const r of await env.DB.batch(stmts)) n += r?.meta?.changes || 0;
  return n;
}

export async function dailyJobs(ctx) {
  const { env, now, d, settings } = ctx;
  const agents = await env.DB.prepare("SELECT COUNT(*) AS n FROM agents").first().catch(() => null);
  if (!agents?.n) return { state: "off", detail: "PC 에이전트가 아직 연결된 적 없음" };
  const on = (f) => settings[`feat_${f}`] !== "0";
  const day = kstDay(new Date(now.getTime() - 864e5));
  const list = [];
  if (has(env, "HISTB") && on("bidders")) {
    const cap = Math.max(1, Math.min(100000, Math.floor(Number(settings.quota_scsbid_OpengCompt) || 500)));
    list.push({ type: "collect_bidders", payload: { day, cap, mode: "daily" }, dedupe: `collect_bidders:${day}`, priority: 4 });
  }
  if (on("agency")) for (const src of ctx.sources) {
    if (src === "bizinfo" && !on("bizinfo")) continue;
    list.push({ type: "collect_agency", payload: { source: src, day }, dedupe: `collect_agency:${src}:${day}`, priority: 4 });
  }
  if (has(env, "HIST") && on("stats")) list.push({ type: "compute_stats", payload: { yms: [kstYm(now), kstYm(now, -1)] }, dedupe: `compute_stats:${day}`, priority: 3 });
  // 첨부 내려받기: 관심 키워드에 맞는 어제 새 공고만, 하루 50건까지
  let att = 0;
  if (env.FILES && typeof env.FILES.get === "function" && on("attachments")) {
    try {
      const { results: kws } = await env.DB.prepare("SELECT DISTINCT value FROM watches WHERE type IN ('keyword','kw') AND value <> '' LIMIT 20").all();
      if (kws.length) {
        const like = kws.map((k) => `${kwCol("name", k.value)} LIKE ?`).join(" OR ");
        const { results } = await env.DB.prepare(`SELECT id FROM bids WHERE first_seen >= ? AND attach IS NOT NULL AND src = 'g2b' AND (${like}) ORDER BY first_seen DESC LIMIT 50`)
          .bind(`${day} 00:00:00`, ...kws.map((k) => `%${String(k.value).replace(/[%_]/g, "")}%`)).all();
        for (const r of results) if (/^[A-Za-z0-9:_-]{1,64}$/.test(r.id)) { list.push({ type: "fetch_attachments", payload: { bid_id: r.id }, dedupe: `att:${r.id}`, priority: 3 }); att++; }
      }
    } catch (e) { await ctx.log("warn", `첨부 대상 고르기 실패: ${short(e)}`); }
  }
  const created = await enqueueMany(env, d, list, now);
  return { state: "ok", n: list.length, created, attachments: att };
}

// 투찰업체 수집 범위 (최근 30일 개찰 중 bidder_coverage 에 있는 비율). /admin 과 업체 페이지의 '부분 집계' 표시에 쓴다
async function coverage(ctx) {
  const { env, now } = ctx;
  if (!has(env, "HIST") || !has(env, "HISTB")) return null;
  const since = new Date(now.getTime() - 30 * 864e5);
  const a = await env.HIST.prepare("SELECT COUNT(DISTINCT no || '-' || ord) AS n FROM awards WHERE openg_dt >= ?").bind(kstStr(since)).first();
  const b = await env.HISTB.prepare("SELECT COUNT(*) AS n FROM bidder_coverage WHERE at >= ?").bind(since.toISOString()).first();
  const total = Number(a?.n || 0), got = Number(b?.n || 0);
  const pct = total ? Math.min(100, Math.round((got / total) * 1000) / 10) : 0;
  return { total, got, pct, text: `최근 30일 개찰 ${total.toLocaleString("ko-KR")}건 중 ${got.toLocaleString("ko-KR")}건 (${pct}%)` };
}

// ---------------------------------------------------------------- Worker 전용 의존성
async function loadDeps() {
  const [platform, jobs, crypto, monitor, mock, summaries] = await Promise.all([
    import("../platform.js"), import("../jobs.js"), import("../crypto.js"), import("../monitor.js"), import("../mock.js"), import("../summaries.js"),
  ]);
  return {
    warnOncePerDay: platform.warnOncePerDay, logEvent: monitor.logEvent, secretOrEnv: crypto.secretOrEnv,
    jobs: { validatePayload: jobs.validatePayload, newJobId: jobs.newJobId, requeueStale: jobs.requeueStale, checkAgentHealth: jobs.checkAgentHealth },
    mockFetcher: mock.mockFetcher, expireStmts: summaries.expireStmts,
  };
}

const META_KEYS = ["mock_force", "mock_now", "status_values_seen", "rows_written_month", "rows_written_ym", ...COLLECTORS.map((c) => c.cursor), ...[...new Set(COLLECTORS.map((c) => `svc:${c.service}`))], ...Object.keys(AGENCY_SPECS).map((s) => `agency_fields:${s}`)];
const SETTING_KEYS = ["agency_sources", "attach_hosts_extra", "quota_scsbid_OpengCompt", "retain_days", ...["bidders", "agency", "bizinfo", "stats", "attachments", "prespec", "orderplan"].map((f) => `feat_${f}`), ...Object.keys(AGENCY_SPECS).map((s) => `agency_url_${s}`)];

async function readKv(env, table, keys) {
  const out = {};
  try {
    const { results } = await env.DB.prepare(`SELECT k, v FROM ${table} WHERE k IN (${keys.map(() => "?").join(",")})`).bind(...keys).all();
    for (const r of results) out[r.k] = r.v;
  } catch {}
  return out;
}

/**
 * 매시 실행. opts = { origin, now: Date, cron, deps?(시험용), hour?(시험용) }
 * → { ran: [이름], results: { 이름: { state, n, written, detail } }, budget_left }
 */
export async function hourly(env, opts = {}) {
  const d = opts.deps || (await loadDeps());
  const [meta, settings] = await Promise.all([readKv(env, "meta", META_KEYS), readKv(env, "settings", SETTING_KEYS)]);
  // 목 모드(내 PC 시험)에서만: meta 'mock_now' 로 실행 시각을 정한다 (wrangler 의 /__scheduled?time= 이 전달되지 않을 때가 있어서)
  const fake = env.G2B_MOCK === "1" && meta.mock_now ? new Date(meta.mock_now) : null;
  const now = fake && !Number.isNaN(fake.getTime()) ? fake
    : opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date();
  const hour = Number.isInteger(opts.hour) ? opts.hour : now.getUTCHours();
  let force = {};
  try { force = meta.mock_force ? JSON.parse(meta.mock_force) : {}; } catch {}
  const sources = enabledSources(settings.agency_sources);
  const warned = new Set();
  const ctx = {
    env, now, d, meta, settings, sources,
    hosts: allowedHosts(sources, settings.attach_hosts_extra),
    fetchImpl: opts.fetchImpl || (env.G2B_MOCK === "1" ? d.mockFetcher(force) : (u, i) => fetch(u, i)),
    meter: localMeter(env, now), budget: { left: COLLECT_BUDGET },
    cursors: {}, metaOut: {}, rejected: 0, unknownStatus: new Set(),
    log: (lv, m) => d.logEvent(env, lv, "collect", m),
    warnOnce: (k, area, m) => (warned.has(k) ? false : (warned.add(k), d.warnOncePerDay(env, k, area, m))),
  };
  const ran = [], results = {}, svc = {};
  const mark = (service, r) => {
    const prev = svc[service];
    if (!prev || STATE_RANK[r.state] > STATE_RANK[prev.state]) svc[service] = { state: r.state, detail: r.detail || (r.n != null ? `${r.n}건` : "") };
  };

  // 1) 조달청 수집기. 활용신청 전으로 기록된 서비스는 하루 한 번만 다시 확인한다 (상태·확인 시각은 그대로 둔다)
  const waiting = new Set([...new Set(COLLECTORS.map((c) => c.service))].filter((s) => skipNotEnabled(meta[`svc:${s}`], now)));
  for (const c of COLLECTORS) {
    if (!c.when(hour)) continue;
    if (waiting.has(c.service)) { results[c.name] = { state: "not_enabled", skipped: true, detail: "활용신청 전: 하루 한 번만 다시 확인" }; continue; }
    ran.push(c.name);
    let r;
    try { r = await runCollector(ctx, c); }
    catch (e) {
      r = { state: stateOf(e), detail: short(e) };
      if (r.state === "error") await ctx.log("warn", `${c.name} 수집 실패: ${r.detail}`);
    }
    results[c.name] = r;
    mark(c.service, r);
  }

  // 2) 다른 기관 (켜진 출처만)
  if (AGENCY_HOURS.includes(hour) && settings.feat_agency !== "0") {
    for (const src of sources) {
      if (src === "bizinfo" && settings.feat_bizinfo === "0") continue;
      const name = `agency:${src}`;
      ran.push(name);
      let r;
      try { r = await runAgency(ctx, src); }
      catch (e) {
        r = { state: stateOf(e), detail: short(e) };
        if (r.state === "error") await ctx.log("warn", `${src} 수집 실패: ${r.detail}`);
      }
      results[name] = r;
      mark(src, r);
    }
  }

  // 3) 하루 한 번: PC 작업 넣기, 투찰업체 수집 범위
  if (hour === 21) {
    ran.push("jobs");
    try { results.jobs = await dailyJobs(ctx); } catch (e) { results.jobs = { state: "error", detail: short(e) }; await ctx.log("warn", `PC 작업 넣기 실패: ${short(e)}`); }
    try { const cv = await coverage(ctx); if (cv) ctx.metaOut.bidder_coverage = cv.text; } catch {}
  }

  // 4) 커서·상태·사용량을 한 번에 쓴다
  const at = now.toISOString(), stmts = [];
  const put = (k, v) => stmts.push(env.DB.prepare("INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v=?2").bind(k, String(v)));
  for (const [k, v] of Object.entries(ctx.cursors)) put(k, v);
  for (const [k, v] of Object.entries(ctx.metaOut)) put(k, v);
  for (const [s, v] of Object.entries(svc)) if (v.state !== "budget") put(`svc:${s}`, JSON.stringify({ state: v.state, detail: String(v.detail || "").slice(0, 200), at }));
  if (ctx.unknownStatus.size) {
    const seen = new Set(String(meta.status_values_seen || "").split("\n").filter(Boolean));
    for (const u of ctx.unknownStatus) seen.add(u.slice(0, 40));
    put("status_values_seen", [...seen].slice(-50).join("\n"));
  }
  if (ctx.rejected) stmts.push(env.DB.prepare("INSERT INTO meta (k,v) VALUES ('attach_rejected',?1) ON CONFLICT(k) DO UPDATE SET v=CAST(COALESCE(meta.v,'0') AS INTEGER)+?1").bind(ctx.rejected));
  const written = Object.values(results).reduce((s, r) => s + (Number(r?.written) || 0), 0);
  if (written) {
    const ym = kstYm(now);
    const base = meta.rows_written_ym === ym ? Number(meta.rows_written_month) || 0 : 0;
    put("rows_written_month", base + written);
    put("rows_written_ym", ym);
  }
  const last = JSON.stringify({ at, hour, ran, budget_left: ctx.budget.left, results });
  put("collect_last", last.length <= 4000 ? last : JSON.stringify({ at, hour, ran, budget_left: ctx.budget.left }));
  try { await env.DB.batch(stmts); } catch (e) { await ctx.log("warn", `수집 상태 기록 실패: ${short(e)}`); }
  await ctx.meter.flush();
  for (const [s, v] of Object.entries(svc)) if (v.state === "not_enabled") await ctx.warnOnce(`svc:${s}`, "collect", `${s}: 활용신청 전이라 수집하지 않았습니다 (${String(v.detail).slice(0, 80)})`);

  // 5) 정리·작업 큐·에이전트 상태 (각각 따로)
  try { results.retention = await runRetention(env, now, { daily: hour === RETENTION_DAILY_HOUR, retainDays: settings.retain_days, extra: d.expireStmts?.(now) || [] }); } catch (e) { results.retention = { error: short(e) }; }
  try { results.requeue = await d.jobs.requeueStale(env, now); } catch (e) { results.requeue = { error: short(e) }; }
  try { const h = await d.jobs.checkAgentHealth(env, now); results.agent = { state: h.state, queued: h.queued }; } catch (e) { results.agent = { error: short(e) }; }
  return { ran, results, budget_left: ctx.budget.left };
}
