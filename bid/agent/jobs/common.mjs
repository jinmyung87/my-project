// 작업 처리기 공용: 오류 종류, 하루 한 번 경고, 로컬 보관소 경로, G2B 호출 옵션.
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";

/** 처리기가 던지는 실패. retryable=false 면 Worker 가 다시 넣지 않는다 */
export class JobError extends Error {
  constructor(msg, { retryable = false, code = "" } = {}) { super(msg); this.retryable = retryable; this.code = code; }
}
/** 오류에 그때까지 쓴 AI 비용을 적어 둔다 (runner 가 fail 보고에 싣는다) */
export const withCost = (e, usd) => { const c = Number(usd) || 0; if (c > 0) e.cost_usd = c; return e; };
/** 사용자가 취소함 (하트비트 cancel 또는 proposal 409) */
export class CancelError extends Error { constructor(msg = "취소되었습니다") { super(msg); this.code = "canceled"; } }

export const kstNow = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
export const kstDay = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);

export function readJson(file, dflt = null) { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return dflt; } }
export function writeJson(file, v) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(v, null, 1));
  renameSync(tmp, file);
}

/** 같은 경고를 하루에 한 번만 (파일에 기록해서 다시 시작해도 유지) */
export function makeWarnOnce(dataDir, log) {
  const file = join(dataDir, "warned.json");
  return (key, msg) => {
    const day = kstDay();
    const seen = readJson(file, {}) || {};
    if (seen[key] === day) return false;
    seen[key] = day;
    for (const [k, v] of Object.entries(seen)) if (v !== day) delete seen[k];
    try { writeJson(file, seen); } catch {}
    log.warn("notice", msg);
    return true;
  };
}

/** 로컬 보관소 (DATA_DIR) 경로들 */
export function store(dataDir) {
  const safe = (s) => String(s).replace(/[^A-Za-z0-9:_-]/g, "_").replace(/:/g, "_");
  return {
    attDir: (bid) => join(dataDir, "att", safe(bid)),
    manifest: (bid) => join(dataDir, "att", safe(bid), "manifest.json"),
    rfp: (bid) => join(dataDir, "txt", safe(bid), "rfp.md"),
    notes: (bid) => join(dataDir, "txt", safe(bid), "rfp.json"), // rfp.md 에 든 것과 못 든 것 (jobs/attachments.mjs 의 notesOf)
    propDir: (pid) => join(dataDir, "proposals", safe(pid)),
    inbox: () => join(dataDir, "inbox"),
    mirror: () => join(dataDir, "mirror.sqlite"),
    exists: existsSync,
  };
}

/** G2B 키: 비밀값(관리자 화면) → .env */
export function g2bKey(ctx) { return ctx.secrets()?.G2B_SERVICE_KEY || ctx.cfg.G2B_SERVICE_KEY || ""; }

/** 할당량 계량기: Worker 의 일일 한도를 먼저 받아 온다. 못 받으면 false (호출하지 않음) */
export function makeMeter(api) {
  return async (service, op, n = 1) => {
    try { return (await api.quota(service, op, n)) >= n; } catch { return false; }
  };
}

/** 공용 코드의 log(level, msg) 모양 */
export const sharedLog = (log, area) => async (level, msg) => (log[level] || log.info)(area, msg);

/** 오류가 "활용신청 안 됨" 인지 */
export const isNotEnabled = (e) => e?.name === "NotEnabledError" || /SERVICE_KEY_IS_NOT_REGISTERED|NO_OPENAPI_SERVICE/.test(String(e?.message || ""));
export const isQuota = (e) => e?.name === "QuotaError" || e?.name === "BudgetError";
