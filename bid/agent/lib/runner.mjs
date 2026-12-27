// 작업 반복기 (명세 3.2 Polling, Crash).
// - hello: 시작할 때와 5분마다. 409(update required)면 UpdateRequired → agent.mjs 가 종료 코드 3 으로 끝낸다.
// - 비밀값: 시작할 때와 6시간마다 (메모리에만). .env 의 ANTHROPIC_API_KEY 가 있으면 그것이 먼저.
// - claim: 15초마다, 일이 없으면 60초까지 늘린다. 동시에 MAX_CONCURRENCY(2)개, AI 작업(ai_proposal·ai_summary)은 합쳐서 1개까지.
// - 작업마다 30초 하트비트. 응답이 cancel 이면 AbortController 로 멈춘다.
// - 끝나면 complete, 오류면 fail(retryable). 취소면 아무것도 보내지 않는다. 작업 폴더는 항상 지운다.
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import os from "node:os";
import { HANDLERS } from "../jobs/index.mjs";
import { JobError, CancelError, makeWarnOnce } from "../jobs/common.mjs";
import { VERSION } from "./config.mjs";
import { addSecret } from "./log.mjs";
import { sqliteAvailable, Mirror } from "./mirror.mjs";
import { selectEngine } from "../engines/index.mjs";
import { defenderScan } from "./defender.mjs";
import { PROMPT_DIR } from "./prompts.mjs";

export class UpdateRequired extends Error { constructor() { super("Worker 가 공용 코드 갱신을 요구합니다 (update required). update.ps1 을 실행해 주세요."); } }

const NEEDS_SHARED = new Set(["backfill_g2b", "collect_agency", "collect_bidders"]);
const AI_TYPES = new Set(["ai_proposal", "ai_summary"]);

export class Agent {
  /**
   * o: { cfg, api, log, shared, codeHash, handlers, fetchImpl, netOpts, cli: {cli, flags}, defender, promptDir, sleep, caps }
   */
  constructor(o) {
    this.o = o;
    this.cfg = o.cfg;
    this.api = o.api;
    this.log = o.log;
    this.handlers = o.handlers || HANDLERS;
    this.settings = {};
    this.secretsCache = {};
    this.promptFiles = { version: "", files: {} };
    this.promptsVersion = null;
    this.running = new Map(); // jobId → { type, ac, promise }
    this.stopped = false;
    this.pollMs = this.cfg.POLL_MS;
    this.lastHello = 0;
    this.lastSecrets = 0;
    this.mirrorObj = undefined;
    this.warnOnce = makeWarnOnce(this.cfg.DATA_DIR, this.log);
    this.sleep = o.sleep || ((ms) => new Promise((r) => { const t = setTimeout(r, ms); this.wake = () => { clearTimeout(t); r(); }; }));
  }

  caps() {
    const c = Object.keys(this.handlers).filter((t) => !NEEDS_SHARED.has(t) || this.o.shared);
    // /admin 이 "CLI 를 고른 대로 돌 수 있는지" 를 이 값으로 본다 (api_key 방식: claude-cli, 구독 방식: claude-cli-sub)
    if (this.o.cli?.usable) c.push("claude-cli");
    if (this.o.cli?.usableSub) c.push("claude-cli-sub");
    if (this.cfg.PYTHON) c.push("python");
    return [...c, ...(this.o.caps || [])];
  }

  async hello() {
    try {
      const r = await this.api.hello({ version: VERSION, host: os.hostname().slice(0, 64), code_hash: this.o.codeHash || "", caps: this.caps() });
      this.settings = r.settings || {};
      this.lastHello = Date.now();
      if (r.prompts_version !== undefined && r.prompts_version !== this.promptsVersion) {
        try { this.promptFiles = await this.api.prompts(); this.promptsVersion = r.prompts_version; }
        catch (e) { this.log.warn("agent", `프롬프트 수정본 받기 실패: ${e.message}`); }
      }
      return r;
    } catch (e) {
      if (e.status === 409) throw new UpdateRequired();
      throw e;
    }
  }

