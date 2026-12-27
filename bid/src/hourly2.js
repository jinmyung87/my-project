// [기초금액] 매시 25분 크론: 나라장터의 기초금액·예비가격 범위(물품·용역·공사)와 공사 A값을 받아 이미 있는 공고 행에 채운다.
// 매시 7분 크론(공고 수집)과 나눈 까닭: 무료 요금제는 실행 한 번에 외부 호출 50·D1 질의 50·CPU 10ms 까지라 한 실행에 다 넣지 않는다.
//   이 실행이 쓰는 몫: 외부 호출 BASIS_CALLS 까지, D1 질의 7번 안팎(batch 는 1번), 읽는 행 BASIS_MAX_ROWS 안팎. 남는 몫은 바로 이어서 하는 바로 알림 발송(src/push-send.js)이 쓴다.
// - 오퍼레이션마다 자기 위치(meta 'basis_state')를 갖는다. 한 번에 못 받으면 다음 시각에 그 쪽부터 이어받고, 다 받았을 때만 커서를 옮긴다.
// - 기초금액은 입력일시로 묻는다: 지난번 끝보다 3시간 앞부터 (첫 실행은 오늘까지 7일).
// - A값은 공고게시일시로만 물을 수 있는데 금액은 공고가 올라온 며칠 뒤에 적힐 수 있다: 3시간마다 최근 26시간, 12시간마다 오늘까지 7일, 이틀에 한 번 그 앞 7일을 다시 본다.
//   (게시 뒤 두 주가 지나 적힌 A값은 받지 못한다. 그때는 화면이 예전처럼 직접 넣는 칸을 보여 준다)
// - 기간은 달력 날짜로 7일을 넘기지 않는다 (specs.js windowEnd). 그래도 '범위 초과'(07)로 거절되면 100건씩 → 하루씩으로 줄여 다시 묻고, 통한 조건을 그 오퍼레이션의 위치(lim)에 적어 둔다.
// - 공고 행이 아직 없는 기초금액은 meta 'basis_pend' 에 최대 PEND_MAX 건, 7일까지 두었다가 다음 실행에서 다시 맞춘다.
// - 상태는 오퍼레이션별로 meta 'svc:basis_*' 에 남아 /admin 의 '수집 서비스' 표에 보인다.
import { callPage, NotEnabledError, QuotaError, BudgetError, G2BError, G2BRangeError } from "./collect/g2b-client.js";
import { opName, windowParams, windowEnd, windowStart, dateSpan } from "./collect/specs.js";
import { localMeter } from "./collect/quota.js";
import { fieldNames } from "./collect/agency.js";
import { skipNotEnabled } from "./collect/cron.js";
import { shapeOk, basisOf, avalOf, mergeBasis, mixBasis, mergeAval, BASIS_SQL, AVAL_SQL, MISSING_SQL } from "./collect/basis.js";
import { fetchImplFor } from "./g2b.js";
import { warnOncePerDay } from "./platform.js";
import { logEvent } from "./monitor.js";
import { redact } from "./util.js";
import { sendPushes } from "./push-send.js";

// wrangler.toml 의 크론 식과 글자까지 같아야 한다 (event.cron 은 설정에 적은 식 그대로 온다)
export const HOURLY2_CRON = "25 * * * *";
// 행 수는 CPU 몫 때문에 작게 잡았다: 내 PC 에서 재면 1,500행에 약 18ms, 600행에 약 8ms 가 든다. 밀린 자료(첫 실행의 7일치)는 여러 시각에 나눠 받는다
export const BASIS_CALLS = 10, BASIS_PAGE = 300, BASIS_MAX_ROWS = 600, PEND_MAX = 400;
export const BASIS_OPS = [
  { k: "thng", family: "basis", kind: "thng" }, { k: "servc", family: "basis", kind: "servc" }, { k: "cnstwk", family: "basis", kind: "cnstwk" },
  { k: "a", family: "aval", kind: null },
];
const H = 3600e3, D = 864e5, EASY_ROWS = 100, EASE_KEEP = 7 * D, REFUSED = 3, OVERLAP = 3 * H, PEND_KEEP = 7 * D;
const META_KEYS = ["mock_now", "basis_state", "basis_pend", ...BASIS_OPS.flatMap((o) => [`svc:basis_${o.k}`, `basis_fields:${o.k}`])];
const VARIANTS = ["02", "current"];
let chosen = null; // G2B_API_VERSION 이 비어 있을 때, 키가 통한 쪽을 기억한다 (g2b.js 와 같은 방식)
const short = (e) => String(e?.message || e).replace(/serviceKey=[^&\s]+/gi, "serviceKey=***").slice(0, 160);
const obj = (s) => { try { const o = JSON.parse(s); return o && typeof o === "object" ? o : null; } catch { return null; } };
const ms = (s) => { const t = Date.parse(s || ""); return Number.isFinite(t) ? t : 0; };

