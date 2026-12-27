// 시험용 가짜 Worker (/api/agent/*). 127.0.0.1 의 임의 포트에서 돈다 (8788 은 쓰지 않는다).
// 실제 Worker(src/agent-api.js)와 같은 경로·인증·응답 모양을 흉내 낸다.
import http from "node:http";
import { randomBytes } from "node:crypto";

export const TOKEN = "test-main-token-123456";
export const SECRETS_TOKEN = "test-secrets-token-123456";

export class FakeWorker {
  constructor() {
    this.jobs = [];            // { id, type, payload, status }
    this.completed = [];       // { id, body }
    this.failed = [];          // { id, body }
    this.heartbeats = [];
    this.rows = [];            // { job_id, table, db, rows }
    this.files = new Map();    // key → Buffer
    this.proposalUpdates = []; // { id, body }
    this.proposals = {};       // id → { proposal, bid } (GET /api/agent/proposal/:id 가 있는 Worker 흉내)
    this.bids = {};            // id → bid
    this.summaries = [];       // { bid, body } (PUT /api/agent/bids/:id/summary)
    this.summaryReplies = [];  // 앞에서부터 하나씩 쓰는 응답 코드 (비면 200)
    this.fileStatus = 0;       // 0 이 아니면 파일 읽기가 이 코드로 실패한다
    this.bidStatus = 0;        // 0 이 아니면 공고 정보 읽기가 이 코드로 실패한다
    this.rejectPrompts = [];   // 옛 Worker 처럼 400 으로 거절할 프롬프트 이름
    this.cancel = new Set();
    this.canceledProposals = new Set();
    this.settings = { ai_enabled: true, ai_engine: "mock", ai_cli_auth: "api_key", ai_model: "claude-opus-5-5", ai_step_budget_usd: 5, backfill_years: 3, agency_sources: [], attach_hosts_extra: [], quotas: {}, features: {} };
    this.secrets = { G2B_SERVICE_KEY: "g2b-test-key-abcdef" };
    this.expectedHash = "";
    this.quotaLeft = Infinity;
    this.noR2 = false;
    this.promptOverrides = {};
    this.promptDefaults = {};
    this.hellos = [];
    this.requests = [];
  }

  addJob(type, payload) {
    const id = randomBytes(16).toString("hex");
    this.jobs.push({ id, type, payload, status: "queued" });
    return id;
  }

  async start() {
    this.server = http.createServer((req, res) => this.handle(req, res).catch((e) => { res.writeHead(500); res.end(String(e.message)); }));
    for (;;) {
      await new Promise((r) => this.server.listen(0, "127.0.0.1", r));
      if (this.server.address().port !== 8788) break;
      await new Promise((r) => this.server.close(r));
    }
    this.url = `http://127.0.0.1:${this.server.address().port}`;
    return this;
  }
  stop() { return new Promise((r) => { this.server.closeAllConnections?.(); this.server.close(() => r()); }); }

  async handle(req, res) {
    const u = new URL(req.url, "http://x");
    const p = u.pathname;
    const send = (status, obj) => { res.writeHead(status, { "content-type": "application/json" }); res.end(obj === undefined ? "" : JSON.stringify(obj)); };
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const body = () => { try { return JSON.parse(raw.toString("utf8")); } catch { return null; } };
    this.requests.push({ method: req.method, path: p });
    const auth = String(req.headers.authorization || "");
    const want = p === "/api/agent/secrets" ? SECRETS_TOKEN : TOKEN;
    if (auth !== `Bearer ${want}`) return send(401, { error: "unauthorized" });
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(String(req.headers["x-agent-id"] || ""))) return send(400, { error: "agent id" });