  async refreshSecrets() {
    if (!this.cfg.AGENT_SECRETS_TOKEN) { this.lastSecrets = Date.now(); return; }
    try {
      this.secretsCache = await this.api.secrets();
      for (const v of Object.values(this.secretsCache)) addSecret(v);
      this.lastSecrets = Date.now();
    } catch (e) {
      this.log.warn("agent", `비밀값 받기 실패: ${e.message}`);
      this.lastSecrets = Date.now() - this.cfg.SECRETS_MS + 10 * 60 * 1000; // 10분 뒤 다시
    }
  }

  secrets() {
    const s = { ...this.secretsCache };
    for (const k of ["ANTHROPIC_API_KEY", "G2B_SERVICE_KEY"]) if (this.cfg[k]) s[k] = this.cfg[k]; // .env 가 먼저
    return s;
  }

  async mirror() {
    if (this.mirrorObj !== undefined) return this.mirrorObj;
    this.mirrorObj = null;
    if (await sqliteAvailable()) {
      try { this.mirrorObj = new Mirror(join(this.cfg.DATA_DIR, "mirror.sqlite")); } catch (e) { this.log.warn("agent", `로컬 사본 열기 실패: ${e.message}`); }
    }
    return this.mirrorObj;
  }

  engine(settings) {
    return selectEngine({ settings, cfg: this.cfg, apiKey: this.secrets().ANTHROPIC_API_KEY || "", cli: this.o.cli?.cli || null, flags: this.o.cli?.flags || null, log: this.log, fetchImpl: this.o.anthropicFetch });
  }

  /** 지금 받을 수 있는 작업 종류 */
  wantTypes() {
    const busyAi = [...this.running.values()].some((r) => AI_TYPES.has(r.type));
    return Object.keys(this.handlers).filter((t) => {
      if (NEEDS_SHARED.has(t) && !this.o.shared) return false;
      if (AI_TYPES.has(t) && (busyAi || this.settings.ai_enabled === false || this.settings.ai_enabled === "0")) return false;
      return true;
    });
  }

  /** 한 번 돌기: 필요하면 hello·비밀값, 자리가 있으면 claim. → 받은 작업 | null */
  async tick() {
    if (Date.now() - this.lastHello >= this.cfg.HELLO_MS) await this.hello();
    if (Date.now() - this.lastSecrets >= this.cfg.SECRETS_MS) await this.refreshSecrets();
    if (this.running.size >= this.cfg.MAX_CONCURRENCY) return null;
    const types = this.wantTypes();
    if (!types.length) return null;
    let job;
    try { job = await this.api.claim(types); }
    catch (e) {
      if (e.status === 409) { this.lastHello = 0; await this.hello(); return null; }
      throw e;
    }
    if (!job) return null;
    this.start(job);
    return job;
  }

  start(job) {
    const ac = new AbortController();
    const entry = { type: job.type, ac, promise: null };
    this.running.set(job.id, entry);
    entry.promise = this.runJob(job, ac).finally(() => { this.running.delete(job.id); this.wake?.(); });
    return entry.promise;
  }