/** 다음에 받을 기간 → { from, to, mark } (ISO). mark: A값의 어느 되짚기인지 (다 받으면 그 시각을 적는다). A값은 아직 받을 때가 아니면 null */
export function planWindow(op, st, now) {
  const t = now.getTime(), win = (a, b, mark = "") => ({ from: new Date(a).toISOString(), to: new Date(b).toISOString(), mark });
  if (op.family === "aval") {
    // 크론이 몇 분 늦거나 이르게 돌아도 한 차례를 건너뛰지 않게 30분 여유를 둔다. deep 은 최근 26시간도 덮는다
    const due = (at, hours) => t - ms(at) >= hours * H - H / 2;
    const week = windowStart(t);
    if (due(st.deep, 12)) return win(week, t, "deep");
    if (due(st.old, 48)) return win(week - 7 * D, week - 60e3, "old");
    return due(st.near, 3) && due(st.deep, 3) ? win(t - 26 * H, t, "near") : null;
  }
  // 오래 멈췄다가 다시 도는 경우에도 빠진 기간이 없게 커서부터 7일씩 따라간다 (30일보다 오래된 것은 버린다)
  const cur = ms(st.cur), from = cur && cur <= t ? Math.max(cur - OVERLAP, t - 30 * D) : windowStart(t);
  return win(from, Math.min(t, windowEnd(from)));
}
/** 기간을 하루씩 나눠 받을 때(lim 2): 원래 끝은 end 에 두고 to 를 from 이 든 날의 끝으로 당긴다 */
function firstDay(st) { st.end = st.end || st.to; st.to = new Date(Math.min(ms(st.end), Math.max(ms(st.from), windowEnd(ms(st.from), 1)))).toISOString(); }
/** 하루치를 다 받았으면 다음 날로. 더 받을 날이 없으면 false */
function nextDay(st) {
  if (!st.end || ms(st.to) >= ms(st.end)) return false;
  st.from = new Date(ms(st.to) + 60e3).toISOString();
  if (ms(st.from) > ms(st.end)) return false;
  st.page = 1; firstDay(st);
  return true;
}

const EASED = { 1: "100건씩", 2: "100건씩 하루 단위로" };
/** 하루치·100건도 거절되었다: 다음 시각에 그날을 처음부터 다시 묻고, 세 번째면 그날을 건너뛴다 (한 날 때문에 뒤의 자료까지 멈추지 않게) */
function refused(op, st, r, now) {
  st.bad = st.bad?.day === st.from ? { day: st.from, n: st.bad.n + 1 } : { day: st.from, n: 1 };
  st.page = 1;
  if (st.bad.n < REFUSED) return;
  r.skip = new Date(ms(st.from) + 9 * H).toISOString().slice(0, 10);
  delete st.bad;
  doneWindow(op, st, now);
}
/** 받은(또는 건너뛴) 기간을 마친 것으로 적는다. 이어서 받을 날이 있으면 true */
function doneWindow(op, st, now) {
  if (op.family !== "aval") st.cur = st.to;
  if (nextDay(st)) return true;
  if (op.family === "aval" && st.mark) st[st.mark] = now.toISOString();
  clearWindow(st);
  return false;
}
class ShapeError extends G2BError { constructor(names) { super(`응답에 필요한 칸이 없어 저장하지 않았습니다. 온 칸 이름: ${names.join(",")}`); this.name = "ShapeError"; this.names = names; } }

