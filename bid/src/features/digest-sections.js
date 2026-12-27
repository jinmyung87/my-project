// [WS4] 아침 메일 추가 구역 (명세 5.2): 사전규격·발주계획, 유찰·재공고, 재입찰 예상(계약 만료), 관심 업체 낙찰, 지원사업.
// 로그인 계정과 연결된 구독(subs.user_id)에만 붙인다. 이메일만 있는 구독은 예전 메일 그대로다.
//   prepare(env, subs, now)       하루치 자료를 한 번에 읽는다 (구독자마다 다시 읽지 않는다)
//   sectionsFor(ctx, sub, now)    구독 하나의 구역 목록 [{ key, title, count, html }]
//   eligFilter(ctx, sub, bids)    회사 정보(로그인 프로필, 없으면 구독에 적은 면허·시군구)로 판별하고, sub.elig=1 이면 '참가 어려움' 공고를 뺀다
//   lightCtx(env, now)            [출시 2] 판별만 할 때 쓰는 가벼운 준비 (구역 자료를 읽지 않는다)
// 모든 글자는 esc() 를 거친다. 공개 거부(company_optout) 업체는 관심 업체 구역에서 빼고, 계약 상대 이름은 가린다.
import { esc, won, kstNowStr, isPractice, kwHas } from "../util.js";
import { newPrespecs, newOrderplans, eventsSince, expiringContracts, childrenFor, EVENT_LABEL } from "../collect/read.js";
import { hasBinding } from "../platform.js";
import { judge, VERDICT_LABEL, profileFromSub, whyOf } from "./eligibility.js";
import { flags, loadProfile, optedOut, addDays } from "./common.js";
import { rebidInfo, corpName } from "./expiry.js";

export const SECTION_LABEL = { bids: "새 공고", prespec: "사전규격", plan: "발주계획", rebid: "유찰·재공고", expiry: "재입찰 예상", company: "관심 업체 낙찰", support: "지원사업" };
export const DEFAULT_SECTIONS = "bids,prespec,plan,rebid,expiry";
// /me 에서 저장한 값에는 이 표시를 붙인다. 그래야 사용자가 고른 목록이 우연히 열 기본값과 같아도 '모두 켬'으로 읽지 않는다
export const SAVED_MARK = "saved";
const PER = 10;
const ROWS_MAX = 2000; // 사전규격·발주계획·재입찰 예상을 한 번에 읽는 최대 행 수 (키워드 거르기 전)

/** 구독이 켠 구역. 열 기본값(처음 만든 그대로, 한 번도 저장 안 함)이면 모든 구역을 켠 것으로 본다 */
export function sectionsOf(sub) {
  const raw = String(sub?.sections ?? DEFAULT_SECTIONS).trim();
  if (!raw || raw === DEFAULT_SECTIONS) return new Set(Object.keys(SECTION_LABEL));
  return new Set(["bids", ...raw.split(",").map((s) => s.trim()).filter((s) => Object.hasOwn(SECTION_LABEL, s))]);
}

