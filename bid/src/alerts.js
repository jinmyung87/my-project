// 구독 조건 매칭과 아침 이메일 발송
import { esc, won, dday, kstNowStr, shortRegion, bizInfo } from "./util.js";

const split = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 정정공고가 나오면 이전 차수는 숨긴다 (같은 공고번호에 더 큰 차수가 있으면 제외)
export const LATEST = "NOT EXISTS (SELECT 1 FROM bids n WHERE n.no = bids.no AND n.ord > bids.ord)";

export function matches(sub, bid, nowStr = kstNowStr()) {
  if (bid.ntce_kind === "취소공고") return false;
  if (bid.clse_dt && bid.clse_dt < nowStr) return false;
  if (!split(sub.kinds || "물품,용역,공사").includes(bid.kind)) return false;
  const hay = `${bid.name} ${bid.category} ${bid.dminstt}`.toLowerCase();
  const kws = split(sub.keywords).map((k) => k.toLowerCase());
  if (kws.length && !kws.some((k) => hay.includes(k))) return false;
  if (split(sub.excludes).some((k) => hay.includes(k.toLowerCase()))) return false;
  const amt = bid.presmpt || bid.budget || 0;
  if (sub.min_amt && amt && amt < sub.min_amt) return false;
  if (sub.max_amt && amt && amt > sub.max_amt) return false;
  if (sub.region && bid.regions) {
    const allowed = split(bid.regions).map(shortRegion);
    if (!allowed.includes("전국") && !allowed.includes(shortRegion(sub.region))) return false;
  }
  return true;
}