async function fetchPage(ctx, op, st) {
  const env = ctx.env, fixed = VARIANTS.includes(env.G2B_API_VERSION) ? env.G2B_API_VERSION : null;
  const order = fixed ? [fixed] : chosen ? [chosen, ...VARIANTS.filter((v) => v !== chosen)] : VARIANTS;
  let last = null;
  for (const variant of order) {
    try {
      const r = await callPage({ env, service: "bid", op: opName("bid", op.family, op.kind, variant), variant, params: windowParams("bid", op.family, new Date(st.from), new Date(st.to)),
        page: st.page, rows: st.rows, fetchImpl: ctx.fetchImpl, meter: ctx.meter.meter, budget: ctx.budget });
      if (!fixed) chosen = variant;
      return r;
    } catch (e) { last = e; if (!(e instanceof NotEnabledError)) throw e; }
  }
  throw last;
}

/** 한 오퍼레이션: 몫이 남아 있는 동안 쪽을 넘기며 받는다. 받은 행은 ctx.rows 에 모으고, 위치(st)는 받은 만큼만 옮긴다 */
async function runOp(ctx, op, st, r) {
  for (;;) {
    if (!st.to) {
      if (st.lim && ctx.now.getTime() - ms(st.lim_at) > EASE_KEEP) { delete st.lim; delete st.lim_at; } // 한 주 뒤에는 보통 크기로 다시 물어본다
      const w = planWindow(op, st, ctx.now);
      if (!w) return;
      Object.assign(st, w, { page: 1, rows: st.lim ? EASY_ROWS : BASIS_PAGE });
      if (st.lim >= 2) firstDay(st);
    }
    if (ctx.budget.left <= 0 || ctx.got >= BASIS_MAX_ROWS) { r.more = true; return; }
    let res;
    try { res = await fetchPage(ctx, op, st); }
    catch (e) {
      if (!(e instanceof G2BRangeError)) throw e;
      if (st.lim >= 2) { refused(op, st, r, ctx.now); throw e; }
      st.lim = (st.lim || 0) + 1; st.lim_at = ctx.now.toISOString(); st.page = 1; st.rows = EASY_ROWS;
      if (st.lim >= 2) firstDay(st);
      r.eased = st.lim;
      continue;
    }
    const { items, total } = res;
    r.pages++;
    if (items.length) {
      const names = fieldNames(items);
      if (!shapeOk(op.family, items)) throw new ShapeError(names);
      r.names = names.join(",");
    }
    const read = op.family === "aval" ? avalOf : basisOf;
    for (const it of items) { const x = read(it); if (x) ctx.rows[op.family].push(x); else r.bad++; }
    r.n += items.length; ctx.got += items.length;
    const end = (st.page - 1) * st.rows + items.length;
    if (items.length && end < total) {
      if (items.length < st.rows) {
        // 한 쪽 최대가 요청보다 작은 오퍼레이션이면 첫 쪽에서 온 수를 쪽 크기로 삼는다. 중간 쪽이 덜 온 것이면 위치를 믿을 수 없어 이 기간을 처음부터 다시 받는다
        if (st.page > 1 || items.length < 10) { clearWindow(st); throw new G2BError(`한 쪽에 ${items.length}건만 왔습니다 (전체 ${total}건)`); }
        st.rows = items.length;
      }
      st.page++;
      continue;
    }
    if (doneWindow(op, st, ctx.now)) continue;
    if (op.family === "aval") return; // 한 번에 한 기간만
    if (ctx.now.getTime() - ms(st.cur) < 10 * 60e3) return;
  }
}
function clearWindow(st) { for (const k of ["from", "to", "end", "mark", "page", "rows"]) delete st[k]; }

