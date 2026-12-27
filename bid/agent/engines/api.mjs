// API 엔진: Anthropic Messages API 를 fetch 로 직접 부른다 (외부 패키지 없음. PC 에 npm 설치를 줄이려는 결정).
// - 스트리밍(SSE) 으로 받는다: 긴 출력에서도 HTTP 시간 초과가 나지 않게
// - thinking adaptive, output_config.effort (Opus 5.5 기본값은 medium 이라 명시한다)
// - 시스템 프롬프트와 "입력 자료"(RFP·회사자료 등 큰 덩어리)에 cache_control → 단계가 바뀌어도 같은 앞부분은 캐시 읽기
// - Opus·Sonnet 은 거절(refusal) 때 서버 쪽 대체 모델(fallbacks: "default", beta server-side-fallback-2026-07-01)
// - stop_reason 을 먼저 보고 내용을 읽는다. 비용 = usage × 가격표
// 응답 본문·키는 로그에 남기지 않는다.
import { costOf, EngineError, DEFAULT_MODEL, MODELS } from "./common.mjs";

export const API_VERSION = "2026-10-21";
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);

/** 요청 본문 만들기 (시험에서 직접 검사한다) */
export function buildRequest({ model = DEFAULT_MODEL, system, context, instruction, effort = "high", maxTokens = 64000 }) {
  if (!MODELS.includes(model)) model = DEFAULT_MODEL;
  const content = [];
  if (context) content.push({ type: "text", text: context, cache_control: { type: "ephemeral" } });
  content.push({ type: "text", text: instruction || "" });
  const body = {
    model, max_tokens: maxTokens, stream: true,
    thinking: { type: "adaptive" },
    output_config: { effort },
    system: [{ type: "text", text: system || "", cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content }],
  };
  const headers = { "content-type": "application/json", "anthropic-version": API_VERSION };
  if (FALLBACK_MODELS.has(model)) { body.fallbacks = "default"; headers["anthropic-beta"] = FALLBACK_BETA; }
  return { body, headers };
}

