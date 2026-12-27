// [WS1] 조달청(공공데이터포털) 공통 클라이언트. 순수 ESM: src/collect 만 import 한다 (PC 에이전트도 같은 파일을 쓴다).
// - 응답이 JSON 이든 XML(포털 게이트웨이 오류)이든 읽는다.
// - 오류를 종류별로 나눈다: 활용신청 전(NotEnabledError) / 한도 초과(QuotaError) / 기간 초과(G2BRangeError) / 그 밖(G2BError).
// - callPaged: numOfRows 999 로 시작, 안 되면 100 으로 낮춘다. totalCount 가 maxPages×numOfRows 를 넘으면 자르지 않고 WindowTooLarge.
// - collectWindow: 달력 날짜로 7일 이하인 창 → 너무 크면 1일 → 6시간 → 1시간으로 나눈다.
// 목(mock)은 이 파일이 모른다. 호출하는 쪽이 fetchImpl 로 넘긴다 (Worker: mock.js 의 mockFetchUrl).
import { SERVICES, opName, opKey, windowParams, familyOf, windowEnd } from "./specs.js";

export { SERVICES };

export class G2BError extends Error {
  constructor(msg, info = {}) { super(msg); this.name = "G2BError"; Object.assign(this, info); }
}
export class NotEnabledError extends G2BError { constructor(m, i) { super(m, i); this.name = "NotEnabledError"; } }
export class QuotaError extends G2BError { constructor(m, i) { super(m, i); this.name = "QuotaError"; } }
export class G2BRangeError extends G2BError { constructor(m, i) { super(m, i); this.name = "G2BRangeError"; } }
export class WindowTooLarge extends G2BError { constructor(m, i) { super(m, i); this.name = "WindowTooLarge"; } }
// 이번 실행에 쓸 수 있는 외부 호출 수(크론의 하위 요청 한도)를 다 썼다
export class BudgetError extends G2BError { constructor(m, i) { super(m, i); this.name = "BudgetError"; } }

export const NOT_ENABLED_RE = /SERVICE_KEY_IS_NOT_REGISTERED|NO_OPENAPI_SERVICE|SERVICE_ACCESS_DENIED|DEADLINE_HAS_EXPIRED/;
const QUOTA_RE = /LIMITED_NUMBER_OF_SERVICE_REQUESTS/;
const OK_CODES = new Set(["00", "0", "000", "INFO-000"]);

// ---------------------------------------------------------------- 응답 읽기
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? m[1].trim() : "";
};
const unxml = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function xmlItems(xml) {
  const out = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const o = {};
    for (const f of m[1].matchAll(/<([A-Za-z_][\w.-]*)>([\s\S]*?)<\/\1>/g)) o[f[1]] = unxml(f[2].trim());
    for (const f of m[1].matchAll(/<([A-Za-z_][\w.-]*)\s*\/>/g)) if (!(f[1] in o)) o[f[1]] = "";
    out.push(o);
  }
  return out;
}
// JSON 안에서 header.resultCode 를 가진 객체를 찾는다 (서비스마다 바깥 이름이 다르다)
function findHeader(o, depth = 0) {
  if (!o || typeof o !== "object" || depth > 3) return null;
  if (o.header && typeof o.header === "object" && ("resultCode" in o.header || "resultMsg" in o.header)) return o;
  for (const v of Object.values(o)) { const r = findHeader(v, depth + 1); if (r) return r; }
  return null;
}
function bodyItems(body) {
  let items = body?.items;
  if (!items) return [];
  if (!Array.isArray(items)) items = items.item ?? [];
  if (!Array.isArray(items)) items = [items];
  return items.filter((x) => x && typeof x === "object");
}