export function bidRowHtml(b, origin) {
  const dd = dday(b.clse_dt);
  const hot = dd === "오늘 마감" || /^D-[1-3]$/.test(dd);
  return `<tr><td style="padding:12px 4px;border-bottom:1px solid #e5e9ef">
    <div style="font-size:12px;color:#56616e">${esc(b.kind)} · ${esc(b.dminstt || b.org)}${b.contract_method ? ` · ${esc(b.contract_method)}` : ""}</div>
    <a href="${origin}/bid/${encodeURIComponent(b.id)}" style="display:block;margin:2px 0 4px;font-size:15px;font-weight:700;color:#16324f;text-decoration:none">${esc(b.name)}</a>
    <div style="font-size:13px;color:#1a2430">추정가격 <b>${b.presmpt ? won(b.presmpt) : "-"}</b> · 마감 <b>${esc((b.clse_dt || "").slice(0, 16))}</b>
      ${dd ? `<span style="display:inline-block;padding:1px 7px;border-radius:6px;font-size:12px;font-weight:700;${hot ? "background:#c0392b;color:#fff" : "background:#eef1f5;color:#3b4a5a"}">${dd}</span>` : ""}${b.regions ? ` · 지역 ${esc(b.regions)}` : ""}</div>
  </td></tr>`;
}

/** 모든 메일 공통 틀: 상단 브랜드 바 + 본문 + 하단 발신자 정보 */
export function emailShell(env, inner, footerHtml = "") {
  const b = bizInfo(env);
  const biz = b.placeholder ? "" : `${esc(b.name)} · 대표 ${esc(b.owner)} · 사업자등록번호 ${esc(b.regno)}${b.email ? ` · ${esc(b.email)}` : ""}`;
  return `<div style="background:#f4f6f9;padding:20px 10px;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#1a2430;line-height:1.6">
  <div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #dfe5ec;border-radius:12px;overflow:hidden">
    <div style="background:#16324f;color:#fff;padding:14px 20px;font-weight:800;font-size:16px">입찰알리미 <span style="font-weight:400;font-size:12px;opacity:.8">나라장터 맞춤 공고 알림</span></div>
    <div style="padding:20px">${inner}</div>
    <div style="padding:14px 20px;border-top:1px solid #e5e9ef;font-size:12px;color:#56616e">${footerHtml}${footerHtml && biz ? "<br>" : ""}${biz}<br>입찰 참가 전 반드시 나라장터 원문 공고를 확인하세요.</div>
  </div></div>`;
}

export const emailButton = (href, label) =>
  `<p style="margin:18px 0"><a href="${href}" style="display:inline-block;background:#16324f;color:#fff;font-weight:700;padding:12px 22px;border-radius:8px;text-decoration:none">${label}</a></p>`;

export async function sendEmail(env, to, subject, html) {
  const now = new Date().toISOString();
  const mock = env.EMAIL_MOCK === "1";
  let status = "mock";
  if (mock) {
    if (/^https:/.test(env.SITE_URL || "")) console.error("EMAIL_MOCK=1 상태로 운영 중: 메일이 실제로 발송되지 않습니다");
  } else {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res;
      try {
        res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
          body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html }),
        });
      } catch (e) {
        status = `error fetch: ${String(e).slice(0, 150)}`;
        continue;
      }
      if (res.ok) { status = "sent"; break; }
      status = `error ${res.status}: ${(await res.text()).slice(0, 200)}`;
      // 일시적 오류(요청 과다·서버 오류)만 한 번 더 시도
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
        await sleep(Math.min(5, Number(res.headers.get("retry-after")) || 1) * 1000);
      } else break;
    }
  }
  // 본문은 테스트 모드에서만 보관한다 (운영에서는 수신자·제목·결과만 기록)
  await env.DB.prepare("INSERT INTO outbox (to_email,subject,html,status,created_at) VALUES (?,?,?,?,?)").bind(to, subject, mock ? html : "", status, now).run();
  return status;
}
export const delivered = (status) => status === "sent" || status === "mock";

const DIGEST_COLS = "id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,budget,category,ntce_dt,clse_dt,regions,first_seen";

/** 매일 아침: 이용 중인 구독자에게 새 공고 + 마감 임박 공고 발송 */
export async function sendDigests(env, origin, now = new Date()) {
  const price = Number(env.PRICE || 9900), payDays = Number(env.PAY_DAYS || 30);
  const nowIso = now.toISOString();
  const nowKst = kstNowStr(now);
  const soonKst = kstNowStr(new Date(now.getTime() + 2 * 864e5));
  const { results: subs } = await env.DB.prepare(
    "SELECT * FROM subs WHERE confirmed=1 AND paid_until > ?").bind(nowIso).all();
  let sent = 0;
  if (subs.length) {
    // 최근 3일 안에 들어온 공고만 후보로 (구독자별 last_sent 로 다시 거름)
    const since = kstNowStr(new Date(now.getTime() - 3 * 864e5));
    const { results: bids } = await env.DB.prepare(
      `SELECT ${DIGEST_COLS} FROM bids WHERE (first_seen >= ? OR (clse_dt BETWEEN ? AND ?)) AND ${LATEST}`)
      .bind(since, nowKst, soonKst).all();
    for (const s of subs) {
      const lastKst = s.last_sent ? kstNowStr(new Date(s.last_sent)) : since;
      const mine = bids.filter((b) => matches(s, b, nowKst));
      const fresh = mine.filter((b) => b.first_seen > lastKst).sort((a, b) => (a.clse_dt > b.clse_dt ? 1 : -1));
      const closing = mine.filter((b) => b.clse_dt >= nowKst && b.clse_dt <= soonKst && !fresh.includes(b));
      if (!fresh.length && !closing.length) continue;
      const daysLeft = Math.ceil((new Date(s.paid_until) - now) / 864e5);
      const manage = `${origin}/manage/${s.id}`;
      const table = (rows) => `<table style="width:100%;border-collapse:collapse">${rows.map((b) => bidRowHtml(b, origin)).join("")}</table>`;
      const inner = `
        ${fresh.length ? `<h2 style="margin:0 0 4px;font-size:19px;color:#16324f">오늘의 맞춤 입찰공고 ${fresh.length}건</h2>` : `<h2 style="margin:0 0 4px;font-size:19px;color:#c0392b">48시간 안에 마감되는 공고 ${closing.length}건</h2>`}
        <p style="margin:0 0 10px;font-size:13px;color:#56616e">내 조건: ${esc(s.keywords)}${s.region ? ` · 소재지 ${esc(s.region)}` : ""}</p>
        ${fresh.length ? table(fresh.slice(0, 50)) : ""}
        ${fresh.length > 50 ? `<p>외 ${fresh.length - 50}건은 <a href="${manage}">내 알림 페이지</a>에서 확인하세요.</p>` : ""}
        ${closing.length ? `${fresh.length ? `<h3 style="margin:22px 0 4px;font-size:16px;color:#c0392b">48시간 안에 마감 (${closing.length}건)</h3>` : ""}${table(closing.slice(0, 20))}` : ""}
        ${daysLeft <= 3 ? `<div style="margin-top:20px;padding:14px;border-radius:8px;background:#fff8e1;border:1px solid #f1d27a;font-size:14px"><b>이용 기간이 ${daysLeft}일 뒤 끝납니다.</b> 자동결제가 아니므로 직접 연장하셔야 알림이 계속됩니다. ${payDays}일 ${price.toLocaleString("ko-KR")}원이며, 지금 연장해도 남은 기간 뒤에 ${payDays}일이 더해집니다.<br><a href="${manage}" style="font-weight:700;color:#16324f">지금 연장하기 →</a></div>` : ""}`;
      const subject = fresh.length
        ? `[입찰알리미] ${fresh.length === 1 ? fresh[0].name.slice(0, 40) : `${fresh[0].name.slice(0, 24)} 외 ${fresh.length - 1}건`}${closing.length ? ` · 마감임박 ${closing.length}건` : ""}`
        : `[입찰알리미] 48시간 안에 마감되는 공고 ${closing.length}건`;
      const st = await sendEmail(env, s.email, subject,
        emailShell(env, inner, `이용 기간 ${daysLeft}일 남음 · <a href="${manage}" style="color:#56616e">조건 변경 · 연장 · 수신 중단</a>`));
      // 발송에 실패하면 last_sent 를 그대로 두어 다음 발송 때 다시 보낸다
      if (delivered(st)) {
        await env.DB.prepare("UPDATE subs SET last_sent=? WHERE id=?").bind(nowIso, s.id).run();
        sent++;
      }
      if (env.EMAIL_MOCK !== "1") await sleep(500); // 메일 서비스 초당 요청 제한 대비
    }
  }

  // 만료 안내: 3일 전, 그리고 마지막 날 (하루에 한 번만)
  const today = nowKst.slice(0, 10);
  const lastNotice = (await env.DB.prepare("SELECT v FROM meta WHERE k='last_expiry_notice'").first())?.v;
  if (lastNotice === today) return sent;
  await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('last_expiry_notice',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(today).run();
  const at = (d) => new Date(now.getTime() + d * 864e5).toISOString();
  for (const [from, to, label] of [[2, 3, "3일 뒤"], [0, 1, "오늘"]]) {
    const { results: expiring } = await env.DB.prepare(
      "SELECT id,email,paid_until FROM subs WHERE confirmed=1 AND paid_until BETWEEN ? AND ?").bind(at(from), at(to)).all();
    for (const s of expiring) {
      const until = kstNowStr(new Date(s.paid_until)).slice(0, 16);
      await sendEmail(env, s.email, `[입찰알리미] 이용 기간이 ${label} 끝납니다`,
        emailShell(env, `<h2 style="margin:0 0 8px;font-size:19px;color:#16324f">이용 기간이 ${label} 끝납니다</h2>
          <p>맞춤 입찰공고 알림 이용 기간이 <b>${esc(until)}</b>에 끝납니다. 자동결제가 아니므로, 연장하지 않으면 알림이 조용히 멈춥니다(요금은 청구되지 않습니다).</p>
          <ul style="padding-left:18px;margin:8px 0"><li>${payDays}일 이용권 ${price.toLocaleString("ko-KR")}원 (1회 결제)</li><li>지금 연장해도 남은 기간 뒤에 ${payDays}일이 더해집니다</li><li>저장한 조건은 그대로 유지됩니다</li></ul>
          ${emailButton(`${origin}/manage/${s.id}`, "이용 기간 연장하기")}`));
    }
  }
  return sent;
}
