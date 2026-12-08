// [WS2] 운영자 알림 메일과 감사 기록(audit)
// 받는 사람: ADMIN_EMAIL(비밀값/변수) → 없으면 BIZ_INFO 의 이메일. 둘 다 없으면 logs 에 경고만 남긴다.
// 메일 본문에는 비밀값을 넣지 않는다 (이름·시각·IP 만). 같은 제목은 10분에 한 번만 보낸다 (폭주 방지).
import { sendEmail, emailShell } from "./alerts.js";
import { esc, bizInfo } from "./util.js";
import { logEvent } from "./monitor.js";

export const adminEmail = (env) => {
  const e = String(env?.ADMIN_EMAIL || bizInfo(env || {}).email || "").trim();
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e) ? e : "";
};

/** 운영자에게 메일. 보냈으면 true */
export async function notifyAdmin(env, subject, text) {
  try {
    const to = adminEmail(env);
    if (!to) { await logEvent(env, "warn", "notify", `운영자 메일 주소가 없어 알림을 보내지 못했습니다: ${String(subject).slice(0, 80)}`); return false; }
    // 같은 제목은 10분에 한 번만
    const recent = await env.DB.prepare("SELECT 1 FROM outbox WHERE to_email=? AND subject=? AND created_at > ? LIMIT 1")
      .bind(to, String(subject), new Date(Date.now() - 10 * 60e3).toISOString()).first().catch(() => null);
    if (recent) return false;
    const body = `<pre style="white-space:pre-wrap;font-family:inherit;font-size:14px">${esc(String(text))}</pre>`;
    const st = await sendEmail(env, to, String(subject).slice(0, 150), emailShell(env, body));
    return st === "sent" || st === "mock";
  } catch (e) {
    await logEvent(env, "warn", "notify", e?.message || e);
    return false;
  }
}

// ---------------------------------------------------------------- 감사 기록 (audit 테이블, migrations/0004_ws2.sql)
// action 예: secret_set, secret_delete, setting_set, prompt_set, prompt_revert, secret_fetch, user_beta, user_block, job_cancel, backfill_start
// 값(비밀값·프롬프트 본문)은 남기지 않는다. 테이블이 없으면 조용히 넘어간다.
export const reqIp = (req) => String(req?.headers?.get("cf-connecting-ip") || "").slice(0, 45);
export const reqCountry = (req) => String(req?.headers?.get("cf-ipcountry") || req?.cf?.country || "").slice(0, 8);
export async function audit(env, req, userId, action, target = "") {
  try {
    await env.DB.prepare("INSERT INTO audit (at, user_id, action, target, ip, country) VALUES (?,?,?,?,?,?)")
      .bind(new Date().toISOString(), userId ?? null, String(action).slice(0, 40), String(target).slice(0, 200), reqIp(req), reqCountry(req)).run();
  } catch {}
}
/** 바뀐 내용을 감사 기록에 남기고 운영자에게 메일 (값은 넣지 않는다) */
export async function auditAndNotify(env, req, user, action, target) {
  await audit(env, req, user?.id, action, target);
  const who = user ? `${user.provider}:${user.provider_id}` : "-";
  const when = new Date().toISOString();
  await notifyAdmin(env, `[입찰알리미 관리] ${action} ${String(target).slice(0, 60)}`,
    `관리 페이지에서 값이 바뀌었습니다.\n항목: ${action} ${target}\n시각(UTC): ${when}\n계정: ${who}\nIP: ${reqIp(req) || "-"} (${reqCountry(req) || "-"})\n본인이 바꾼 것이 아니면 바로 관리자 목록(ADMIN_*)과 세션을 점검하세요.`);
}