/** 응답 본문 → { code, msg, items, total }. 형식을 알 수 없으면 code '?' */
export function parseResponse(text) {
  const t = String(text || "").trim();
  if (t.startsWith("{") || t.startsWith("[")) {
    let j;
    try { j = JSON.parse(t); } catch { return { code: "?", msg: "JSON 형식 오류", items: [], total: 0 }; }
    if (j?.OpenAPI_ServiceResponse) {
      const h = j.OpenAPI_ServiceResponse.cmmMsgHeader || {};
      return { code: String(h.returnReasonCode || "?"), msg: String(h.returnAuthMsg || h.errMsg || ""), items: [], total: 0 };
    }
    const r = findHeader(j);
    if (!r) {
      // 기업마당 같은 비 data.go.kr 형식: 배열 또는 jsonArray
      const arr = Array.isArray(j) ? j : Array.isArray(j?.jsonArray) ? j.jsonArray : Array.isArray(j?.items) ? j.items : null;
      return arr ? { code: "00", msg: "", items: arr.filter((x) => x && typeof x === "object"), total: arr.length } : { code: "?", msg: "응답 형식을 알 수 없음", items: [], total: 0 };
    }
    const items = bodyItems(r.body);
    return { code: String(r.header.resultCode ?? "?"), msg: String(r.header.resultMsg ?? ""), items, total: Number(r.body?.totalCount ?? items.length) || 0 };
  }
  if (t.startsWith("<")) {
    if (t.includes("<OpenAPI_ServiceResponse")) return { code: tag(t, "returnReasonCode") || "?", msg: tag(t, "returnAuthMsg") || tag(t, "errMsg"), items: [], total: 0 };
    const items = xmlItems(t);
    return { code: tag(t, "resultCode") || "?", msg: unxml(tag(t, "resultMsg")), items, total: Number(tag(t, "totalCount") || items.length) || 0 };
  }
  return { code: "?", msg: t.slice(0, 120), items: [], total: 0 };
}

/** parseResponse 결과(+HTTP 상태)를 보고 오류를 던지거나 { items, total } 을 돌려준다 */
export function classify(r, httpStatus = 200, info = {}) {
  const msg = `${r.code} ${r.msg}`.trim();
  if (NOT_ENABLED_RE.test(r.msg) || ["12", "20", "30", "31"].includes(r.code)) throw new NotEnabledError(msg, { ...info, code: r.code });
  if (httpStatus === 429 || r.code === "22" || QUOTA_RE.test(r.msg)) throw new QuotaError(msg || "429", { ...info, code: r.code });
  if (r.code === "07") throw new G2BRangeError(msg, { ...info, code: r.code });
  if (r.code === "03") return { items: [], total: 0 };
  if (OK_CODES.has(r.code)) return { items: r.items, total: Math.max(r.total, r.items.length) };
  if (httpStatus >= 500) throw new G2BError(`HTTP ${httpStatus} ${msg}`.trim(), { ...info, code: r.code, retryable: true });
  throw new G2BError(msg || `HTTP ${httpStatus}`, { ...info, code: r.code });
}

// ---------------------------------------------------------------- 호출
// 서비스·버전에 맞는 base 주소. 관리자가 덮어쓴 주소(opts.base)가 있으면 그것
export function baseOf(service, variant = null) {
  const s = SERVICES[service];
  if (!s) throw new G2BError(`알 수 없는 서비스: ${service}`);
  return s.variants ? s.variants[variant || s.defaultVariant].base : s.base;
}

/** 한 페이지. opts: { env, service, op, params, page, rows, fetchImpl, variant, base, key, keyParam, budget, meter, timeoutMs } */
export async function callPage(opts) {
  const { env = {}, service, op, params = {}, page = 1, rows = 999, fetchImpl = globalThis.fetch, variant, base, budget, meter, timeoutMs = 20000 } = opts;
  const key = opts.key ?? env.G2B_SERVICE_KEY ?? "";
  const keyParam = opts.keyParam || "serviceKey";
  if (budget) {
    if (budget.left <= 0) throw new BudgetError("이번 실행의 외부 호출 한도를 다 썼습니다", { service, op });
    budget.left--; budget.used = (budget.used || 0) + 1;
  }
  if (meter && !(await meter(service, opKey(op), 1))) throw new QuotaError("일일 호출 한도(설정값)에 도달했습니다", { service, op, local: true });
  const qs = new URLSearchParams({ ...(opts.noPaging ? {} : { numOfRows: String(rows), pageNo: String(page) }), ...(opts.noType ? {} : { type: "json" }), ...params });
  // 포털 인증키는 발급된 값(이미 인코딩된 Encoding 키)을 그대로 붙인다
  const url = `${(base || baseOf(service, variant)).replace(/\/$/, "")}${op ? "/" + op : ""}?${keyParam}=${key}&${qs}`;
  let res;
  try { res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) }); }
  catch (e) { throw new G2BError(`연결 실패: ${e?.message || e}`, { service, op, retryable: true }); }
  const text = await res.text();
  return classify(parseResponse(text), res.status, { service, op });
}

// numOfRows 999 가 안 되는 오퍼레이션을 기억한다 (인스턴스 안에서만)
const rowsPref = new Map();
export const _resetRowsPref = () => rowsPref.clear();

