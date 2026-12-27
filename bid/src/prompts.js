// [WS2] AI 제안서 프롬프트 저장소
// 기본 파일: agent/prompts/<이름> (PC 에이전트가 갖고 있다). Worker 는 파일을 읽을 수 없으므로 에이전트가 시작할 때
//   POST /api/agent/prompts/<이름> 으로 내용을 올려 두고(prompt_defaults), /admin/prompts 가 그것을 기본값으로 보여 준다.
// 관리자 수정본: settings 'prompt_<줄기>' (예: prompt_system, prompt_01_analyze, prompt_company_profile_example).
//   수정본이 있으면 에이전트는 GET /api/agent/prompts 로 받아 기본 파일 대신 쓴다. 없으면 자기 기본 파일을 쓴다.
// 이력: prompt_history (이름별 최근 30개). 파일이 아직 없거나 올라오지 않아도 오류 없이 "기본 파일 없음" 으로 보인다.
import { sha256Hex } from "./crypto.js";

export const PROMPT_FILES = ["system.md", "01_analyze.md", "02_outline.md", "03_section.md", "04_verify.md", "05_revise.md", "06_deck.md", "07_qna.md", "10_summary.md", "company_profile.example.json"];
export const PROMPT_LABEL = {
  "system.md": "공통 규칙 (모든 단계)", "01_analyze.md": "1단계 제안요청서 분석", "02_outline.md": "2단계 목차·전략", "03_section.md": "3단계 장별 본문",
  "04_verify.md": "4단계 검증", "05_revise.md": "5단계 고쳐 쓰기", "06_deck.md": "6단계 발표 자료", "07_qna.md": "7단계 예상 질문",
  "10_summary.md": "AI 공고 요약 (제안서와 별개)",
  "company_profile.example.json": "회사 정보 예시 (형식 안내)",
};
export const PROMPT_MAX = 200 * 1024;
export const isPromptName = (n) => PROMPT_FILES.includes(n);
export const promptKey = (name) => `prompt_${name.replace(/\.(md|json)$/, "").replace(/[^A-Za-z0-9]/g, "_")}`;
const KEY_TO_NAME = Object.fromEntries(PROMPT_FILES.map((n) => [promptKey(n), n]));

// 줄바꿈을 \n 으로 맞추고, 끝 공백 줄은 하나로
export const normBody = (s) => String(s ?? "").replace(/\r\n?/g, "\n");

