// 구독 조건 매칭과 아침 이메일 발송
import { kstNowStr } from "./g2b.js";
import { esc, won, dday } from "./util.js";

const split = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

// 시/도 이름 정규화: "부산광역시 해운대구"·"부산" → "부산", "충청남도" → "충남"
const REGION_MAP = [
  ["충청북", "충북"], ["충청남", "충남"], ["전라북", "전북"], ["전북특별", "전북"], ["전라남", "전남"],
  ["경상북", "경북"], ["경상남", "경남"], ["강원", "강원"], ["제주", "제주"], ["세종", "세종"],
];
export function shortRegion(r) {
  const first = String(r || "").trim().split(/\s+/)[0];
  for (const [p, s] of REGION_MAP) if (first.startsWith(p)) return s;
  return first.slice(0, 2);
}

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
  return `<tr><td style="padding:10px 6px;border-bottom:1px solid #e5e9ef">
    <div style="font-size:12px;color:#6b7785">${esc(b.kind)} · ${esc(b.dminstt || b.org)} · ${esc(b.contract_method)}</div>
    <a href="${origin}/bid/${encodeURIComponent(b.id)}" style="font-weight:700;color:#1f3a5f;text-decoration:none">${esc(b.name)}</a>
    <div style="font-size:13px">추정가격 <b>${b.presmpt ? won(b.presmpt) : "-"}</b> · 마감 <b>${esc((b.clse_dt || "").slice(0, 16))}</b> <span style="color:#c0392b">${dday(b.clse_dt)}</span>${b.regions ? ` · 지역 ${esc(b.regions)}` : ""}</div>
  </td></tr>`;
}

export async function sendEmail(env, to, subject, html) {
  const now = new Date().toISOString();
  let status = "mock";
  if (env.EMAIL_MOCK !== "1") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html }),
    });
    status = res.ok ? "sent" : `error ${res.status}: ${(await res.text()).slice(0, 200)}`;
  }
  await env.DB.prepare("INSERT INTO outbox (to_email,subject,html,status,created_at) VALUES (?,?,?,?,?)").bind(to, subject, html, status, now).run();
  return status;
}

/** 매일 아침: 이용 중인 구독자에게 새 공고 + 마감 임박 공고 발송 */
export async function sendDigests(env, origin, now = new Date()) {
  const nowIso = now.toISOString();
  const nowKst = kstNowStr(now);
  const soonKst = kstNowStr(new Date(now.getTime() + 2 * 864e5));
  const { results: subs } = await env.DB.prepare(
    "SELECT * FROM subs WHERE confirmed=1 AND paid_until > ?").bind(nowIso).all();
  if (!subs.length) return 0;
  // 최근 3일 안에 들어온 공고만 후보로 (구독자별 last_sent 로 다시 거름)
  const since = kstNowStr(new Date(now.getTime() - 3 * 864e5));
  const { results: bids } = await env.DB.prepare(
    "SELECT id,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,budget,category,ntce_dt,clse_dt,regions,first_seen FROM bids WHERE first_seen >= ? OR (clse_dt BETWEEN ? AND ?)")
    .bind(since, nowKst, soonKst).all();
  let sent = 0;
  for (const s of subs) {
    const lastKst = s.last_sent ? kstNowStr(new Date(s.last_sent)) : since;
    const mine = bids.filter((b) => matches(s, b, nowKst));
    const fresh = mine.filter((b) => b.first_seen > lastKst).sort((a, b) => (a.clse_dt > b.clse_dt ? 1 : -1));
    const closing = mine.filter((b) => b.clse_dt >= nowKst && b.clse_dt <= soonKst && !fresh.includes(b));
    if (!fresh.length && !closing.length) continue;
    const daysLeft = Math.ceil((new Date(s.paid_until) - now) / 864e5);
    const html = `<div style="font-family:sans-serif;max-width:640px">
      <h2 style="color:#1f3a5f">오늘의 맞춤 입찰공고 ${fresh.length}건</h2>
      <p style="font-size:13px;color:#6b7785">조건: ${esc(s.keywords)}${s.region ? ` · 소재지 ${esc(s.region)}` : ""}</p>
      <table style="width:100%;border-collapse:collapse">${fresh.slice(0, 50).map((b) => bidRowHtml(b, origin)).join("")}</table>
      ${fresh.length > 50 ? `<p>외 ${fresh.length - 50}건은 <a href="${origin}/manage/${s.id}">내 알림 페이지</a>에서 확인하세요.</p>` : ""}
      ${closing.length ? `<h3 style="color:#c0392b">⏰ 48시간 내 마감 (${closing.length}건)</h3><table style="width:100%;border-collapse:collapse">${closing.slice(0, 20).map((b) => bidRowHtml(b, origin)).join("")}</table>` : ""}
      <p style="font-size:12px;color:#6b7785;margin-top:24px">이용 기간 ${daysLeft}일 남음 · <a href="${origin}/manage/${s.id}">조건 변경·연장·수신거부</a></p>
    </div>`;
    await sendEmail(env, s.email, `[입찰알리미] 맞춤 공고 ${fresh.length}건${closing.length ? ` · 마감임박 ${closing.length}건` : ""}`, html);
    await env.DB.prepare("UPDATE subs SET last_sent=? WHERE id=?").bind(nowIso, s.id).run();
    sent++;
  }
  // 만료 3일 전 연장 안내
  const { results: expiring } = await env.DB.prepare(
    "SELECT id,email,paid_until FROM subs WHERE confirmed=1 AND paid_until BETWEEN ? AND ?")
    .bind(new Date(now.getTime() + 2 * 864e5).toISOString(), new Date(now.getTime() + 3 * 864e5).toISOString()).all();
  for (const s of expiring) {
    await sendEmail(env, s.email, "[입찰알리미] 이용 기간이 3일 남았습니다",
      `<p>맞춤 입찰공고 알림 이용 기간이 ${esc(s.paid_until.slice(0, 10))}에 끝납니다.</p><p><a href="${origin}/manage/${s.id}">여기서 연장하기</a></p>`);
  }
  return sent;
}
