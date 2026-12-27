// [WS4] 계약 만료·재입찰 예상 (명세 5.5). /expiring 은 로그인한 사람만, 색인 제외.
// 계약 끝나는 날(end_dt)·재입찰 예상일(rebid_dt = 끝나는 날 45일 전)·추정 정도(conf)는 WS1 수집기가 정한다.
// 여기서는 남은 날과 표시 글만 만든다 (rebidInfo 는 순수 함수, expiry.test.mjs).
import { esc, won, kwHas } from "../util.js";
import { expiringContracts } from "../collect/read.js";
import { hasBinding } from "../platform.js";
import { requireUser } from "../auth.js";
import { html } from "../http.js";
import { page, head, n } from "../feature-pages.js";
import { kstDay, addDays, optedOut, flags } from "./common.js";

export const CONF_LABEL = { high: "계약서의 기간", mid: "기간 글에서 계산", low: "계약일로부터 1년으로 가정" };
export const DISCLAIMER = "재입찰 예상일은 계약 기간에서 계산한 추정입니다. 기관 사정에 따라 공고 시기가 달라지거나 공고가 나오지 않을 수 있습니다.";
const DAY = 864e5;
const diff = (a, b) => Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / DAY);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));

/** 계약 한 건 → { rebidIn, endIn, label, conf, confLabel, soon } (today: "YYYY-MM-DD", KST) */
export function rebidInfo(c, today) {
  const rebid = isDay(c?.rebid_dt) ? c.rebid_dt : "", end = isDay(c?.end_dt) ? c.end_dt : "";
  const rebidIn = rebid ? diff(rebid, today) : null;
  const endIn = end ? diff(end, today) : null;
  let label = "예상일 모름";
  if (rebidIn != null) label = rebidIn < 0 ? (endIn != null && endIn >= 0 ? "재입찰 공고 시기" : "계약 끝남") : rebidIn === 0 ? "오늘 무렵 공고 예상" : `${rebidIn}일 뒤 공고 예상`;
  const conf = ["high", "mid", "low"].includes(c?.conf) ? c.conf : "";
  return { rebidIn, endIn, label, conf, confLabel: CONF_LABEL[conf] || "추정 근거 없음", soon: rebidIn != null && rebidIn <= 30 };
}

/** 공고 화면·메일에 쓰는 계약 상대 이름. 공개 거부 업체는 가린다 */
export const corpName = (c, hidden) => (hidden.has(c.corp_bizno) ? "(업체 요청으로 비공개)" : c.corp_nm || "-") + (Number(c.corp_n) > 1 ? ` 외 ${Number(c.corp_n) - 1}곳` : "");

const DAYS = [30, 60, 90];

async function expiringPage(req, env, c) {
  const need = requireUser(env, c);
  if (need) return need;
  const f = await flags(env);
  const sp = c.url.searchParams;
  const days = DAYS.includes(Number(sp.get("days"))) ? Number(sp.get("days")) : 60;
  const q = String(sp.get("q") || "").trim().slice(0, 40);
  const today = kstDay();
  let body;
  if (!f.on("expiry")) {
    body = `${head("계약 만료 예정")}<p class="notice">이 기능은 지금 꺼져 있습니다.</p>`;
  } else if (!hasBinding(env, "HIST")) {
    body = `${head("계약 만료 예정")}<p class="notice">과거 계약 자료를 아직 연결하지 않았습니다. 자료가 준비되면 이 화면에 나옵니다.</p>`;
  } else {
    let rows = await expiringContracts(env, addDays(today, -15), addDays(today, days), 200);
    if (q) { const k = q.toLowerCase(); rows = rows.filter((r) => kwHas(`${r.name} ${r.org}`.toLowerCase(), k)); }
    const hidden = await optedOut(env, rows.map((r) => r.corp_bizno));
    const tr = rows.slice(0, 100).map((r) => {
      const i = rebidInfo(r, today);
      return `<tr><td><b>${esc(r.name)}</b><div class="muted">${esc(r.org)}</div></td><td class="num">${r.amount ? esc(won(r.amount)) : "-"}</td><td>${esc(r.end_dt || "-")}</td><td><span class="elig ${i.soon ? "check" : "unknown"}">${esc(i.label)}</span><div class="muted">${esc(r.rebid_dt || "")} · ${esc(i.confLabel)}</div></td><td>${esc(corpName(r, hidden))}</td></tr>`;
    }).join("");
    body = `${head("계약 만료 예정", "용역 계약이 끝나기 45일 전을 재입찰 예상일로 잡았습니다. 지금 계약한 업체가 누구인지와 함께 봅니다.", '<a href="/me">내 정보</a> › <span>계약 만료 예정</span>')}
    <form class="card search-inline" method="get" action="/expiring" role="search">
      <label for="xq">공고명·기관</label><input id="xq" name="q" value="${esc(q)}" placeholder="예: 청사 청소">
      <label for="xd">기간</label><select id="xd" name="days">${DAYS.map((d) => `<option value="${d}"${d === days ? " selected" : ""}>${d}일 안</option>`).join("")}</select>
      <button class="btn sm">보기</button>
    </form>
    <section class="card"><h2>재입찰 예상 ${n(rows.length)}건${rows.length > 100 ? " (앞 100건)" : ""}</h2>
      ${rows.length ? `<div class="tablewrap"><table class="ledger"><thead><tr><th>계약</th><th>금액</th><th>계약 끝</th><th>재입찰 예상</th><th>지금 업체</th></tr></thead><tbody>${tr}</tbody></table></div>` : `<p class="empty-note">이 기간에 끝나는 계약이 없습니다. 기간을 넓혀 보세요.</p>`}
      <p class="disclaimer">${esc(DISCLAIMER)}</p></section>`;
  }
  return html(page(env, { title: "계약 만료 예정", body }), 200, { "cache-control": "no-store, private" });
}

export async function handle(req, env, c) {
  if (c.p === "/expiring" && c.m === "GET") return expiringPage(req, env, c);
  return null;
}