export async function getDefaults(env) {
  try {
    const { results } = await env.DB.prepare("SELECT name, body, sha, updated_at FROM prompt_defaults").all();
    return Object.fromEntries(results.filter((r) => isPromptName(r.name)).map((r) => [r.name, r]));
  } catch { return {}; }
}
/** 관리자 수정본 { name: { body, sha, updated_at } } */
export async function getOverrides(env) {
  try {
    const keys = Object.keys(KEY_TO_NAME);
    const { results } = await env.DB.prepare(`SELECT k, v, updated_at FROM settings WHERE k IN (${keys.map(() => "?").join(",")})`).bind(...keys).all();
    const out = {};
    for (const r of results) out[KEY_TO_NAME[r.k]] = { body: r.v, sha: await sha256Hex(r.v), updated_at: r.updated_at };
    return out;
  } catch { return {}; }
}
/** 수정본 묶음의 판 번호 (에이전트가 바뀐 것을 알아채는 데 쓴다). 수정본이 없으면 "" */
export async function promptsVersion(env) {
  const o = await getOverrides(env);
  const names = Object.keys(o).sort();
  if (!names.length) return "";
  return (await sha256Hex(names.map((n) => `${n}:${o[n].sha}`).join("|"))).slice(0, 16);
}
/** 에이전트가 올린 기본 파일 저장. 바뀌지 않았으면 쓰지 않는다. → true(바뀜) */
export async function putDefault(env, name, body) {
  if (!isPromptName(name)) throw new Error("모르는 프롬프트 파일");
  const b = normBody(body);
  if (!b.trim() || b.length > PROMPT_MAX) throw new Error("빈 파일이거나 너무 큽니다");
  const sha = await sha256Hex(b);
  const r = await env.DB.prepare(`INSERT INTO prompt_defaults (name, body, sha, updated_at) VALUES (?1,?2,?3,?4)
    ON CONFLICT(name) DO UPDATE SET body=?2, sha=?3, updated_at=?4 WHERE prompt_defaults.sha <> ?3`).bind(name, b, sha, new Date().toISOString()).run();
  return !!r.meta?.changes;
}
async function addHistory(env, name, body, action, userId) {
  const sha = body == null ? "" : await sha256Hex(body);
  await env.DB.prepare("INSERT INTO prompt_history (name, body, sha, action, at, user_id) VALUES (?,?,?,?,?,?)")
    .bind(name, body, sha, action, new Date().toISOString(), userId ?? null).run();
  // 이름별 최근 30개만 남긴다
  await env.DB.prepare("DELETE FROM prompt_history WHERE name=?1 AND id NOT IN (SELECT id FROM prompt_history WHERE name=?1 ORDER BY id DESC LIMIT 30)").bind(name).run();
}
/** 수정본 저장. 기본 파일과 똑같으면 수정본을 지운다(되돌림). → "set" | "same" | "reverted" */
export async function setOverride(env, name, body, userId = null) {
  if (!isPromptName(name)) throw new Error("모르는 프롬프트 파일");
  const b = normBody(body);
  if (!b.trim()) throw new Error("빈 내용은 저장할 수 없습니다. 기본으로 되돌리기를 쓰세요");
  if (b.length > PROMPT_MAX) throw new Error("200KB 를 넘습니다");
  if (name.endsWith(".json")) { try { JSON.parse(b); } catch { throw new Error("JSON 형식이 아닙니다"); } }
  const def = (await getDefaults(env))[name];
  if (def && def.body === b) return (await revert(env, name, userId)) ? "reverted" : "same";
  const cur = (await getOverrides(env))[name];
  if (cur && cur.body === b) return "same";
  await env.DB.prepare("INSERT INTO settings (k, v, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v=?2, updated_at=?3")
    .bind(promptKey(name), b, new Date().toISOString()).run();
  await addHistory(env, name, b, "set", userId);
  return "set";
}
/** 수정본을 지우고 기본 파일로. 지웠으면 true */
export async function revert(env, name, userId = null) {
  if (!isPromptName(name)) throw new Error("모르는 프롬프트 파일");
  const r = await env.DB.prepare("DELETE FROM settings WHERE k=?").bind(promptKey(name)).run();
  if (r.meta?.changes) await addHistory(env, name, null, "revert", userId);
  return !!r.meta?.changes;
}
export async function history(env, name, limit = 30) {
  try {
    const { results } = await env.DB.prepare("SELECT id, name, sha, action, at, user_id, length(body) AS len FROM prompt_history WHERE name=? ORDER BY id DESC LIMIT ?").bind(name, limit).all();
    return results;
  } catch { return []; }
}
export async function historyBody(env, id) {
  try { return await env.DB.prepare("SELECT * FROM prompt_history WHERE id=?").bind(id).first(); } catch { return null; }
}

// ---------------------------------------------------------------- 줄 단위 비교 (관리 화면 표시용)
// → [{ op: " "|"+"|"-", line }]. 너무 크면 null
export function lineDiff(a, b, max = 800) {
  const x = normBody(a).split("\n"), y = normBody(b).split("\n");
  if (x.length > max || y.length > max) return null;
  const n = x.length, m = y.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { out.push({ op: " ", line: x[i] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: "-", line: x[i++] });
    else out.push({ op: "+", line: y[j++] });
  }
  while (i < n) out.push({ op: "-", line: x[i++] });
  while (j < m) out.push({ op: "+", line: y[j++] });
  return out;
}
