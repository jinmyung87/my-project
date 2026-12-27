// 운영 감시: 오류 기록, 검색어 집계, 매일 아침 성과 집계(daily 테이블) + 운영자 보고 메일
import { esc, kstNowStr, bizInfo, UNSUB_WHY, NOT_PRACTICE } from "./util.js";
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

// D1 무료 요금제의 DB 하나 크기 한도. Cloudflare 안내 수치(500MB)를 옮겨 적은 것이며, 정확한 값은 Cloudflare 대시보드가 기준이다
export const D1_FREE_CAP = 500 * 1024 * 1024;
/** DB 크기(바이트) → { mb, pct, level: ""|"warn"|"bad" } (70% 부터 주의, 90% 부터 위험). 크기를 모르면 null */
export function dbUsage(bytes, cap = D1_FREE_CAP) {
  const b = Number(bytes);
  if (bytes == null || !Number.isFinite(b) || b < 0 || !(cap > 0)) return null;
  const pct = Math.round((b / cap) * 1000) / 10;
  return { mb: Math.round((b / 1024 / 1024) * 10) / 10, pct, level: pct >= 90 ? "bad" : pct >= 70 ? "warn" : "" };
}

// 비율(%)은 분모가 20 미만이면 계산하지 않는다(null). 적은 수로 좋아졌다·나빠졌다를 판단하지 않기 위해서다
const MIN_DENOM = 20;
const rate = (num, den) => (den >= MIN_DENOM ? Math.round((num / den) * 1000) / 10 : null);

/** 퍼널·코호트·출처·이탈 지표. 모두 '끝난 기간'만 센다: 오늘(진행 중인 날)은 넣지 않고, 코호트는 관찰 기간이 지난 신청일만 쓴다.
 *  읽기 전용 조회를 한 묶음(batch)으로 보낸다. 날짜는 KST, D-n 은 n일 전 */
