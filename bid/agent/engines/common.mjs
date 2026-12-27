// 엔진 공용: 모델·가격표, 오류, 출력 읽기(JSON / Markdown + 구분자 JSON), 단계별 필수 키 검사.

export const MODELS = Object.freeze(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);
export const DEFAULT_MODEL = "claude-opus-5-5";
export const SUMMARY_MODEL = "claude-haiku-5-5"; // AI 공고 요약 기본값: MODELS 중 가장 싼 것

// 백만 토큰당 달러 (입력, 출력, 캐시 쓰기 5분, 캐시 읽기). 2026-12 기준 공개 가격.
// long: 프롬프트(입력 + 캐시 쓰기 + 캐시 읽기)가 over 토큰을 넘는 요청에 적용되는 가격. Haiku 5.5 만 있다 (Opus·Sonnet 은 길이와 상관없이 같다).
export const PRICES = Object.freeze({
  "claude-opus-5-5": { in: 4, out: 20, cw: 5, cr: 0.2 },
  "claude-sonnet-5-5": { in: 2, out: 10, cw: 2.5, cr: 0.1 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, cw: 0.125, cr: 0.01, long: { over: 100000, in: 0.5, out: 2.5, cw: 0.625, cr: 0.05 } },
});

/** 요청의 프롬프트 토큰 수 (캐시 쓰기·읽기 포함) */
export const promptTokens = (u = {}) => (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);

/** usage → 달러. 모르는 모델이면 Opus 가격으로 (비용을 적게 잡지 않게) */
export function costOf(model, u = {}) {
  let p = PRICES[model] || PRICES[DEFAULT_MODEL];
  if (p.long && promptTokens(u) > p.long.over) p = p.long;
  const m = 1e6;
  return ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out + (u.cache_creation_input_tokens || 0) * p.cw + (u.cache_read_input_tokens || 0) * p.cr) / m;
}

export class EngineError extends Error {
  /** code: refusal | truncated | budget | auth | rate | network | format | unavailable | aborted | cli */
  constructor(code, msg, { retryable = false } = {}) { super(msg); this.code = code; this.retryable = retryable; }
}

/** 코드펜스·앞뒤 설명을 걷어 내고 가장 바깥 JSON 객체를 읽는다. 실패하면 null */
export function parseJsonLoose(text) {
  const t = String(text ?? "").trim();
  const tryParse = (s) => { try { const v = JSON.parse(s); return v && typeof v === "object" ? v : null; } catch { return null; } };
  let v = tryParse(t);
  if (v) return v;
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && (v = tryParse(fence[1].trim()))) return v;
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a && (v = tryParse(t.slice(a, b + 1)))) return v;
  return null;
}

/** "본문 Markdown <!-- 표시 --> {JSON}" 나누기. → { md, meta } (meta 가 없거나 깨지면 null) */
export function splitDelimited(text, marker) {
  const t = String(text ?? "");
  const i = t.indexOf(`<!-- ${marker} -->`);
  if (i < 0) return { md: stripFence(t).trim(), meta: null };
  return { md: stripFence(t.slice(0, i)).trim(), meta: parseJsonLoose(t.slice(i + marker.length + 9)) };
}
function stripFence(s) {
  const m = String(s).trim().match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
  return m ? m[1] : String(s);
}

// 단계별 출력 형식과 꼭 있어야 하는 키 (코드가 검사한다. 프롬프트 파일이 바뀌어도 파싱이 깨지지 않게 최소한만)
export const STEP_OUTPUT = Object.freeze({
  "01_analyze": { kind: "json", required: ["meta", "requirements"] },
  "02_outline": { kind: "json", required: ["chapters"] },
  "03_section": { kind: "delimited", marker: "LEDGER_DELTA" },
  "04_verify": { kind: "json", required: ["findings"] },
  "05_revise": { kind: "delimited", marker: "REVISION_LOG" },
  "06_deck": { kind: "markdown" },
  "07_qna": { kind: "markdown" },
  "10_summary": { kind: "json", required: ["sections"] },
});

/** 엔진 결과 글 → 단계 결과. 형식이 틀리면 EngineError("format") */
export function readStepOutput(step, text) {
  const spec = STEP_OUTPUT[step] || { kind: "markdown" };
  if (spec.kind === "json") {
    const v = parseJsonLoose(text);
    if (!v) throw new EngineError("format", `${step}: JSON 을 읽지 못했습니다`, { retryable: true });
    const miss = (spec.required || []).filter((k) => !(k in v));
    if (miss.length) throw new EngineError("format", `${step}: 필요한 항목이 없습니다 (${miss.join(", ")})`, { retryable: true });
    return { json: v, text };
  }
  if (spec.kind === "delimited") {
    const { md, meta } = splitDelimited(text, spec.marker);
    if (!md) throw new EngineError("format", `${step}: 본문이 비었습니다`, { retryable: true });
    return { md, meta: meta || {}, text };
  }
  const md = stripFence(String(text ?? "")).trim();
  if (!md) throw new EngineError("format", `${step}: 본문이 비었습니다`, { retryable: true });
  return { md, text };
}
