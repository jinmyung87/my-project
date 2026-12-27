// Worker API 클라이언트 (/api/agent/*). 명세 3.2.
// - AGENT_TOKEN: 작업·행·파일·할당량
// - AGENT_SECRETS_TOKEN: GET /api/agent/secrets 에만
// 응답 본문은 로그에 남기지 않는다.

export class ApiError extends Error {
  constructor(status, msg, body) { super(msg); this.status = status; this.body = body; }
}

const ROWS_PER_CALL = 200;

/** 테이블 → DB 이름 (Worker ROW_SCOPE 와 같은 이름) */
export const TABLE_DB = Object.freeze({
  notices: "HIST", awards: "HIST", contracts: "HIST", stats_month: "HIST", companies: "HIST", concentration: "HIST", org_profile: "HIST", indstryty: "HIST",
  bidders: "HISTB", bidder_coverage: "HISTB",
  bids: "DB", prespecs: "DB", orderplans: "DB", bid_events: "DB", attachments: "DB",
});

export class WorkerApi {
  constructor({ baseUrl, token, secretsToken, agentId, fetchImpl = globalThis.fetch, timeoutMs = 60000 }) {
    this.base = String(baseUrl).replace(/\/+$/, "");
    this.token = token;
    this.secretsToken = secretsToken;
    this.agentId = agentId;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  async req(method, path, { body, token = this.token, raw = false, headers = {}, okStatuses = [200], timeoutMs = this.timeoutMs } = {}) {
    if (!token) throw new ApiError(0, "토큰이 설정되지 않았습니다 (.env 확인)");
    const h = { authorization: `Bearer ${token}`, "x-agent-id": this.agentId, ...headers };
    let payload = body;
    if (body !== undefined && !Buffer.isBuffer(body) && !(body instanceof Uint8Array)) {
      payload = JSON.stringify(body);
      h["content-type"] = "application/json";
    } else if (body !== undefined) {
      h["content-type"] ||= "application/octet-stream";
      h["content-length"] = String(body.length);
    }
    let res;
    try {
      res = await this.fetch(this.base + path, { method, headers: h, body: payload, signal: AbortSignal.timeout(timeoutMs), redirect: "error" });
    } catch (e) {
      throw new ApiError(0, `Worker 연결 실패: ${e.message}`);
    }
    if (raw) return res;
    if (res.status === 204) return { status: 204, data: null };
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!okStatuses.includes(res.status)) {
      const msg = (data && (data.error || data.message)) || `HTTP ${res.status}`;
      throw new ApiError(res.status, `${method} ${path.split("?")[0]} → ${res.status}: ${String(msg).slice(0, 200)}`, data);
    }
    return { status: res.status, data };
  }

  /** → { now, settings } . 409 이면 ApiError(409) */
  async hello(info) { return (await this.req("POST", "/api/agent/hello", { body: info })).data || {}; }

  /** → job | null */
  async claim(types) {
    const r = await this.req("POST", "/api/agent/claim", { body: { types, max: 1 }, okStatuses: [200, 204] });
    if (r.status === 204 || !r.data) return null;
    const job = r.data.job ?? null;
    if (job && typeof job.payload === "string") { try { job.payload = JSON.parse(job.payload); } catch { job.payload = {}; } }
    return job;
  }

  /** → { ok, cancel } */
  async heartbeat(id, progress) {
    return (await this.req("POST", `/api/agent/jobs/${encodeURIComponent(id)}/heartbeat`, { body: { progress: progress == null ? null : String(progress).slice(0, 500) } })).data || { ok: false, cancel: true };
  }

  async complete(id, { result = null, result_key = null, cost_usd = 0 } = {}) {
    return (await this.req("POST", `/api/agent/jobs/${encodeURIComponent(id)}/complete`, { body: { result, result_key, cost_usd } })).data;
  }

  /** cost_usd: 실패할 때까지 AI 에 쓴 비용. 월 예산에 들어가도록 0 보다 클 때만 함께 보낸다 */
  async fail(id, error, retryable, cost_usd = 0) {
    const cost = Number(cost_usd) || 0;
    return (await this.req("POST", `/api/agent/jobs/${encodeURIComponent(id)}/fail`, { body: { error: String(error).slice(0, 1000), retryable: !!retryable, ...(cost > 0 ? { cost_usd: cost } : {}) } })).data;
  }

  /** 행 쓰기 (200개씩 나눠 보낸다). → 보낸 행 수 */
  async rows(jobId, table, rows) {
    const db = TABLE_DB[table];
    if (!db) throw new ApiError(0, `알 수 없는 테이블: ${table}`);
    let sent = 0;
    for (let i = 0; i < rows.length; i += ROWS_PER_CALL) {
      const chunk = rows.slice(i, i + ROWS_PER_CALL);
      await this.req("POST", "/api/agent/rows", { body: { job_id: jobId, db, table, rows: chunk } });
      sent += chunk.length;
    }
    return sent;
  }