export async function growthMetrics(env, now) {
  const dk = (d) => kstNowStr(new Date(now.getTime() - d * 864e5)).slice(0, 10);
  const iso = (d) => new Date(now.getTime() - d * 864e5).toISOString();
  const nowIso = now.toISOString(), q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  const res = await env.DB.batch([
    // 0 추적 시작 시각 (처음 한 번만 기록). 그 뒤의 결제만 주문과 대조한다
    q("INSERT INTO meta (k,v) VALUES ('track_since',?) ON CONFLICT(k) DO NOTHING", nowIso),
    // 1 방문 → 알림 페이지 → 폼 시작 → 신청 (7일, 28일)
    q("SELECT name, SUM(day >= ?1) AS d7, COUNT(*) AS d28 FROM events WHERE day BETWEEN ?2 AND ?3 AND name IN ('site_visited','alerts_viewed','form_started','subscribe_submitted') GROUP BY name", dk(7), dk(28), dk(1)),
    // 2 메일 확인율: 신청일 D-9..D-3
    q("SELECT name, COUNT(*) AS n FROM events WHERE cohort BETWEEN ? AND ? AND name IN ('subscribe_submitted','subscribe_confirmed') GROUP BY name", dk(9), dk(3)),
    // 3 체험 후 결제율: 신청일 D-40..D-12 (체험 7일 + 여유). 그보다 최근 신청은 pending
    q(`SELECT SUM(name='subscribe_confirmed' AND cohort BETWEEN ?1 AND ?2) AS trial, SUM(name='payment_completed' AND cohort BETWEEN ?1 AND ?2) AS paid,
        SUM(name='subscribe_confirmed' AND cohort > ?2) AS pending FROM events WHERE cohort >= ?1 AND prop='trial' AND name IN ('subscribe_confirmed','payment_completed')`, dk(40), dk(12)),
    // 4 재결제율: 첫 결제가 D-67..D-37 인 구독 중 결제가 또 있는 비율
    q("SELECT COUNT(*) AS buyers, COALESCE(SUM(c > 1),0) AS renewed FROM (SELECT MIN(paid_at) AS f, COUNT(*) AS c FROM orders WHERE status='paid' GROUP BY sub_id HAVING f BETWEEN ? AND ?)", iso(67), iso(37)),
    // 5 출처별 (28일)
    q("SELECT src, med, name, COUNT(*) AS n FROM events WHERE day BETWEEN ? AND ? AND name IN ('site_visited','subscribe_submitted','subscribe_confirmed','payment_completed') GROUP BY src, med, name ORDER BY n DESC LIMIT 300", dk(28), dk(1)),
    // 6 도착 페이지 (7일)
    q("SELECT land, COUNT(*) AS visitors, COALESCE(SUM(med='organic'),0) AS organic FROM events WHERE name='site_visited' AND day BETWEEN ? AND ? GROUP BY land ORDER BY visitors DESC LIMIT 10", dk(7), dk(1)),
    // 7 어디서 알게 되셨나요 (확인 시각 기준 28일)
    q("SELECT COALESCE(NULLIF(heard,''),'none') AS h, COUNT(*) AS n FROM subs WHERE confirmed_at >= ? GROUP BY h", iso(28)),
    // 8 봇 방문 (7일)
    q("SELECT bot, land, SUM(n) AS n FROM crawls WHERE day >= ? GROUP BY bot, land", dk(7)),
    // 9 이탈: 체험 중 / 확인 후 3일 넘게 메일 0통 / 최근 7일 만료
    q(`SELECT COALESCE(SUM(paid_until > ?1 AND NOT hp),0) AS trials_active,
        COALESCE(SUM(paid_until > ?1 AND NOT hp AND cat < ?2),0) AS trial_3d,
        COALESCE(SUM(paid_until > ?1 AND NOT hp AND cat < ?2 AND last_sent IS NULL AND day_sent IS NULL),0) AS trial_silent,
        COALESCE(SUM(paid_until BETWEEN ?3 AND ?1 AND NOT hp),0) AS expired_unpaid,
        COALESCE(SUM(paid_until BETWEEN ?3 AND ?1 AND hp),0) AS paid_expired
      FROM (SELECT paid_until, last_sent, day_sent, COALESCE(confirmed_at, created_at) AS cat, EXISTS(SELECT 1 FROM orders o WHERE o.sub_id=subs.id AND o.status='paid') AS hp FROM subs WHERE confirmed=1)`, nowIso, iso(3), iso(7)),
    // 10 수신 중단 (단계별 7일, 사유별 28일)
    q("SELECT prop, val, SUM(day >= ?1) AS d7, COUNT(*) AS d28 FROM events WHERE name='unsubscribed' AND day >= ?2 GROUP BY prop, val", dk(7), dk(28)),
    // 11·12 결제 이벤트와 결제 주문 대조 (추적 시작 이후, 최근 30일)
    q("SELECT COUNT(*) AS n FROM events WHERE name IN ('payment_completed','renewal_completed') AND at >= max(?, (SELECT v FROM meta WHERE k='track_since'))", iso(30)),
    q("SELECT COUNT(*) AS n FROM orders WHERE status IN ('paid','refunded') AND paid_at >= max(?, (SELECT v FROM meta WHERE k='track_since'))", iso(30)),
    // 13 결제한 구독 1건당 평균 결제 횟수
    q("SELECT COUNT(*) AS n, COUNT(DISTINCT sub_id) AS s FROM orders WHERE status='paid'"),
  ]);
  const R = (i) => res[i].results || [], F = (i) => R(i)[0] || {};
  const fun = Object.fromEntries(R(1).map((r) => [r.name, r]));
  const funnel = (k, days) => {
    const v = (name) => fun[name]?.[k] || 0;
    const o = { days, visitors: v("site_visited"), alerts_viewed: v("alerts_viewed"), form_started: v("form_started"), submitted: v("subscribe_submitted") };
    return { ...o, r_visit_alerts: rate(o.alerts_viewed, o.visitors), r_alerts_start: rate(o.form_started, o.alerts_viewed), r_start_submit: rate(o.submitted, o.form_started) };
  };
  const cc = Object.fromEntries(R(2).map((r) => [r.name, r.n]));
  const sub = cc.subscribe_submitted || 0, conf = cc.subscribe_confirmed || 0;
  const tp = F(3), rn = F(4);
  // 출처별: 방문자 많은 순 10개. 아침 메일로 돌아온 방문(src=bid-alert)도 그대로 보인다
  const bySrc = new Map();
  for (const r of R(5)) {
    const key = r.src + "|" + r.med;
    const o = bySrc.get(key) || { src: r.src, med: r.med, visitors: 0, submitted: 0, confirmed: 0, paid: 0 };
    o[{ site_visited: "visitors", subscribe_submitted: "submitted", subscribe_confirmed: "confirmed", payment_completed: "paid" }[r.name]] += r.n;
    bySrc.set(key, o);
  }
  const crawl = {};
  for (const r of R(8)) (crawl[r.bot] ||= {})[r.land] = r.n;
  const ch = F(9), unsub7 = { trial: 0, paid: 0, expired: 0 }, why = Object.fromEntries(["none", ...Object.keys(UNSUB_WHY)].map((k) => [k, 0]));
  for (const r of R(10)) {
    if (r.prop in unsub7) unsub7[r.prop] += r.d7 || 0;
    why[["none", ...Object.keys(UNSUB_WHY)][r.val] || "none"] += r.d28 || 0;
  }
  const ev = F(11).n || 0, ord = F(12).n || 0, ob = F(13);
  return {
    funnel_7d: funnel("d7", "D-7..D-1"), funnel_28d: funnel("d28", "D-28..D-1"),
    cohort_confirm: { cohort: "D-9..D-3", submitted: sub, confirmed: conf, rate: rate(conf, sub) },
    cohort_trial_paid: { cohort: "D-40..D-12", confirmed_trial: tp.trial || 0, paid: tp.paid || 0, rate: rate(tp.paid || 0, tp.trial || 0), pending: tp.pending || 0 },
    cohort_renewal: { first_paid: "D-67..D-37", buyers: rn.buyers || 0, renewed: rn.renewed || 0, rate: rate(rn.renewed || 0, rn.buyers || 0) },
    orders_per_buyer: (ob.s || 0) >= MIN_DENOM ? Math.round((ob.n / ob.s) * 100) / 100 : null,
    sources_28d: [...bySrc.values()].sort((a, b) => b.visitors - a.visitors || b.submitted - a.submitted).slice(0, 10),
    landings_7d: R(6),
    heard_28d: Object.fromEntries(R(7).map((r) => [r.h, r.n])),
    crawl_7d: crawl,
    churn: { trials_active: ch.trials_active || 0, trial_silent: ch.trial_silent || 0, trial_silent_share: rate(ch.trial_silent || 0, ch.trial_3d || 0),
      expired_7d_unpaid: ch.expired_unpaid || 0, paid_expired_7d_not_renewed: ch.paid_expired || 0, unsub_7d: unsub7, unsub_reasons_28d: why },
    track_check: { paid_orders: ord, paid_events: ev, ok: ord === ev },
  };
}