/** 모든 페이지. → { items, total, rows, pages } */
export async function callPaged(opts) {
  const { service, op, maxPages = 20, log } = opts;
  const k = `${service}:${opKey(op)}`;
  let rows = opts.rows ?? rowsPref.get(k) ?? 999;
  let first;
  try {
    first = await callPage({ ...opts, rows, page: 1 });
  } catch (e) {
    // 999 를 거절하는 오퍼레이션(파라미터 오류)이면 100 으로 한 번 더
    if (rows === 999 && e instanceof G2BError && !(e instanceof NotEnabledError) && !(e instanceof QuotaError) && !(e instanceof BudgetError) && !(e instanceof G2BRangeError) && !e.retryable) {
      rowsPref.set(k, 100); rows = 100;
      if (log) await log("warn", `${k}: numOfRows 999 거절 → 100 으로 낮춤 (${e.message.slice(0, 60)})`);
      first = await callPage({ ...opts, rows, page: 1 });
    } else throw e;
  }
  // 첫 페이지가 요청보다 적게 왔는데 전체는 더 많다 → 이 오퍼레이션의 실제 최대가 999 보다 작다
  if (rows === 999 && first.items.length < rows && first.total > first.items.length) {
    rowsPref.set(k, 100); rows = 100;
    if (log) await log("warn", `${k}: 한 페이지 ${first.items.length}건만 옴 → numOfRows 100 으로 낮춤`);
    first = await callPage({ ...opts, rows, page: 1 });
  }
  if (first.total > maxPages * rows) throw new WindowTooLarge(`${k}: ${first.total}건 > ${maxPages}×${rows}`, { service, op, total: first.total, rows });
  const items = [...first.items];
  const pages = Math.ceil(first.total / rows);
  for (let page = 2; page <= pages && first.items.length >= rows; page++) {
    const r = await callPage({ ...opts, rows, page });
    items.push(...r.items);
    if (r.items.length < rows) break;
  }
  return { items, total: first.total, rows, pages: Math.max(1, pages) };
}

const SPLITS = [864e5, 6 * 3600e3, 3600e3];
/**
 * 적응형 창. fetchWindow(from, to) → items 를 창마다 부른다. WindowTooLarge 가 나면 그 창을 1일 → 6시간 → 1시간으로 나눈다.
 * onWindow(items, from, to) 를 주면 창마다 넘기고 모아 두지 않는다 (PC 백필의 메모리 절약).
 * → { items, windows, splits }
 */
export async function collectWindow({ from, to, maxDays = 7, fetchWindow, onWindow, log }) {
  const out = { items: [], windows: 0, splits: [] };
  async function run(a, b, level) {
    try {
      const items = await fetchWindow(a, b);
      out.windows++;
      if (onWindow) await onWindow(items, a, b); else out.items.push(...items);
    } catch (e) {
      if (!(e instanceof WindowTooLarge) || level >= SPLITS.length) throw e;
      const size = SPLITS[level];
      out.splits.push({ from: a.toISOString(), to: b.toISOString(), size: size / 3600e3 });
      if (log) await log("warn", `창이 너무 큼 (${e.total}건) → ${size / 3600e3}시간 단위로 나눔`);
      for (let s = a.getTime(); s <= b.getTime(); s += size) await run(new Date(s), new Date(Math.min(s + size - 60e3, b.getTime())), level + 1);
    }
  }
  // 창의 끝은 날짜로 maxDays 일째의 23:59, 다음 창은 그다음 0시부터
  for (let s = from.getTime(); s <= to.getTime();) {
    const end = windowEnd(s, maxDays);
    await run(new Date(s), new Date(Math.min(Math.max(end, s), to.getTime())), 0); // 23:59 몇 초에 시작하면 end 가 s 보다 앞일 수 있다
    s = end + 60e3;
  }
  return out;
}

/**
 * 한 오퍼레이션 묶음(service.family)과 kind 를 기간 [from, to] 로 모두 받는다.
 * opts: callPage 의 값 + { family, kind, from, to, onWindow, maxDays(기간 한도를 더 줄일 때) }
 */
export async function fetchFamily(opts) {
  const { service, family, kind = null, from, to, onWindow, log } = opts;
  const op = opName(service, family, kind, opts.variant);
  if (!op) throw new G2BError(`없는 오퍼레이션: ${service}.${family}.${kind}`);
  const f = familyOf(service, family);
  if (!f.dates) return callPaged({ ...opts, op });
  return collectWindow({
    from, to, maxDays: opts.maxDays || SERVICES[service].maxDays, onWindow, log,
    fetchWindow: async (a, b) => (await callPaged({ ...opts, op, params: { ...windowParams(service, family, a, b), ...(opts.params || {}) } })).items,
  });
}
