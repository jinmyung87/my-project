// 운영 감시: 오류 기록, 검색어 집계, 매일 아침 성과 집계(daily 테이블) + 운영자 보고 메일
import { esc, kstNowStr, bizInfo } from "./util.js";
import { sendEmail, emailShell } from "./alerts.js";

/** 오류·경고를 logs 테이블에 남긴다. 기록 자체가 실패해도 본 작업은 막지 않는다. */
export async function logEvent(env, level, area, msg) {
  console[level === "error" ? "error" : "log"](`[${area}]`, msg);
  try {
    await env.DB.prepare("INSERT INTO logs (at,level,area,msg) VALUES (?,?,?,?)")
      .bind(new Date().toISOString(), level, area, String(msg?.stack || msg).slice(0, 600)).run();
  } catch {}
}

/** 방문자가 무엇을 찾는지, 찾았는데 결과가 없었는지 집계한다 (업종 키워드 페이지를 늘릴 근거) */
export async function logSearch(env, q, hits) {
  try {
    await env.DB.prepare("INSERT INTO searches (day,q,n,hits) VALUES (?1,?2,1,?3) ON CONFLICT(day,q) DO UPDATE SET n=n+1, hits=?3")
      .bind(kstNowStr().slice(0, 10), q.toLowerCase().slice(0, 50), hits).run();
  } catch {}
}

const one = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).first()) || {};