const split = (s) => String(s || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
/** 구독 키워드(+관심 키워드)로 거르는 함수. 키워드가 하나도 없으면 아무것도 고르지 않는다 */
export function matcher(keywords, extra = []) {
  const kws = [...split(keywords), ...extra.map((x) => String(x).toLowerCase())].map((k) => k.split(/\s+/).filter(Boolean)).filter((k) => k.length);
  return (text) => kws.length > 0 && kws.some((ws) => ws.every((w) => kwHas(String(text || "").toLowerCase(), w)));
}

/** 재입찰 예상 구역에서 이 구독이 볼 기간의 시작(이 날짜 '다음'부터). 처음 받는 구독은 "" (오늘부터 30일 전체) */
export const expiryFrom = (sub) => (sub?.last_sent ? addDays(kstNowStr(new Date(sub.last_sent)).slice(0, 10), 30) : "");

export async function prepare(env, subs, now = new Date()) {
  const f = await flags(env);
  const since = kstNowStr(new Date(now.getTime() - 3 * 864e5));
  const sinceIso = new Date(now.getTime() - 3 * 864e5).toISOString();
  const today = kstNowStr(now).slice(0, 10);
  const until = addDays(today, 30);
  const users = [...new Set(subs.map((s) => s.user_id).filter(Boolean))].slice(0, 500);
  const q = async (sql, ...a) => { try { return (await env.DB.prepare(sql).bind(...a).all()).results || []; } catch { return []; } };
  // 사전규격·발주계획: 가장 오래전에 메일을 받은 구독의 last_sent 이후 전부 (최대 3일, ROWS_MAX 행). 한 번 수집에 같은 first_seen 이
  // 수백 건 찍혀도 앞 200건만 남기지 않는다. 키워드 거르기는 구독마다 JS 에서 한다.
  const lasts = subs.map((s) => (s.last_sent ? kstNowStr(new Date(s.last_sent)) : since));
  const rowsSince = lasts.length ? lasts.reduce((a, b) => (a < b ? a : b)) : since;
  const fromRows = rowsSince > since ? rowsSince : since;
  // 재입찰 예상: 지난 메일 뒤로 '오늘+30일' 창에 새로 들어온 조각 (expiryFrom, until]. 정기 수신자는 창 끝부분만 보면 되므로
  // 끝에서부터(DESC) 읽고, 처음 받는 구독이 있으면 가까운 날짜부터(ASC) 따로 읽어 합친다.
  const froms = subs.map(expiryFrom);
  const regular = froms.filter(Boolean);
  const minFrom = regular.length ? regular.reduce((a, b) => (a < b ? a : b)) : "";
  const expiryQ = async () => {
    const [tail, head] = await Promise.all([
      minFrom && minFrom < until ? expiringContracts(env, addDays(minFrom, 1), until, ROWS_MAX, { order: "desc", max: ROWS_MAX }) : [],
      froms.some((x) => !x) ? expiringContracts(env, today, until, 200) : [],
    ]);
    const seen = new Set(), out = [];
    for (const c of [...head, ...tail]) if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
    return out.sort((a, b) => (a.rebid_dt < b.rebid_dt ? -1 : a.rebid_dt > b.rebid_dt ? 1 : 0));
  };
  const [prespecs, plans, events, contracts, support, watches] = await Promise.all([
    f.on("prespec") ? newPrespecs(env, fromRows, ROWS_MAX, ROWS_MAX) : [],
    f.on("orderplan") ? newOrderplans(env, fromRows, ROWS_MAX, ROWS_MAX) : [],
    f.on("rebid") ? eventsSince(env, sinceIso, ["nobid", "rebid", "renotice"], 200) : [],
    f.on("expiry") ? expiryQ() : [],
    f.on("bizinfo") ? q("SELECT id, name, org, dminstt, clse_dt, first_seen FROM bids WHERE src='bizinfo' AND ntce_dt >= ? ORDER BY ntce_dt DESC LIMIT 100", since.slice(0, 10)) : [],
    users.length ? q(`SELECT user_id, type, value, label FROM watches WHERE user_id IN (${users.map(() => "?").join(",")}) AND type IN ('kw','company') LIMIT 5000`, ...users) : [],
  ]);
  const byUser = new Map();
  for (const w of watches) { if (!byUser.has(w.user_id)) byUser.set(w.user_id, []); byUser.get(w.user_id).push(w); }
  // 관심 업체 낙찰: 모든 구독자의 관심 업체를 모아 한 번에 (winner_bizno 색인)
  const biznos = [...new Set(watches.filter((w) => w.type === "company").map((w) => w.value))].slice(0, 90);
  const hidden = await optedOut(env, [...biznos, ...contracts.map((c) => c.corp_bizno)]);
  let wins = [];
  if (f.on("competitors") && biznos.length && hasBinding(env, "HIST")) {
    const ok = biznos.filter((b) => !hidden.has(b));
    if (ok.length) {
      try {
        // 개찰일이 아니라 '우리가 낙찰을 알게 된 때'(updated_at, ISO) 로 고른다. 최종 낙찰은 개찰 뒤 며칠~몇 주 지나 등록되기 때문이다.
        // updated_at 은 낙찰자가 새로 생기거나 상태가 앞으로 갈 때만 바뀐다 (collect/tables.js). openg_dt 는 표시용
        wins = (await env.HIST.prepare(`SELECT winner_bizno, winner_nm, name, org, amt, rate, openg_dt, updated_at FROM awards WHERE winner_bizno IN (${ok.map(() => "?").join(",")}) AND updated_at >= ? ORDER BY updated_at DESC LIMIT 300`).bind(...ok, sinceIso).all()).results || [];
      } catch { wins = []; }
    }
  }
  return { env, f, now, today, since, sinceIso, prespecs, plans, events, contracts, support, wins, hidden, byUser, profiles: new Map() };
}

const rowsTable = (items) => `<table style="width:100%;border-collapse:collapse">${items.join("")}</table>`;
const row = (top, title, href, line) => `<tr><td style="padding:10px 4px;border-bottom:1px solid #e5e9ef">
  <div style="font-size:12px;color:#56616e">${top}</div>
  ${href ? `<a href="${href}" style="display:block;margin:2px 0;font-size:15px;font-weight:700;color:#16324f;text-decoration:none">${title}</a>` : `<div style="margin:2px 0;font-size:15px;font-weight:700;color:#16324f">${title}</div>`}
  ${line ? `<div style="font-size:13px;color:#1a2430">${line}</div>` : ""}</td></tr>`;
const block = (key, title, list, render, origin) => {
  if (!list.length) return null;
  const more = list.length > PER ? `<p style="font-size:13px;color:#56616e">외 ${list.length - PER}건은 <a href="${origin}/me#feed">내 정보</a>에서 확인하세요.</p>` : "";
  return { key, title, count: list.length, html: `<h3 style="margin:22px 0 4px;font-size:16px;color:#16324f">${esc(title)} ${list.length}건</h3>${rowsTable(list.slice(0, PER).map(render))}${more}` };
};

/** 구독 하나의 구역 목록. lastKst 이후 것만 (처음이면 3일 안) */
export function sectionsFor(ctx, sub, origin = "") {
  const on = sectionsOf(sub);
  const lastKst = sub.last_sent ? kstNowStr(new Date(sub.last_sent)) : ctx.since;
  const lastIso = sub.last_sent || ctx.sinceIso;
  const ws = ctx.byUser.get(sub.user_id) || [];
  const hit = matcher(sub.keywords, ws.filter((w) => w.type === "kw").map((w) => w.value));
  const kinds = new Set(split(sub.kinds || "물품,용역,공사"));
  const kindOk = (k) => !k || kinds.has(String(k).toLowerCase());
  const out = [];
  const tag = "?utm_source=bid-alert&amp;utm_medium=email&amp;utm_campaign=digest";
  if (on.has("prespec") && ctx.f.on("prespec")) {
    const l = ctx.prespecs.filter((x) => x.first_seen > lastKst && kindOk(x.kind) && hit(`${x.name} ${x.dminstt} ${x.org}`));
    out.push(block("prespec", "사전규격", l, (x) => row(`${esc(x.kind)} · ${esc(x.dminstt || x.org)}`, esc(x.name), "", `${x.budget ? `배정예산 <b>${esc(won(x.budget))}</b> · ` : ""}의견 마감 ${esc(String(x.opnin_clse_dt || "-").slice(0, 16))}`), origin));
  }
  if (on.has("plan") && ctx.f.on("orderplan")) {
    const l = ctx.plans.filter((x) => x.first_seen > lastKst && kindOk(x.kind) && hit(`${x.name} ${x.org} ${x.dept}`));
    out.push(block("plan", "발주계획", l, (x) => row(`${esc(x.kind)} · ${esc(x.org)}`, esc(x.name), "", `발주 예정 <b>${esc(x.order_ym || "-")}</b>${x.amount ? ` · ${esc(won(x.amount))}` : ""}${x.method ? ` · ${esc(x.method)}` : ""}`), origin));
  }
  if (on.has("rebid") && ctx.f.on("rebid")) {
    const l = ctx.events.filter((x) => x.at > lastIso && x.name && !isPractice(x) && kindOk(x.kind) && hit(`${x.name} ${x.dminstt} ${x.org}`));
    out.push(block("rebid", "유찰·재공고", l, (x) => row(`<b style="color:#b3141f">${esc(EVENT_LABEL[x.type] || x.type)}</b> · ${esc(x.dminstt || x.org)}`, esc(x.name), `${origin}/bid/${encodeURIComponent(x.bid_id)}${tag}`, `${x.detail ? `${esc(String(x.detail).slice(0, 80))} · ` : ""}${x.clse_dt ? `마감 ${esc(String(x.clse_dt).slice(0, 16))}` : ""}`), origin));
  }
  if (on.has("expiry") && ctx.f.on("expiry")) {
    // 재입찰 예상일이 '오늘+30일' 안으로 새로 들어온 계약만 (지난 메일 뒤로)
    const from = expiryFrom(sub);
    const until = addDays(ctx.today, 30);
    const l = ctx.contracts.filter((x) => (from ? x.rebid_dt > from : x.rebid_dt >= ctx.today) && x.rebid_dt <= until && hit(`${x.name} ${x.org}`));
    out.push(block("expiry", "재입찰 예상", l, (x) => { const i = rebidInfo(x, ctx.today); return row(`${esc(x.org)} · 계약 끝 ${esc(x.end_dt || "-")}`, esc(x.name), "", `${esc(i.label)}${x.amount ? ` · ${esc(won(x.amount))}` : ""} · 지금 업체 ${esc(corpName(x, ctx.hidden))}`); }, origin));
  }
  if (on.has("company") && ctx.f.on("competitors")) {
    const mine = new Set(ws.filter((w) => w.type === "company" && !ctx.hidden.has(w.value)).map((w) => w.value));
    const l = ctx.wins.filter((x) => mine.has(x.winner_bizno) && String(x.updated_at || "") > lastIso);
    out.push(block("company", "관심 업체 낙찰", l, (x) => row(`${esc(x.winner_nm)} · ${esc(String(x.openg_dt).slice(0, 10))}`, esc(x.name), "", `${esc(x.org)}${x.amt ? ` · ${esc(won(x.amt))}` : ""}${x.rate != null ? ` · 낙찰률 ${Number(x.rate).toFixed(2)}%` : ""}`), origin));
  }
  if (on.has("support") && ctx.f.on("bizinfo")) {
    const l = ctx.support.filter((x) => x.first_seen > lastKst && hit(`${x.name} ${x.org} ${x.dminstt}`));
    out.push(block("support", "지원사업", l, (x) => row(`기업마당 · ${esc(x.dminstt || x.org)}`, esc(x.name), `${origin}/bid/${encodeURIComponent(x.id)}${tag}`, x.clse_dt ? `마감 ${esc(String(x.clse_dt).slice(0, 16))}` : ""), origin));
  }
  return out.filter(Boolean);
}

/** [출시 2] 구역 자료 없이 참가자격 판별만 할 때의 준비물 (로그인 연결 구독이 하나도 없는 날) */
export async function lightCtx(env, now = new Date()) {
  return { env, f: await flags(env), now, profiles: new Map(), light: true };
}

/** 이 구독이 메일에서 참가자격을 판별할 조건을 스스로 적어 두었는지 (로그인 없이) */
export const hasSubProfile = (sub) => !!profileFromSub(sub);

/** 회사 정보가 있으면 판별 → { keep(b), verdict(b), why(b) }. 없으면 모두 통과.
 *  회사 정보: 로그인 계정에 연결된 구독은 그 계정의 회사 정보가 먼저, 없으면 구독에 적어 둔 면허·시군구(profileFromSub).
 *  keep: sub.elig=1 일 때만 '참가 어려움'을 뺀다. why: 결론과 같은 종류의 첫 사유 한 줄 */
export async function eligFilter(ctx, sub, bids) {
  const pass = { keep: () => true, verdict: () => "", why: () => "" };
  if (!ctx.f.on("eligibility")) return pass;
  let profile = null;
  if (sub.user_id) {
    if (!ctx.profiles.has(sub.user_id)) ctx.profiles.set(sub.user_id, await loadProfile(ctx.env, sub.user_id));
    profile = ctx.profiles.get(sub.user_id);
  }
  if (!profile) profile = profileFromSub(sub);
  if (!profile) return pass;
  const v = new Map();
  for (let i = 0; i < bids.length; i += 50) {
    const part = bids.slice(i, i + 50);
    const kids = await childrenFor(ctx.env, part.map((b) => b.id));
    for (const b of part) { const r = judge(b, profile, kids.get(b.id) || {}, ctx.now); v.set(b.id, { verdict: r.verdict, why: whyOf(r) }); }
  }
  return { keep: (b) => !sub.elig || v.get(b.id)?.verdict !== "no", verdict: (b) => v.get(b.id)?.verdict || "", why: (b) => v.get(b.id)?.why || "" };
}
export { VERDICT_LABEL };

// 예전 이름 (WS0 스텁): sections(env, sub) → 구역 목록
export async function sections(env, sub, now = new Date()) {
  const ctx = await prepare(env, [sub], now);
  return sectionsFor(ctx, sub, (env.SITE_URL || "").replace(/\/$/, ""));
}