/** 지난 24시간 수치를 모아 daily 테이블에 저장하고 운영자에게 메일로 보낸다. opts.notes: 이상 신호에 덧붙일 문장.
 *  조회는 두 묶음(batch)으로 보낸다: 실행당 D1 질의 한도에서 저장·메일 기록까지 4번만 쓴다 (src/morning.js) */
export async function dailyReport(env, origin, now = new Date(), opts = {}) {
  const since = new Date(now.getTime() - 864e5), sinceIso = since.toISOString(), nowIso = now.toISOString();
  const day = kstNowStr(now).slice(0, 10);
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args), ago30 = new Date(now.getTime() - 30 * 864e5).toISOString();
  const res = await env.DB.batch([
    q(`SELECT COUNT(*) AS n FROM bids WHERE first_seen >= ? AND ${NOT_PRACTICE}`, kstNowStr(since)),
    q(`SELECT COUNT(*) AS n FROM bids WHERE (clse_dt = '' OR clse_dt >= ?) AND ntce_kind <> '취소공고' AND ${NOT_PRACTICE}`, kstNowStr(now)),
    q("SELECT v FROM meta WHERE k='last_sync'"),
    q("SELECT COUNT(*) AS n FROM subs WHERE created_at >= ?", sinceIso),
    q("SELECT COUNT(*) AS n FROM subs WHERE confirmed=1"),
    q("SELECT COUNT(*) AS n FROM subs WHERE confirmed=1 AND paid_until > ?", nowIso),
    q("SELECT COUNT(DISTINCT s.id) AS n FROM subs s JOIN orders o ON o.sub_id = s.id AND o.status='paid' WHERE s.paid_until > ?", nowIso),
    q("SELECT COUNT(*) AS n FROM subs WHERE confirmed=1 AND paid_until BETWEEN ? AND ?", nowIso, new Date(now.getTime() + 3 * 864e5).toISOString()),
    q("SELECT COUNT(*) AS n, COALESCE(SUM(price),0) AS won FROM orders WHERE status='paid' AND paid_at >= ?", sinceIso),
    q("SELECT COUNT(*) AS n, COALESCE(SUM(price),0) AS won FROM orders WHERE status='paid' AND paid_at >= ?", new Date(now.getTime() - 30 * 864e5).toISOString()),
    q("SELECT COUNT(*) AS n FROM orders WHERE status='refunded' AND created_at >= ?", new Date(now.getTime() - 30 * 864e5).toISOString()),
    q("SELECT COUNT(*) AS n FROM outbox WHERE created_at >= ? AND status IN ('sent','mock')", sinceIso),
    q("SELECT COUNT(*) AS n FROM outbox WHERE created_at >= ? AND status LIKE 'error%'", sinceIso),
    q("SELECT COUNT(*) AS n FROM logs WHERE level='error' AND at >= ?", sinceIso),
    q("SELECT COUNT(*) AS n FROM outbox WHERE subject LIKE '[입찰알리미] 이메일 확인 ·%' AND created_at >= ?", sinceIso),
    q("SELECT COUNT(*) AS n FROM subs WHERE confirmed=1 AND paid_until > ?1 AND paused_until > ?1", nowIso),
    // [WS4] PC 에이전트 상태: jobs.checkAgentHealth 가 남긴 meta 'agent_health' 를 보여 주기만 한다
    q("SELECT v FROM meta WHERE k='agent_health'"),
    q("SELECT area, msg, COUNT(*) AS n FROM logs WHERE level='error' AND at >= ? GROUP BY area, msg ORDER BY n DESC LIMIT 5", sinceIso),
    q("SELECT q, n, hits FROM searches WHERE day >= ? ORDER BY n DESC LIMIT 10", kstNowStr(since).slice(0, 10)),
    q("SELECT msg, COUNT(*) AS n FROM logs WHERE area='unsub' AND at >= ? GROUP BY msg ORDER BY n DESC LIMIT 10", ago30),
  ]);
  const rows = res.map((r) => r.results || []);
  const [bidsNew, bidsActive, lastSync, subsNew, subsConfirmed, subsActive, subsPaying, expiring, paid, paid30, refunded, mailOk, mailErr, errs, confirmMails, paused, health] = rows.map((r) => r[0] || {});
  const [topErr, topQ, unsubWhy] = rows.slice(17);
  const syncAgeMin = lastSync.v ? Math.round((now - new Date(lastSync.v)) / 60e3) : null;
  let agent = null;
  try { const v = health.v; agent = v ? JSON.parse(v) : null; } catch {}
  const m = {
    day, bids_new: bidsNew.n || 0, bids_active: bidsActive.n || 0, sync_age_min: syncAgeMin,
    subs_new: subsNew.n || 0, subs_confirmed: subsConfirmed.n || 0, subs_active: subsActive.n || 0, subs_paying: subsPaying.n || 0, subs_expiring_3d: expiring.n || 0,
    paid_24h: paid.n || 0, revenue_24h: paid.won || 0, paid_30d: paid30.n || 0, revenue_30d: paid30.won || 0, refunded_30d: refunded.n || 0,
    mail_ok: mailOk.n || 0, mail_err: mailErr.n || 0, errors: errs.n || 0, top_errors: topErr, top_searches: topQ,
    subs_paused: paused.n || 0, unsub_reasons: unsubWhy, confirm_mails: confirmMails.n || 0,
    agent: agent ? { state: agent.state, age_min: agent.age_min, queued: agent.queued, running: agent.running } : null,
  };
  // 퍼널·코호트·이탈 지표. 계산에 실패해도 기본 보고는 그대로 나간다
  let gm = null;
  try { gm = await growthMetrics(env, now); Object.assign(m, gm); } catch (e) { await logEvent(env, "warn", "report", e); }
  // 사람이 봐야 할 이상 신호
  const alerts = [...(opts.notes || [])];
  if (gm && !gm.track_check.ok) alerts.push(`결제 이벤트 ${gm.track_check.paid_events}건 ≠ 결제 주문 ${gm.track_check.paid_orders}건 (집계 오류 가능)`);
  if (syncAgeMin == null || syncAgeMin > 180) alerts.push(`공고 수집이 ${syncAgeMin == null ? "한 번도 안 됨" : `${syncAgeMin}분째 멈춤`}`);
  if (m.bids_new === 0) alerts.push("지난 24시간 새 공고 0건 (수집 오류 가능)");
  if (m.mail_err > 0) alerts.push(`메일 발송 실패 ${m.mail_err}건`);
  if (m.errors > 0) alerts.push(`오류 기록 ${m.errors}건`);
  if (m.confirm_mails >= 50) alerts.push(`확인 메일 ${m.confirm_mails}통 발송 (하루 한도 60통 근접)`);
  if (bizInfo(env).placeholder) alerts.push("사업자 정보(BIZ_INFO) 미입력: 결제가 막혀 있음");
  // 운영 DB 크기: 무료 한도(500MB)의 70% 를 넘으면 알린다. 넘기 전에 보관 기간(설정 retain_days)을 줄이거나 요금제를 바꿔야 한다
  try {
    const u = dbUsage(res[0]?.meta?.size_after);
    if (u) { m.db_mb = u.mb; m.db_pct = u.pct; if (u.level) alerts.push(`운영 DB 크기 ${u.mb}MB: 무료 요금제 한도 500MB 의 ${u.pct}% (/admin/settings 의 마감 공고 보관 기간 확인)`); }
  } catch {}
  if (agent && agent.state === "old" && agent.queued > 0) alerts.push(`PC 에이전트의 코드 해시가 달라 작업을 받지 못함 (기다리는 작업 ${agent.queued}개, PC 에서 update.ps1 실행)`);
  if (agent && agent.state === "down" && agent.queued > 0) alerts.push(`PC 에이전트 ${agent.age_min}분째 연결 없음 (기다리는 작업 ${agent.queued}개)`);
  m.alerts = alerts;
  await env.DB.prepare("INSERT INTO daily (day,json,created_at) VALUES (?1,?2,?3) ON CONFLICT(day) DO UPDATE SET json=?2, created_at=?3")
    .bind(day, JSON.stringify(m), nowIso).run();

  const b = bizInfo(env);
  if (b.placeholder || !b.email) return m;
  const w = (v) => Number(v).toLocaleString("ko-KR");
  const row = (k, v) => `<tr><td style="padding:6px 4px;border-bottom:1px solid #e5e9ef;color:#56616e">${k}</td><td style="padding:6px 4px;border-bottom:1px solid #e5e9ef;text-align:right;font-weight:700">${v}</td></tr>`;
  const pct = (v) => (v == null ? "자료 부족" : `${v}%`);
  const growthRows = !gm ? "" : [
    ["방문 → 알림 페이지 → 신청 (지난 7일)", `${w(gm.funnel_7d.visitors)}명 → ${w(gm.funnel_7d.alerts_viewed)}명 → ${w(gm.funnel_7d.submitted)}명`],
    ["메일 확인율 / 체험 후 결제율 / 재결제율", `${pct(gm.cohort_confirm.rate)} / ${pct(gm.cohort_trial_paid.rate)}${gm.cohort_trial_paid.pending ? ` (대기 ${gm.cohort_trial_paid.pending}명)` : ""} / ${pct(gm.cohort_renewal.rate)}`],
    ["체험 중 메일 0통 / 체험자", `${gm.churn.trial_silent}명 / ${gm.churn.trials_active}명`],
    ["가장 많이 들어온 경로 (28일)", gm.sources_28d.slice(0, 3).map((x) => `${esc(x.src)} (${w(x.visitors)}명)`).join(" · ") || "자료 부족"],
    ["검색엔진 봇 방문 (7일)", ["googlebot", "yeti", "bingbot", "daum", "ai"].map((b) => `${b} ${w(Object.values(gm.crawl_7d[b] || {}).reduce((a, x) => a + x, 0))}`).join(" · ")],
  ].map(([k, v]) => row(k, v)).join("");
  await sendEmail(env, b.email, `[입찰알리미 운영] ${day} · 매출 ${w(m.revenue_24h)}원 · 신규 ${m.subs_new}명${alerts.length ? ` · 확인 필요 ${alerts.length}건` : ""}`, emailShell(env, `
    <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">어제의 성과 (${day})</h2>
    ${alerts.length ? `<div style="padding:12px;border-radius:8px;background:#fdecea;border:1px solid #f3bcb6;color:#8a1c12;margin-bottom:12px"><b>확인 필요</b><br>${alerts.map(esc).join("<br>")}</div>` : `<p style="color:#1e8449;font-weight:700">이상 없음</p>`}
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${row("결제 (24시간)", `${m.paid_24h}건 · ${w(m.revenue_24h)}원`)}
      ${row("결제 (30일)", `${m.paid_30d}건 · ${w(m.revenue_30d)}원 (환불 ${m.refunded_30d}건)`)}
      ${row("신규 신청 (24시간)", `${m.subs_new}명`)}
      ${row("알림 받는 중", `${m.subs_active}명 (그중 유료 ${m.subs_paying}명${m.subs_paused ? `, 잠시 멈춤 ${m.subs_paused}명` : ""})`)}
      ${unsubWhy.length ? row("수신 중단 사유 (30일)", unsubWhy.map((x) => `${esc(UNSUB_WHY[x.msg] || x.msg)} ${x.n}`).join(" · ")) : ""}
      ${row("3일 안에 만료", `${m.subs_expiring_3d}명`)}
      ${growthRows}
      ${row("새 공고 / 진행 중", `${w(m.bids_new)}건 / ${w(m.bids_active)}건`)}
      ${row("메일 발송 성공 / 실패", `${m.mail_ok} / ${m.mail_err}`)}
      ${row("PC 에이전트", !agent ? "기록 없음" : `${esc({ ok: "정상", late: "늦음", down: "끊김", old: "업데이트 필요", none: "연결된 적 없음" }[agent.state] || agent.state)}${agent.age_min != null ? ` · ${agent.age_min}분 전` : ""} · 대기 ${w(agent.queued || 0)} · 실행 ${w(agent.running || 0)}`)}
    </table>
    ${topQ.length ? `<h3 style="margin:18px 0 4px;font-size:15px;color:#16324f">많이 찾은 검색어</h3><p style="font-size:14px;margin:0">${topQ.map((x) => `${esc(x.q)} (${x.n}회${x.hits === 0 ? ", 결과 없음" : ""})`).join(" · ")}</p>` : ""}
    ${topErr.length ? `<h3 style="margin:18px 0 4px;font-size:15px;color:#c0392b">오류</h3><p style="font-size:13px;margin:0">${topErr.map((x) => `[${esc(x.area)}] ${esc(x.msg.slice(0, 160))} × ${x.n}`).join("<br>")}</p>` : ""}`,
    origin ? `<a href="${origin}" style="color:#56616e">${esc(origin)}</a>` : ""));
  return m;
}