  /** → granted (0 이면 오늘 한도 소진) */
  async quota(service, op, n = 1) {
    const d = (await this.req("POST", "/api/agent/quota", { body: { service, op, n } })).data || {};
    return Number(d.granted ?? 0);
  }

  /** 파일 올리기. jobId: 이 파일이 속한, 이 에이전트가 맡은 작업 */
  async putFile(key, buf, jobId) {
    if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
    return (await this.req("PUT", `/api/agent/files?key=${encodeURIComponent(key)}&job=${encodeURIComponent(jobId || "")}`, { body: buf, timeoutMs: 10 * 60 * 1000 })).data;
  }

  /** → Buffer | null (없으면 null) */
  async getFile(key, jobId) {
    const res = await this.req("GET", `/api/agent/files?key=${encodeURIComponent(key)}&job=${encodeURIComponent(jobId || "")}`, { raw: true, timeoutMs: 10 * 60 * 1000 });
    if (res.status === 404) { await res.body?.cancel?.().catch(() => {}); return null; }
    if (res.status !== 200) { await res.body?.cancel?.().catch(() => {}); throw new ApiError(res.status, `GET files → ${res.status}`); }
    return Buffer.from(await res.arrayBuffer());
  }

  /** 관리자가 고친 프롬프트. → { version, files: { "system.md": { body, sha } } } (없으면 빈 값) */
  async prompts() {
    try { return (await this.req("GET", "/api/agent/prompts")).data || { version: "", files: {} }; }
    catch (e) { if (e.status === 404 || e.status === 405) return { version: "", files: {} }; throw e; }
  }

  /** 기본 프롬프트 파일 내용을 Worker 에 올린다 (/admin/prompts 가 기본값으로 보여 준다) */
  async putPromptDefault(name, text) {
    return (await this.req("POST", `/api/agent/prompts/${encodeURIComponent(name)}`, { body: Buffer.from(String(text), "utf8"), headers: { "content-type": "text/plain; charset=utf-8" } })).data;
  }

  /** 비밀값 (AGENT_SECRETS_TOKEN). → { NAME: value } */
  async secrets() {
    const d = (await this.req("GET", "/api/agent/secrets", { token: this.secretsToken })).data || {};
    const src = d.secrets ?? d;
    const out = {};
    if (Array.isArray(src)) for (const s of src) { if (s && s.name) out[s.name] = s.value; }
    else if (src && typeof src === "object") for (const [k, v] of Object.entries(src)) if (typeof v === "string") out[k] = v;
    return out;
  }

  async proposalUpdate(id, body) {
    return (await this.req("POST", `/api/agent/proposal/${encodeURIComponent(id)}`, { body })).data;
  }

  /** 제안서 정보: GET /api/agent/proposal/:id?job= → { proposal, bid }. Worker 에 아직 없으면 null */
  async proposalGet(id, jobId) {
    try { return (await this.req("GET", `/api/agent/proposal/${encodeURIComponent(id)}?job=${encodeURIComponent(jobId || "")}`)).data; }
    catch (e) { if (e.status === 404 || e.status === 405) return null; throw e; }
  }

  /** 공고 정보: GET /api/agent/bids/:id?job= → { bid }. Worker 에 아직 없으면 null */
  async bidGet(id, jobId) {
    try { return (await this.req("GET", `/api/agent/bids/${encodeURIComponent(id)}?job=${encodeURIComponent(jobId || "")}`)).data?.bid ?? null; }
    catch (e) { if (e.status === 404 || e.status === 405) return null; throw e; }
  }

  /**
   * AI 공고 요약 저장: PUT /api/agent/bids/:id/summary
   * bidId 는 호출하는 쪽이 [A-Za-z0-9:_-] 로 검사했다. ':' 을 %3A 로 바꾸면 Worker 의 경로 규칙과 맞지 않으므로 그대로 넣는다
   */
  async putSummary(bidId, body) {
    return (await this.req("PUT", `/api/agent/bids/${bidId}/summary`, { body })).data;
  }

  /** 투찰업체 수집 우선 대상 (관심 기관·분류·업체). 없으면 [] */
  async bidderTargets(day) {
    try { return (await this.req("GET", `/api/agent/bidder-targets?day=${encodeURIComponent(day)}`)).data?.targets ?? []; }
    catch (e) { if (e.status === 404 || e.status === 405) return []; throw e; }
  }
}