  async runJob(job, ac) {
    const { api, log, cfg } = this;
    const handler = this.handlers[job.type];
    const workDir = join(cfg.WORK_DIR, String(job.id).replace(/[^A-Za-z0-9_-]/g, ""));
    let progress = null, beating = false, canceled = false;
    const hb = setInterval(async () => {
      if (beating) return;
      beating = true;
      try {
        const r = await api.heartbeat(job.id, progress);
        if (r?.cancel) { canceled = true; ac.abort(); log.warn("job", `${job.type} ${job.id}: 취소 요청을 받았습니다`); }
      } catch (e) {
        if (e.status === 409 || e.status === 404) { canceled = true; ac.abort(); }
        else log.warn("job", `하트비트 실패: ${e.message}`);
      } finally { beating = false; }
    }, cfg.HEARTBEAT_MS);
    const t0 = Date.now();
    let spent = 0; // 처리기가 끝난 뒤(complete 보고 실패 등)에도 비용을 잃지 않게 적어 둔다
    log.info("job", `시작 ${job.type} ${job.id}`, job.payload);
    try {
      mkdirSync(workDir, { recursive: true });
      if (!handler) throw new JobError(`이 에이전트가 모르는 작업 종류: ${job.type}`);
      const ctx = {
        job, api, cfg, log, settings: this.settings, signal: ac.signal, workDir, dataDir: cfg.DATA_DIR,
        shared: this.o.shared, fetchImpl: this.o.fetchImpl || globalThis.fetch, netOpts: this.o.netOpts,
        secrets: () => this.secrets(), mirror: () => this.mirror(), warnOnce: this.warnOnce,
        progress: (m) => { progress = String(m).slice(0, 300); },
        engine: (s) => this.engine(s), prompts: () => this.promptFiles, promptDir: this.o.promptDir || PROMPT_DIR,
        defender: this.o.defender || ((f) => defenderScan(f)),
      };
      const out = (await handler(ctx)) || {};
      spent = Number(out.cost_usd) || 0;
      if (canceled || ac.signal.aborted) throw new CancelError();
      await api.complete(job.id, { result: out.result ?? null, result_key: out.result_key ?? null, cost_usd: Number(out.cost_usd) || 0 });
      log.info("job", `완료 ${job.type} ${job.id} (${Math.round((Date.now() - t0) / 1000)}초)`);
      return { ok: true, out };
    } catch (e) {
      const cost = Number(e.cost_usd) || spent; // AI 를 부른 뒤 실패한 작업의 비용도 월 예산에 들어가야 한다
      if (this.stopped && !canceled) {
        // 에이전트를 끄는 중: 다시 줄 수 있게 알린다 (안 알려도 10분 뒤 Worker 가 되돌린다)
        try { await api.fail(job.id, "에이전트 종료로 중단", true, cost); } catch {}
        return { ok: false, stopped: true };
      }
      if (e instanceof CancelError || canceled) {
        log.warn("job", `취소됨 ${job.type} ${job.id}`);
        // 취소된 작업은 보고하지 않는다. 이미 쓴 비용이 있을 때만 알린다 (Worker 는 409 로 답하지만 비용은 더해 둔다)
        if (cost > 0) { try { await api.fail(job.id, "취소됨", false, cost); } catch {} }
        return { ok: false, canceled: true };
      }
      const retryable = e instanceof JobError ? e.retryable : true;
      log.error("job", `실패 ${job.type} ${job.id}: ${e.message}`);
      try { await api.fail(job.id, e.message, retryable, cost); } catch (e2) { log.warn("job", `fail 보고 실패: ${e2.message}`); }
      return { ok: false, error: e.message };
    } finally {
      clearInterval(hb);
      try { rmSync(workDir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
    }
  }

  /** 반복. stop() 이 불릴 때까지 */
  async loop() {
    while (!this.stopped) {
      let got = null;
      try { got = await this.tick(); }
      catch (e) {
        if (e instanceof UpdateRequired) throw e;
        this.log.warn("agent", `반복 중 오류: ${e.message}`);
      }
      if (got) { this.pollMs = this.cfg.POLL_MS; if (this.running.size < this.cfg.MAX_CONCURRENCY) continue; }
      else this.pollMs = Math.min(this.cfg.POLL_MAX_MS, Math.round(this.pollMs * 1.5));
      if (this.stopped) break;
      await this.sleep(got ? this.cfg.POLL_MS : this.pollMs);
    }
  }

  /** 멈추기: 돌고 있는 작업을 모두 취소하고 끝날 때까지 기다린다 */
  async stop() {
    this.stopped = true;
    for (const r of this.running.values()) r.ac.abort();
    this.wake?.();
    await Promise.allSettled([...this.running.values()].map((r) => r.promise));
    try { this.mirrorObj?.close(); } catch {}
  }
}