/** 지난 24시간 수치를 모아 daily 테이블에 저장하고 운영자에게 메일로 보낸다 */
export async function dailyReport(env, origin, now = new Date()) {
  const since = new Date(now.getTime() - 864e5), sinceIso = since.toISOString(), nowIso = now.toISOString();
  const day = kstNowStr(now).slice(0, 10);
  const [bidsNew, bidsActive, lastSync, subsNew, subsConfirmed, subsActive, subsPaying, expiring, paid, paid30, refunded, mailOk, mailErr, errs] = await Promise.all([
    one(env, "SELECT COUNT(*) AS n FROM bids WHERE first_seen >= ?", kstNowStr(since)),
    one(env, "SELECT COUNT(*) AS n FROM bids WHERE (clse_dt = '' OR clse_dt >= ?) AND ntce_kind <> '취소공고'", kstNowStr(now)),
    one(env, "SELECT v FROM meta WHERE k='last_sync'"),
    one(env, "SELECT COUNT(*) AS n FROM subs WHERE created_at >= ?", sinceIso),
    one(env, "SELECT COUNT(*) AS n FROM subs WHERE confirmed=1"),
    one(env, "SELECT COUNT(*) AS n FROM subs WHERE confirmed=1 AND paid_until > ?", nowIso),
    one(env, "SELECT COUNT(DISTINCT s.id) AS n FROM subs s JOIN orders o ON o.sub_id = s.id AND o.status='paid' WHERE s.paid_until > ?", nowIso),
    one(env, "SELECT COUNT(*) AS n FROM subs WHERE confirmed=1 AND paid_until BETWEEN ? AND ?", nowIso, new Date(now.getTime() + 3 * 864e5).toISOString()),
    one(env, "SELECT COUNT(*) AS n, COALESCE(SUM(price),0) AS won FROM orders WHERE status='paid' AND paid_at >= ?", sinceIso),
    one(env, "SELECT COUNT(*) AS n, COALESCE(SUM(price),0) AS won FROM orders WHERE status='paid' AND paid_at >= ?", new Date(now.getTime() - 30 * 864e5).toISOString()),
    one(env, "SELECT COUNT(*) AS n FROM orders WHERE status='refunded' AND created_at >= ?", new Date(now.getTime() - 30 * 864e5).toISOString()),
    one(env, "SELECT COUNT(*) AS n FROM outbox WHERE created_at >= ? AND status IN ('sent','mock')", sinceIso),
    one(env, "SELECT COUNT(*) AS n FROM outbox WHERE created_at >= ? AND status LIKE 'error%'", sinceIso),
    one(env, "SELECT COUNT(*) AS n FROM logs WHERE level='error' AND at >= ?", sinceIso),
  ]);
  const { results: topErr } = await env.DB.prepare("SELECT area, msg, COUNT(*) AS n FROM logs WHERE level='error' AND at >= ? GROUP BY area, msg ORDER BY n DESC LIMIT 5").bind(sinceIso).all();
  const { results: topQ } = await env.DB.prepare("SELECT q, n, hits FROM searches WHERE day >= ? ORDER BY n DESC LIMIT 10").bind(kstNowStr(since).slice(0, 10)).all();
  const syncAgeMin = lastSync.v ? Math.round((now - new Date(lastSync.v)) / 60e3) : null;
  const m = {
    day, bids_new: bidsNew.n || 0, bids_active: bidsActive.n || 0, sync_age_min: syncAgeMin,
    subs_new: subsNew.n || 0, subs_confirmed: subsConfirmed.n || 0, subs_active: subsActive.n || 0, subs_paying: subsPaying.n || 0, subs_expiring_3d: expiring.n || 0,
    paid_24h: paid.n || 0, revenue_24h: paid.won || 0, paid_30d: paid30.n || 0, revenue_30d: paid30.won || 0, refunded_30d: refunded.n || 0,
    mail_ok: mailOk.n || 0, mail_err: mailErr.n || 0, errors: errs.n || 0, top_errors: topErr, top_searches: topQ,
  };
  // 사람이 봐야 할 이상 신호
  const alerts = [];
  if (syncAgeMin == null || syncAgeMin > 180) alerts.push(`공고 수집이 ${syncAgeMin == null ? "한 번도 안 됨" : `${syncAgeMin}분째 멈춤`}`);
  if (m.bids_new === 0) alerts.push("지난 24시간 새 공고 0건 (수집 오류 가능)");
  if (m.mail_err > 0) alerts.push(`메일 발송 실패 ${m.mail_err}건`);
  if (m.errors > 0) alerts.push(`오류 기록 ${m.errors}건`);
  m.alerts = alerts;
  await env.DB.prepare("INSERT INTO daily (day,json,created_at) VALUES (?1,?2,?3) ON CONFLICT(day) DO UPDATE SET json=?2, created_at=?3")
    .bind(day, JSON.stringify(m), nowIso).run();

  const b = bizInfo(env);
  if (b.placeholder || !b.email) return m;
  const w = (v) => Number(v).toLocaleString("ko-KR");
  const row = (k, v) => `<tr><td style="padding:6px 4px;border-bottom:1px solid #e5e9ef;color:#56616e">${k}</td><td style="padding:6px 4px;border-bottom:1px solid #e5e9ef;text-align:right;font-weight:700">${v}</td></tr>`;
  await sendEmail(env, b.email, `[입찰알리미 운영] ${day} · 매출 ${w(m.revenue_24h)}원 · 신규 ${m.subs_new}명${alerts.length ? ` · 확인 필요 ${alerts.length}건` : ""}`, emailShell(env, `
    <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">어제의 성과 (${day})</h2>
    ${alerts.length ? `<div style="padding:12px;border-radius:8px;background:#fdecea;border:1px solid #f3bcb6;color:#8a1c12;margin-bottom:12px"><b>확인 필요</b><br>${alerts.map(esc).join("<br>")}</div>` : `<p style="color:#1e8449;font-weight:700">이상 없음</p>`}
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${row("결제 (24시간)", `${m.paid_24h}건 · ${w(m.revenue_24h)}원`)}
      ${row("결제 (30일)", `${m.paid_30d}건 · ${w(m.revenue_30d)}원 (환불 ${m.refunded_30d}건)`)}
      ${row("신규 신청 (24시간)", `${m.subs_new}명`)}
      ${row("알림 받는 중", `${m.subs_active}명 (그중 유료 ${m.subs_paying}명)`)}
      ${row("3일 안에 만료", `${m.subs_expiring_3d}명`)}
      ${row("새 공고 / 진행 중", `${w(m.bids_new)}건 / ${w(m.bids_active)}건`)}
      ${row("메일 발송 성공 / 실패", `${m.mail_ok} / ${m.mail_err}`)}
    </table>
    ${topQ.length ? `<h3 style="margin:18px 0 4px;font-size:15px;color:#16324f">많이 찾은 검색어</h3><p style="font-size:14px;margin:0">${topQ.map((x) => `${esc(x.q)} (${x.n}회${x.hits === 0 ? ", 결과 없음" : ""})`).join(" · ")}</p>` : ""}
    ${topErr.length ? `<h3 style="margin:18px 0 4px;font-size:15px;color:#c0392b">오류</h3><p style="font-size:13px;margin:0">${topErr.map((x) => `[${esc(x.area)}] ${esc(x.msg.slice(0, 160))} × ${x.n}`).join("<br>")}</p>` : ""}`,
    origin ? `<a href="${origin}" style="color:#56616e">${esc(origin)}</a>` : ""));
  return m;
}