    if (p === "/api/agent/hello" && req.method === "POST") {
      const b = body() || {};
      this.hellos.push(b);
      if (this.expectedHash && b.code_hash !== this.expectedHash) return send(409, { error: "update required" });
      return send(200, { now: new Date().toISOString(), settings: this.settings, prompts_version: "v1" });
    }
    if (p === "/api/agent/claim" && req.method === "POST") {
      const b = body() || {};
      const j = this.jobs.find((x) => x.status === "queued" && (b.types || []).includes(x.type));
      if (!j) { res.writeHead(204); return res.end(); }
      j.status = "running";
      return send(200, { job: { id: j.id, type: j.type, payload: JSON.stringify(j.payload), attempts: 1 } });
    }
    let m = /^\/api\/agent\/jobs\/([a-f0-9]{32})\/(heartbeat|complete|fail)$/.exec(p);
    if (m) {
      const j = this.jobs.find((x) => x.id === m[1]);
      if (!j || j.status !== "running") return send(409, { ok: false });
      const b = body() || {};
      if (m[2] === "heartbeat") { this.heartbeats.push({ id: j.id, progress: b.progress }); return send(200, { ok: true, cancel: this.cancel.has(j.id) }); }
      if (m[2] === "complete") { j.status = "done"; this.completed.push({ id: j.id, type: j.type, body: b }); return send(200, { ok: true, next: [] }); }
      j.status = b.retryable ? "queued-retry" : "failed"; this.failed.push({ id: j.id, type: j.type, body: b });
      return send(200, { ok: true, status: j.status });
    }
    if (p === "/api/agent/rows" && req.method === "POST") {
      const b = body() || {};
      const j = this.jobs.find((x) => x.id === b.job_id && x.status === "running");
      if (!j) return send(403, { error: "not claimed" });
      if (!Array.isArray(b.rows) || b.rows.length > 200) return send(400, { error: "rows" });
      this.rows.push({ job_id: b.job_id, type: j.type, table: b.table, db: b.db, rows: b.rows });
      return send(200, { ok: true, written: b.rows.length });
    }
    if (p === "/api/agent/files") {
      if (this.noR2) return send(503, { error: "R2 없음" });
      if (this.fileStatus && req.method === "GET") return send(this.fileStatus, { error: "시험 오류" });
      const key = u.searchParams.get("key") || "";
      if (req.method === "PUT") {
        if (!req.headers["content-length"]) return send(411, { error: "length" });
        this.files.set(key, raw);
        return send(200, { ok: true, key, size: raw.length });
      }
      const f = this.files.get(key);
      if (!f) return send(404, { error: "없음" });
      res.writeHead(200, { "content-type": "application/octet-stream" });
      return res.end(f);
    }
    if (p === "/api/agent/quota" && req.method === "POST") {
      const b = body() || {};
      const n = Number(b.n) || 1;
      if (this.quotaLeft < n) return send(200, { granted: 0 });
      this.quotaLeft -= n;
      return send(200, { granted: n });
    }
    if (p === "/api/agent/secrets" && req.method === "GET") return send(200, { secrets: this.secrets });
    m = /^\/api\/agent\/proposal\/([a-f0-9]{32})$/.exec(p);
    if (m && req.method === "POST") {
      const b = body() || {};
      this.proposalUpdates.push({ id: m[1], body: b });
      if (this.canceledProposals.has(m[1])) return send(409, { ok: false, cancel: true });
      return send(200, { ok: true });
    }
    if (m && req.method === "GET") return this.proposals[m[1]] ? send(200, this.proposals[m[1]]) : send(404, { error: "없는 경로" });
    // 에이전트는 공고 id 를 부호화해 보낸다 (lh:123 → lh%3A123). Worker 처럼 풀어서 본다
    const bp = p.startsWith("/api/agent/bids/") ? decodeURIComponent(p) : "";
    m = /^\/api\/agent\/bids\/([A-Za-z0-9:_-]{1,64})$/.exec(bp);
    if (m && req.method === "GET" && this.bidStatus) return send(this.bidStatus, { error: "시험 오류" });
    if (m && req.method === "GET") return this.bids[m[1]] ? send(200, { bid: this.bids[m[1]] }) : send(404, { error: "없는 경로" });
    m = /^\/api\/agent\/bids\/([A-Za-z0-9:_-]{1,64})\/summary$/.exec(bp);
    if (m && req.method === "PUT") {
      const b = body() || {};
      const st = this.summaryReplies.shift() || 200;
      if (st !== 200) return send(st, { error: "시험 응답" });
      const j = this.jobs.find((x) => x.id === b.job_id && x.status === "running" && x.type === "ai_summary" && x.payload.bid_id === m[1]);
      if (!j) return send(403, { error: "not claimed" });
      this.summaries.push({ bid: m[1], body: b });
      return send(200, { ok: true });
    }
    if (p === "/api/agent/prompts" && req.method === "GET") return send(200, { version: "v1", files: this.promptOverrides });
    m = /^\/api\/agent\/prompts\/([A-Za-z0-9_.-]{1,60})$/.exec(p);
    if (m && req.method === "POST" && this.rejectPrompts.includes(m[1])) return send(400, { error: "모르는 프롬프트 파일" });
    if (m && req.method === "POST") { this.promptDefaults[m[1]] = raw.toString("utf8"); return send(200, { ok: true }); }
    return send(404, { error: "없는 경로" });
  }
}
