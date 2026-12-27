// [AI 공고 요약] 요약이 완성되면 요청한 분의 기기로 바로 알림을 보낸다 (에이전트의 저장 응답 뒤, waitUntil 안에서).
// - 이 공고(차수)를 요청했고, 이용 중이고, 알림을 멈추지 않은 구독의 기기에만. 한 번에 DEVICES 대까지 (외부 호출 한도)
// - 밤 9시~아침 7시에는 보내지 않는다 (나중에 모아 보내지도 않는다. 요약 화면에서 볼 수 있다)
// - 알림에 관리 주소를 적지 않는다: /summary?bid=<공고번호> 가 그 기기의 쿠키로 요약 화면을 찾는다
// - 실패해도 예외를 내지 않는다. 보낸 수와 실패 수만 로그에 남긴다
import { hasEncKey } from "../crypto.js";
import { vapidKeys } from "../webpush.js";
import { logEvent } from "../monitor.js";
import { quietHours, ttlUntilNight } from "../push-send.js";
import { deliver, resultStmts, FAIL_MAX } from "./push.js";

export const DEVICES = 10;
/** bid = { id, no, name }. opts = { now, pushFetch } (시험용) → { off } 또는 { sent, failed, gone } */
export async function notifySummary(env, bid, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  try {
    const site = String(env.SITE_URL || "").replace(/\/$/, "");
    if (!hasEncKey(env) || !site) return { off: "key" };
    if (quietHours(now)) return { off: "quiet" };
    const nowIso = now.toISOString();
    const { results: devs } = await env.DB.prepare(`SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subs p WHERE p.fails < ${FAIL_MAX} AND p.sub_id IN (
        SELECT r.sub_id FROM summary_reqs r JOIN subs s ON s.id = r.sub_id
        WHERE r.bid_id=?1 AND s.confirmed=1 AND s.paid_until > ?2 AND (s.paused_until IS NULL OR s.paused_until <= ?2)) ORDER BY p.id LIMIT ${DEVICES}`).bind(bid.id, nowIso).all();
    if (!devs?.length) return { sent: 0, failed: 0, gone: 0 };
    const keys = await vapidKeys(env);
    if (!keys) return { off: "vapid" };
    const msg = { t: "AI 공고 요약이 준비되었습니다", b: String(bid.name || "이름 없는 공고").replace(/\s+/g, " ").slice(0, 80), u: `/summary?bid=${encodeURIComponent(bid.no)}` };
    const res = await Promise.all(devs.map(async (d) => ({ id: d.id, r: await deliver(env, keys, d, msg, { site, ttl: ttlUntilNight(now), now, fetchImpl: opts.pushFetch }).catch(() => ({ ok: false, gone: false, hard: false, status: "error" })) })));
    const sent = res.filter((x) => x.r.ok).length, gone = res.filter((x) => x.r.gone).length, failed = res.length - sent - gone, st = resultStmts(env, res, nowIso);
    if (st.length) await env.DB.batch(st);
    await logEvent(env, failed ? "warn" : "info", "push", `공고 요약 알림: 기기 ${sent}대에 보냄${failed ? ` · 실패 ${failed}대` : ""}${gone ? ` · 없어진 기기 ${gone}대 지움` : ""}`);
    return { sent, failed, gone };
  } catch (e) {
    try { await logEvent(env, "warn", "push", `공고 요약 알림을 보내지 못했습니다: ${String(e?.message || e).slice(0, 120)}`); } catch {}
    return { off: "error" };
  }
}