/** 기초금액·A값 수집. opts = { now, fetchImpl } (시험용) → { results: { thng: { state, n, … } }, calls, changed, matched, missing } */
export async function collectBasis(env, opts = {}) {
  const meta = {};
  const { results: kv } = await env.DB.prepare(`SELECT k, v FROM meta WHERE k IN (${META_KEYS.map(() => "?").join(",")})`).bind(...META_KEYS).all();
  for (const x of kv || []) meta[x.k] = x.v;
  const fake = env.G2B_MOCK === "1" && meta.mock_now ? new Date(meta.mock_now) : null; // 목 모드의 실행 시각 (collect/cron.js 와 같다)
  const now = fake && !Number.isNaN(fake.getTime()) ? fake : opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date();
  const at = now.toISOString(), state = obj(meta.basis_state) || {};
  const ctx = { env, now, fetchImpl: opts.fetchImpl || (await fetchImplFor(env)), meter: localMeter(env, now), budget: { left: BASIS_CALLS, used: 0 }, got: 0, rows: { basis: [], aval: [] } };
  const results = {}, failed = [];
  // 오래 기다린 것부터: 밀린 자료가 많은 오퍼레이션이 매번 몫을 다 쓰지 않게 한다
  const order = [...BASIS_OPS].sort((a, b) => ms(state[a.k]?.at) - ms(state[b.k]?.at));
  for (const op of order) {
    const prev = obj(JSON.stringify(state[op.k] || {})) || {}, st = { ...prev };
    if (skipNotEnabled(meta[`svc:basis_${op.k}`], now)) { results[op.k] = { state: "not_enabled", skipped: true }; continue; }
    // 지난번에 저장된 위치가 망가져 있거나, 날짜로 7일이 넘어 API 가 받지 않는 기간이면 처음부터
    if (st.to && !(ms(st.from) && dateSpan(ms(st.from), ms(st.to)) <= 7 && ms(st.to) && Number.isInteger(st.page) && st.page > 0 && Number.isInteger(st.rows) && st.rows >= 10)) clearWindow(st);
    const r = { state: "ok", n: 0, bad: 0, pages: 0, more: false };
    try { await runOp(ctx, op, st, r); }
    catch (e) {
      if (e instanceof BudgetError) r.more = true;
      else {
        r.state = e instanceof NotEnabledError ? "not_enabled" : e instanceof QuotaError ? "quota" : "error";
        r.detail = short(e);
        if (e instanceof ShapeError) { r.names = e.names.join(","); r.detail = e.message.slice(0, 400); }
        if (r.skip) r.detail += ` · ${r.skip} 하루치를 건너뜀`;
        if (r.state === "error") failed.push(`${op.k}: ${e instanceof ShapeError ? e.message : r.detail}`);
      }
    }
    const kept = r.pages || r.eased || r.state !== "ok";
    if (kept) st.at = at;
    state[op.k] = kept ? st : prev; // 몫이 없어 부르지 못했으면 기간을 새로 정하지 않은 것으로 둔다
    results[op.k] = r;
  }

  // 받은 행 + 지난번에 공고가 없어 남겨 둔 행을 한 번의 batch 로 맞춰 넣는다
  // 남겨 둔 행: [id, 금액, 공개일시, lo, hi, 분류, 처음 온 시각(ms)]. 같은 공고가 이번에 또 왔으면 합친다 (다른 분류의 금액이 앞의 것을 덮지 않게)
  const kept = (Array.isArray(obj(meta.basis_pend)) ? obj(meta.basis_pend) : []).filter((x) => Array.isArray(x) && x.length === 7 && now.getTime() - Number(x[6]) < PEND_KEEP), old = new Map(kept.map((x) => [x[0], x]));
  const fresh = mergeBasis(ctx.rows.basis).map((x) => (old.has(x[0]) ? mixBasis(old.get(x[0]), x) : x)), have = new Set(fresh.map((x) => x[0])), pend = kept.filter((x) => !have.has(x[0]));
  const since = new Map(kept.map((x) => [x[0], x[6]])), all = [...pend.map((x) => x.slice(0, 6)), ...fresh], aval = mergeAval(ctx.rows.aval);
  const out = { results, calls: ctx.budget.used, changed: 0, matched: 0, missing: 0 };
  let left = pend, saved = true;
  if (all.length || aval.length) {
    const stmts = [];
    if (all.length) { const j = JSON.stringify(all); stmts.push(env.DB.prepare(BASIS_SQL).bind(j, at), env.DB.prepare(MISSING_SQL).bind(j)); }
    if (aval.length) stmts.push(env.DB.prepare(AVAL_SQL).bind(JSON.stringify(aval)));
    try {
      const res = await env.DB.batch(stmts);
      for (const x of res) out.changed += Number(x?.meta?.changes || 0);
      if (all.length) {
        const miss = new Set((res[1].results || []).map((x) => x.id));
        // 오래 기다린 것부터 밀려나게: 뒤쪽(새로 온 것)을 남긴다
        left = all.filter((x) => miss.has(x[0])).map((x) => [...x, since.get(x[0]) ?? now.getTime()]).sort((a, b) => a[6] - b[6]).slice(-PEND_MAX);
        out.missing = miss.size; out.matched = all.length - miss.size;
      }
    } catch (e) {
      // 저장에 실패하면 위치를 옮기지 않는다: 다음 시각에 같은 기간을 다시 받는다
      saved = false;
      failed.push(`저장: ${short(e)}`);
      for (const r of Object.values(results)) if (r.pages) { r.state = "error"; r.detail = `저장하지 못했습니다: ${short(e)}`; }
    }
  }

  const put = (k, v) => env.DB.prepare("INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v=?2").bind(k, String(v)), stmts = [];
  if (saved) {
    stmts.push(put("basis_state", JSON.stringify(state)));
    const p = JSON.stringify(left);
    if (p !== (meta.basis_pend || "[]")) stmts.push(put("basis_pend", p));
    // 공고와 실제로 맞은 때를 적어 둔다: has.basis (안내 문구를 보일지)가 이 값을 본다
    if (out.matched) stmts.push(put("basis_seen", at));
  }
  for (const op of BASIS_OPS) {
    const r = results[op.k];
    if (r.skipped) continue;
    if (r.names && r.names !== meta[`basis_fields:${op.k}`]) stmts.push(put(`basis_fields:${op.k}`, r.names));
    // 받을 때가 아니거나(A값) 몫이 모자라 이번에 한 쪽도 받지 못한 것은 지난 상태를 그대로 둔다
    if (r.state === "ok" && !r.pages) continue;
    const s = state[op.k];
    const detail = r.detail || `${r.n}건 확인${s.lim ? ` · ${EASED[s.lim]} 받는 중` : ""}${r.bad ? ` · 읽지 못한 행 ${r.bad}건` : ""}${r.more && s.to ? ` · 밀린 자료가 있어 다음 시각에 이어받음 (${s.page}쪽부터)` : ""}`;
    stmts.push(put(`svc:basis_${op.k}`, JSON.stringify({ state: r.state, detail, at })));
  }
  await env.DB.batch(stmts);
  await ctx.meter.flush();
  const eased = BASIS_OPS.filter((op) => results[op.k].eased).map((op) => `${op.k} ${EASED[results[op.k].eased]}`);
  if (eased.length) await warnOncePerDay(env, "basis_lim", "collect", `나라장터가 조회 범위를 거절해 줄여서 받음: ${eased.join(", ")}`);
  if (failed.length) await warnOncePerDay(env, "basis", "collect", `기초금액 수집 실패: ${failed.join(" / ")}`);
  return out;
}

/** 매시 25분에 하는 일 전체. index.js 의 scheduled() 가 부른다.
 *  [바로 알림] 기초금액을 먼저 받고 이어서 바로 알림을 보낸다 (방금 들어온 기초금액도 이번 알림에 들어가게). 한쪽이 실패해도 다른 쪽은 한다 */
export async function hourly2(env, opts = {}) {
  let basis = null, push = null, err = null;
  try { basis = await collectBasis(env, opts); } catch (e) { err = e; }
  try { push = await sendPushes(env, opts); } catch (e) { await logEvent(env, "error", "push", redact(e?.stack || e)); }
  if (err) throw err; // 수집 실패는 예전처럼 index.js 가 'basis' 로 적는다
  return { basis, push };
}