/** SSE 글 묶음을 이벤트로. → [{event, data}] 와 남은 조각 */
export function parseSse(buf) {
  const out = [];
  let rest = buf.replace(/\r\n/g, "\n");
  let i;
  while ((i = rest.indexOf("\n\n")) >= 0) {
    const chunk = rest.slice(0, i);
    rest = rest.slice(i + 2);
    let event = "message", data = "";
    for (const line of chunk.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (data) { try { out.push({ event, data: JSON.parse(data) }); } catch {} }
  }
  return { events: out, rest };
}

/** 스트림 이벤트들 → { text, model, stop_reason, usage } */
export function foldEvents(events, acc = { text: "", model: "", stop_reason: null, usage: {}, blocks: {} }) {
  for (const { data: d } of events) {
    if (d.type === "message_start") {
      acc.model = d.message?.model || acc.model;
      const u = d.message?.usage || {};
      for (const k of ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"]) acc.usage[k] = (acc.usage[k] || 0) + (u[k] || 0);
    } else if (d.type === "content_block_start") {
      acc.blocks[d.index] = d.content_block?.type || "";
      if (d.content_block?.type === "text" && d.content_block.text) acc.text += d.content_block.text;
    } else if (d.type === "content_block_delta") {
      if (d.delta?.type === "text_delta" && acc.blocks[d.index] === "text") acc.text += d.delta.text;
    } else if (d.type === "message_delta") {
      if (d.delta?.stop_reason) acc.stop_reason = d.delta.stop_reason;
      const u = d.usage || {};
      if (u.output_tokens != null) acc.usage.output_tokens = u.output_tokens;
      for (const k of ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"]) if (u[k] != null) acc.usage[k] = u[k];
    } else if (d.type === "error") {
      const t = d.error?.type || "error";
      throw new EngineError(t === "overloaded_error" ? "rate" : "network", `API 스트림 오류: ${t}`, { retryable: t === "overloaded_error" || t === "api_error" });
    }
  }
  return acc;
}

export class ApiEngine {
  constructor({ apiKey, baseUrl = "https://api.anthropic.com", fetchImpl = globalThis.fetch, effort = "high", maxTries = 3, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    this.name = "api";
    this.key = apiKey;
    this.base = String(baseUrl).replace(/\/+$/, "");
    this.fetch = fetchImpl;
    this.effort = effort;
    this.maxTries = maxTries;
    this.sleep = sleep;
    this.parallel = 4;
  }

  /** → { text, cost_usd, usage, model, stop_reason }. effort·maxTokens 를 주지 않으면 전과 같다 (엔진 기본 effort, 64000) */
  async run({ model, system, context, instruction, signal, timeoutMs = 20 * 60 * 1000, effort, maxTokens }) {
    if (!this.key) throw new EngineError("auth", "Anthropic API 키가 없습니다 (/admin/keys 에 넣어 주세요)");
    let last, spent = 0; // 끊기거나 취소된 호출에도 요금이 든다: 시도마다 더해 마지막 결과나 오류에 싣는다
    const bill = (e) => (spent > 0 ? Object.assign(e, { cost_usd: spent }) : e);
    for (let attempt = 1; attempt <= this.maxTries; attempt++) {
      try { const r = await this.once({ model, system, context, instruction, signal, timeoutMs, effort, maxTokens }); return { ...r, cost_usd: r.cost_usd + spent }; }
      catch (e) {
        last = e; spent += Number(e?.cost_usd) || 0;
        if (signal?.aborted) throw bill(new EngineError("aborted", "취소됨"));
        if (!(e instanceof EngineError) || !e.retryable || attempt === this.maxTries) throw bill(e);
        await this.sleep(Math.min(60000, 5000 * 2 ** (attempt - 1)));
        if (signal?.aborted) throw bill(new EngineError("aborted", "취소됨"));
      }
    }
    throw bill(last);
  }

  async once({ model, system, context, instruction, signal, timeoutMs, effort = this.effort, maxTokens }) {
    const { body, headers } = buildRequest({ model, system, context, instruction, effort, maxTokens });
    const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    let res;
    try {
      res = await this.fetch(`${this.base}/v1/messages`, { method: "POST", headers: { ...headers, "x-api-key": this.key }, body: JSON.stringify(body), signal: sig });
    } catch (e) {
      if (signal?.aborted) throw new EngineError("aborted", "취소됨");
      throw new EngineError("network", `API 연결 실패: ${e.message}`, { retryable: true });
    }
    if (res.status !== 200) {
      let msg = "";
      try { const j = await res.json(); msg = j?.error?.message || j?.error?.type || ""; } catch {}
      const s = res.status;
      if (s === 401 || s === 403) throw new EngineError("auth", `API 키가 거절되었습니다 (HTTP ${s})`);
      if (s === 429 || s === 529 || s >= 500) throw new EngineError("rate", `API 가 바쁩니다 (HTTP ${s})`, { retryable: true });
      throw new EngineError("request", `API 요청 오류 (HTTP ${s}): ${String(msg).slice(0, 200)}`);
    }
    const acc = { text: "", model: body.model, stop_reason: null, usage: {}, blocks: {} };
    const dec = new TextDecoder();
    let rest = "";
    try {
      for await (const chunk of res.body) {
        const r = parseSse(rest + dec.decode(chunk, { stream: true }));
        rest = r.rest;
        foldEvents(r.events, acc);
      }
      foldEvents(parseSse(rest + "\n\n").events, acc);
    } catch (e) {
      // 여기까지 읽은 사용량만큼은 요금이 들었다 (입력은 첫 이벤트에, 출력은 그때까지 알려 온 만큼)
      const err = e instanceof EngineError ? e : signal?.aborted ? new EngineError("aborted", "취소됨") : new EngineError("network", `API 스트림이 끊겼습니다: ${e.message}`, { retryable: true });
      throw Object.assign(err, { cost_usd: costOf(acc.model || body.model, acc.usage) });
    }
    const cost = costOf(acc.model || body.model, acc.usage);
    if (acc.stop_reason === "refusal") throw Object.assign(new EngineError("refusal", "AI 가 이 요청의 처리를 거절했습니다"), { cost_usd: cost });
    if (acc.stop_reason === "max_tokens") throw Object.assign(new EngineError("truncated", "출력이 길이 한도에서 잘렸습니다"), { cost_usd: cost });
    if (!acc.stop_reason) throw Object.assign(new EngineError("network", "응답이 끝나기 전에 끊겼습니다", { retryable: true }), { cost_usd: cost });
    return { text: acc.text, cost_usd: cost, usage: acc.usage, model: acc.model, stop_reason: acc.stop_reason };
  }
}
