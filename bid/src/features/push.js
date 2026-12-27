// [바로 알림] 휴대폰·PC 바로 알림(웹 푸시)을 켠 기기 관리. 서류함(saved.js)처럼 로그인 없이 관리 주소로 쓴다.
//   GET  /sw.js                          서비스 워커: 알림을 띄우고, 누르면 이 사이트의 주소를 여는 일만 한다 (화면을 저장해 두지 않는다)
//   GET  /manifest.webmanifest           홈 화면에 추가할 때 쓰는 정보 (?here=1: 시작 주소를 적지 않는다 → 관리 페이지를 추가하면 그 페이지가 열린다)
//   GET  /icon-192.png, /icon-512.png    홈 화면·알림 아이콘
//   GET  /manage[?since=<분>]            쿠키의 관리 주소로 알림 관리 페이지를 찾아 보낸다 (알림을 눌렀을 때. 알림 내용에 관리 주소를 적지 않기 위해서)
//   POST /api/sub/<id>/push              이 브라우저에서 켜기 { endpoint, p256dh, auth }. 켜면 이 브라우저의 관리 주소 쿠키도 이 알림으로 바꾼다
//                                        (알림을 누르면 쿠키로 화면을 찾으므로, 쿠키가 다른 알림에 묶여 있으면 남의 화면이 열린다)
//   POST /api/sub/<id>/push-del          기기 하나 지우기 (id = 목록의 번호, 또는 endpoint = 이 브라우저)
//   POST /api/sub/<id>/push-test         켜 둔 기기에 시험 알림 보내기
// 켜기와 시험은 이용 기간(체험 포함)에만 된다. 지우기는 언제든 된다. APP_ENC_KEY 가 없으면 기능 전체를 숨긴다 (VAPID 키를 둘 곳이 없다).
// 매시 발송은 src/push-send.js, 암호화·서명은 src/webpush.js 에 있다.
import { esc, kstNowStr } from "../util.js";
import { PRIVATE, SEC, json, html, text, limited, originOf } from "../http.js";
import { layout } from "../layout.js";
import { sha256Hex, hasEncKey } from "../crypto.js";
import { cleanEndpoint, cleanKeys, deviceName, vapidKeys, sendPush } from "../webpush.js";
import { formOf, see, subFromCookie, subBinding, subCookie } from "./common.js";
import { isLive, subById } from "./saved.js";
import { iconPng } from "../icons.js";

export const DEVICE_MAX = 5;
// 이어진 실패 점수: 잠깐의 오류(연결 실패·요청 과다·서버 오류) 1점, 거절 5점. FAIL_MAX 점이 되면 더 보내지 않는다 (목록에는 '멈춤'으로 남는다)
export const FAIL_MAX = 25, FAIL_SOFT = 1, FAIL_HARD = 5;
// 멈춘 기기는 마지막으로 받은 날부터 이만큼 지나면 주소를 지운다 (index.js 의 cleanup)
export const DEAD_DAYS = 30;
/** 이 서버에서 바로 알림을 쓸 수 있는지. 안내 문구를 보일지도 이 값으로 정한다 */
export const pushOn = (env) => hasEncKey(env);
/** 이 구독에 지금 알림을 받을 수 있는 기기가 있는지 (서버가 준비되지 않았으면 읽지 않는다) */
export async function hasDevice(env, subId) {
  if (!pushOn(env)) return false;
  try { return !!(await env.DB.prepare("SELECT 1 FROM push_subs WHERE sub_id=? AND fails < ? LIMIT 1").bind(subId, FAIL_MAX).first()); } catch { return false; }
}

export const PUSH_WHEN = "공고를 받아 온 뒤 보통 한 시간 안에 알려 드립니다. 밤 9시부터 아침 7시까지는 모아서 아침에 보냅니다.";
const NO_KEY = "지금은 바로 알림을 쓸 수 없습니다. 메일 알림은 그대로 나갑니다.";
const LIMIT_MSG = "요청이 너무 많습니다. 10분 뒤 다시 시도해 주세요.";

// ---------------------------------------------------------------- 서비스 워커와 홈 화면 파일
// 알림 내용: { t: 제목, b: 본문, u: 열 주소 }. 주소는 이 사이트 것만 연다. 내용을 읽지 못해도 알림은 띄운다 (띄우지 않으면 브라우저가 권한을 거둔다)
export const SW_JS = `// 입찰알리미 바로 알림. 알림을 띄우고 눌렀을 때 화면을 여는 일만 한다 (화면을 저장하거나 요청을 가로채지 않는다)
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json() || {}; } catch (x) {}
  const s = (v, or) => (typeof v === "string" && v ? v : or);
  e.waitUntil(self.registration.showNotification(s(d.t, "입찰알리미"), { body: s(d.b, "새 소식이 있습니다."), icon: "/icon-192.png", lang: "ko", data: { u: s(d.u, "/manage") } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const home = new URL("/manage", self.location.origin);
  let u = home;
  try { u = new URL(String((e.notification.data || {}).u || "/manage"), self.location.origin); } catch (x) {}
  if (u.origin !== self.location.origin) u = home;
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((l) => {
    const open = l.find((c) => c.url === u.href && "focus" in c);
    return open ? open.focus() : self.clients.openWindow(u.href);
  }));
});
`;
const manifest = (here) => JSON.stringify({
  name: "입찰알리미", short_name: "입찰알리미", lang: "ko", ...(here ? {} : { start_url: "/" }), scope: "/", display: "standalone",
  background_color: "#ffffff", theme_color: "#16324f",
  icons: [192, 512].map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any maskable" })),
});

// ---------------------------------------------------------------- 관리 페이지 구역
/** 관리 페이지에 보일 자료 → { key: 공개키 또는 "", devices } 또는 null(숨김).
 *  처음 부르는 때에 서버의 VAPID 키가 만들어진다. 키를 풀 수 없으면 새로 켜기는 막고, 이미 있는 기기를 지우는 것만 남긴다 */
export async function pushInfo(env, s) {
  if (!s?.confirmed || !pushOn(env)) return null;
  try {
    const { results } = await env.DB.prepare("SELECT id, endpoint_hash, endpoint, created_at, last_ok, fails FROM push_subs WHERE sub_id=? ORDER BY id LIMIT 20").bind(s.id).all();
    const keys = await vapidKeys(env, { create: true });
    return keys || results.length ? { key: keys?.pub || "", devices: results } : null;
  } catch { return null; }
}
const when = (iso) => (Number.isFinite(Date.parse(iso || "")) ? kstNowStr(new Date(iso)).slice(5, 16) : "");
const count = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 99 ? n : 0; };
const BOUND = " 다른 알림에 연결되어 있던 이 브라우저의 서류함·투찰 장부 버튼도 이제 이 알림으로 열립니다.";
/** 결과 안내. 주소에 붙은 값(?push=…)은 정해진 것만 받는다 */
function notice(q) {
  const k = q?.get("push") || "", n = count(q?.get("n")), bad = count(q?.get("f"));
  const t = { on: ["ok", "이 기기에서 바로 알림을 켰습니다."], moved: ["ok", "이 기기에서 바로 알림을 켰습니다. 한 기기는 알림 하나에만 이어지므로, 이 기기로 받던 다른 알림의 바로 알림은 꺼졌습니다."], off: ["ok", "그 기기의 바로 알림을 껐습니다."],
    test: n ? ["ok", `시험 알림을 ${n}대에 보냈습니다. 1분 안에 뜨지 않으면 기기의 알림 설정(방해 금지 포함)을 확인해 주세요.${bad ? ` ${bad}대에는 보내지 못했습니다.` : ""}`]
      : ["err", "시험 알림을 보내지 못했습니다. 그 기기에서 이 페이지를 열어 다시 켜 주세요."] }[k];
  const bound = (k === "on" || k === "moved") && q.get("b") === "1" ? BOUND : "";
  return Object.hasOwn({ on: 1, moved: 1, off: 1, test: 1 }, k) ? `<p class="notice ${t[0]}" role="status">${esc(t[1] + bound)}</p>` : "";
}
/** 관리 페이지의 '바로 알림' 카드. info = pushInfo() 의 결과(없으면 ""), q = 주소의 쿼리(결과 안내), basis = 기초금액 자료가 실제로 들어오고 있는지(has.basis: 아닐 때는 약속하지 않는다) */
export function pushCard(s, info, q = null, { basis = false } = {}) {
  if (!info) return "";
  const id = esc(s.id), live = isLive(s), l = info.devices;
  const row = (d) => {
    const dead = d.fails >= FAIL_MAX;
    return `<li data-dev="${esc(String(d.endpoint_hash).slice(0, 16))}"><b>${esc(deviceName(d.endpoint))}</b> <span class="muted" data-me></span>
      <span class="muted">${esc(when(d.created_at))}에 켬${d.last_ok ? ` · 마지막 알림 ${esc(when(d.last_ok))}` : ""}</span>${dead ? ' <b class="warn">알림이 계속 전달되지 않아 멈췄습니다. 그 기기에서 다시 켜 주세요.</b>' : ""}
      <form method="post" action="/api/sub/${id}/push-del" style="margin:6px 0 0"><input type="hidden" name="id" value="${esc(d.id)}"><button class="btn ghost sm">이 기기 지우기</button></form></li>`;
  };
  const can = live && info.key, paused = !!(s.paused_until && Date.parse(s.paused_until) > Date.now());
  return `<section class="card" id="push-card"><h2>바로 알림 (휴대폰·PC) <span class="muted">${l.length}대 / 최대 ${DEVICE_MAX}대</span></h2>
    ${notice(q)}
    <p>메일과 별도로, 조건에 맞는 새 공고와 정정·취소${basis ? ", 서류함 공고의 기초금액 공개" : ""}를 휴대폰이나 PC 화면의 알림으로 받습니다. ${esc(PUSH_WHEN)} 메일은 지금처럼 그대로 갑니다.</p>
    ${!live ? `<p class="notice warnbox">이용 기간이 끝나 바로 알림을 보내지 않습니다. 켜 둔 기기는 그대로 남아 있고, 연장하면 다시 보냅니다.</p>` : !info.key ? `<p class="notice warnbox">${esc(NO_KEY)}</p>` : paused ? `<p class="notice warnbox">알림을 잠시 멈춘 동안에는 바로 알림도 쉽니다.</p>` : ""}
    ${can ? `<div id="push" data-key="${esc(info.key)}" data-api="/api/sub/${id}/push" data-back="/manage/${id}">
      <div id="push-onbox" hidden><p style="margin:12px 0 0"><button type="button" class="btn sm" id="push-on">이 기기에서 켜기</button></p></div>
      <div id="push-offbox" hidden><p style="margin:12px 0 0"><button type="button" class="btn ghost sm" id="push-off">이 기기에서 끄기</button></p></div>
      <p class="muted" id="push-no" hidden data-no="지금 쓰는 브라우저는 바로 알림을 지원하지 않습니다. 메일 알림은 그대로 받으실 수 있습니다." data-ios="아이폰·아이패드(iOS 16.4 이상)에서는 사파리의 공유 버튼에서 [홈 화면에 추가]로 이 페이지를 추가한 뒤, 홈 화면에 생긴 아이콘으로 열면 켤 수 있습니다."></p>
      <p class="notice" id="push-msg" role="status" aria-live="polite"></p>
      <noscript><p class="muted">바로 알림을 켜려면 브라우저의 자바스크립트가 필요합니다.</p></noscript></div>` : ""}
    ${l.length ? `<h3 style="margin:18px 0 4px;font-size:16px">켜 둔 기기</h3><ul id="push-list">${l.map(row).join("")}</ul>` : ""}
    ${can && l.some((d) => d.fails < FAIL_MAX) ? `<form method="post" action="/api/sub/${id}/push-test" style="margin:12px 0 0"><button class="btn ghost sm" id="push-test">시험 알림 보내기</button></form>` : ""}
    ${can ? `<ul class="muted" style="margin-top:14px"><li>아이폰·아이패드는 이 페이지를 홈 화면에 추가한 뒤 그 아이콘으로 열어야 켤 수 있습니다 (iOS 16.4 이상).</li>
      <li>알림에는 공고 이름과 건수가 보입니다. 여럿이 쓰는 PC에서는 켜지 마세요.</li>
      <li>받는 분이 많은 시간에는 한 시간 뒤로 넘어갈 수 있고, 기기가 꺼져 있거나 통신·알림 설정에 막히면 뜨지 않을 수 있습니다. 받은 소식은 메일과 이 페이지에서도 확인해 주세요.</li></ul>` : ""}</section>`;
}

// ---------------------------------------------------------------- 지우기 (구독이 지워질 때)
export async function purgePush(env, subId) {
  try { await env.DB.prepare("DELETE FROM push_subs WHERE sub_id=?").bind(subId).run(); } catch {}
}

// ---------------------------------------------------------------- 보내기 (시험 알림과 매시 발송이 같이 쓴다)
/** 기기 하나에 보낸다. 메일을 가짜로 보내는 내 PC 시험(EMAIL_MOCK=1)에서는 밖으로 보내지 않고 outbox 에 적기만 한다 */
export async function deliver(env, keys, dev, msg, opts = {}) {
  let fetchImpl = opts.fetchImpl;
  if (!fetchImpl && env.EMAIL_MOCK === "1") {
    fetchImpl = async () => new Response(null, { status: 201 });
    await env.DB.prepare("INSERT INTO outbox (to_email,subject,html,status,created_at) VALUES (?,?,?,'mock',?)").bind(`push:${dev.id}`, msg.t, JSON.stringify(msg), new Date().toISOString()).run();
  }
  return sendPush(keys, dev, msg, { ...opts, fetchImpl });
}
/** 보낸 결과 [{ id, r }] → 기기 표를 고치는 문장들 (성공: 실패 점수 0, 없는 기기: 지움, 그 밖: 점수를 더함) */
export function resultStmts(env, results, nowIso) {
  const ids = (f) => JSON.stringify(results.filter(f).map((x) => x.id)), out = [];
  const add = (f, sql, ...a) => { if (results.some(f)) out.push(env.DB.prepare(sql).bind(ids(f), ...a)); };
  const IN = "id IN (SELECT value FROM json_each(?1))";
  add((x) => x.r.ok, `UPDATE push_subs SET last_ok=?2, fails=0 WHERE ${IN}`, nowIso);
  add((x) => x.r.gone, `DELETE FROM push_subs WHERE ${IN}`);
  add((x) => !x.r.ok && !x.r.gone && x.r.hard, `UPDATE push_subs SET fails=fails+${FAIL_HARD} WHERE ${IN}`);
  add((x) => !x.r.ok && !x.r.gone && !x.r.hard, `UPDATE push_subs SET fails=fails+${FAIL_SOFT} WHERE ${IN}`);
  return out;
}

// ---------------------------------------------------------------- 켜기·지우기·시험
async function act(req, env, id, op) {
  const isJson = (req.headers.get("content-type") || "").includes("application/json");
  let body = {};
  try { body = isJson ? (await req.json()) || {} : Object.fromEntries((await formOf(req)).entries()); } catch { body = {}; }
  const home = `/manage/${id}`;
  const fail = (status, error) => (isJson ? json({ error }, status, PRIVATE)
    : html(layout(env, { title: "요청을 처리하지 못했습니다 | 입찰알리미", noindex: true, ads: false, body: `<section class="card msg"><h1>요청을 처리하지 못했습니다</h1><p>${esc(error)}</p><p><a href="${esc(home)}#push-card">내 입찰 알림으로</a></p></section>` }), status, PRIVATE));
  const done = (q, extra = {}, cookie = "") => {
    const res = isJson ? json({ ok: true, ...extra }, 200, PRIVATE) : see(`${home}?${q}#push-card`);
    if (cookie) res.headers.set("set-cookie", cookie);
    return res;
  };
  if (await limited(env, req, "push", 60, 10)) return fail(429, LIMIT_MSG);
  const sub = await subById(env, id);
  if (!sub) return fail(404, "알림을 찾을 수 없습니다.");
  // 한 구독으로 들어오는 요청도 따로 센다 (IP 를 바꿔 가며 보내는 요청 대비). 시험 알림은 더 적게 받는다
  const [max, name] = op === "push-test" ? [3, "pushtest"] : [40, "pushsub"];
  if (await limited(env, req, name, max, 10, `s:${sub.id}`)) return fail(429, op === "push-test" ? "시험 알림은 10분에 3번까지 보낼 수 있습니다." : LIMIT_MSG);

  if (op === "push-del") {
    const n = Number(body.id), ep = cleanEndpoint(body.endpoint);
    if (ep) await env.DB.prepare("DELETE FROM push_subs WHERE sub_id=? AND endpoint_hash=?").bind(sub.id, await sha256Hex(ep)).run();
    else if (Number.isSafeInteger(n) && n > 0) await env.DB.prepare("DELETE FROM push_subs WHERE sub_id=? AND id=?").bind(sub.id, n).run();
    else return fail(400, "지울 기기를 확인해 주세요.");
    return done("push=off");
  }
  if (!isLive(sub)) return fail(403, "이용 기간이 끝나 바로 알림을 보내지 않습니다. 연장하면 다시 쓸 수 있습니다.");
  const keys = await vapidKeys(env, { create: true });
  if (!keys) return fail(503, NO_KEY);
  const now = new Date().toISOString();

  if (op === "push-test") {
    const { results: devs } = await env.DB.prepare("SELECT id, endpoint, p256dh, auth FROM push_subs WHERE sub_id=? AND fails < ? ORDER BY id LIMIT ?").bind(sub.id, FAIL_MAX, DEVICE_MAX).all();
    if (!devs.length) return fail(400, "켜 둔 기기가 없습니다. 먼저 [이 기기에서 켜기]를 눌러 주세요.");
    const msg = { t: "시험 알림", b: "바로 알림이 켜져 있습니다. 새 공고가 올라오면 이렇게 알려 드립니다.", u: "/manage" };
    const res = await Promise.all(devs.map(async (d) => ({ id: d.id, r: await deliver(env, keys, d, msg, { site: originOf(req, env), ttl: 600 }) })));
    const st = resultStmts(env, res, now), ok = res.filter((x) => x.r.ok).length;
    if (st.length) await env.DB.batch(st);
    return done(`push=test&n=${ok}&f=${devs.length - ok}`, { sent: ok, failed: devs.length - ok });
  }

  const endpoint = cleanEndpoint(body.endpoint), k = endpoint && (await cleanKeys(body.p256dh, body.auth));
  if (!endpoint || !k) return fail(400, "이 브라우저의 알림 주소를 확인하지 못했습니다. 크롬·엣지·파이어폭스·사파리의 최신판에서 다시 시도해 주세요.");
  const h = await sha256Hex(endpoint), prev = await env.DB.prepare("SELECT sub_id FROM push_subs WHERE endpoint_hash=?").bind(h).first();
  const [, r] = await env.DB.batch([
    // 받을 기기가 하나도 없던 구독은 지금부터의 소식만 받는다 (켜기 전에 쌓인 공고가 한꺼번에 가지 않게)
    env.DB.prepare(`UPDATE subs SET push_mark=?2 WHERE id=?1 AND NOT EXISTS (SELECT 1 FROM push_subs WHERE sub_id=?1 AND fails < ${FAIL_MAX})`).bind(sub.id, now),
    // 대수 제한과 넣기를 한 문장으로 (동시에 눌러도 5대를 넘지 않게). 같은 브라우저가 다시 켜면 그 줄을 고친다
    env.DB.prepare(`INSERT INTO push_subs (sub_id, endpoint_hash, endpoint, p256dh, auth, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COUNT(*) FROM push_subs WHERE sub_id=?1 AND endpoint_hash <> ?2) < ${DEVICE_MAX}
      ON CONFLICT(endpoint_hash) DO UPDATE SET sub_id=excluded.sub_id, p256dh=excluded.p256dh, auth=excluded.auth, created_at=excluded.created_at, fails=0`).bind(sub.id, h, endpoint, k.p256dh, k.auth, now),
  ]);
  if (!r.meta.changes) return fail(409, `바로 알림은 ${DEVICE_MAX}대까지 켤 수 있습니다. 쓰지 않는 기기를 지우고 다시 켜 주세요.`);
  const moved = !!prev && prev.sub_id !== sub.id;
  // 이 화면에서 누른 버튼일 때만 쿠키를 바꾼다 (Origin 이 없거나 다른 출처면 그대로 둔다. POST /api/sub/<id>/bind 와 같은 조건)
  const o = req.headers.get("origin"), same = !!o && (o === new URL(req.url).origin || o === (env.SITE_URL || "").replace(/\/$/, ""));
  const bound = same && !!(await subBinding(req, env, sub.id)).other;
  return done(`${moved ? "push=moved" : "push=on"}${bound ? "&b=1" : ""}`, { moved, bound }, same ? subCookie(sub.id) : "");
}

// ---------------------------------------------------------------- 경로
const FILE = { "cache-control": "public, max-age=604800" };
export async function handle(req, env, c) {
  const { p, m } = c;
  if (m === "GET") {
    // 서비스 워커는 늘 새로 확인하게 둔다 (고친 뒤 옛것이 남지 않게)
    if (p === "/sw.js") return text(SW_JS, 200, "text/javascript", { "cache-control": "no-cache" });
    if (p === "/manifest.webmanifest") return text(manifest(c.url.searchParams.get("here") === "1"), 200, "application/manifest+json", { "cache-control": "public, max-age=86400" });
    if (p === "/icon-192.png" || p === "/icon-512.png") return new Response(iconPng(Number(p.slice(6, 9))), { headers: { "content-type": "image/png", ...FILE, ...SEC } });
    if (p === "/manage") {
      const sub = await subFromCookie(req, env), since = c.url.searchParams.get("since") || "";
      if (sub) return see(`/manage/${sub.id}${/^\d{8}$/.test(since) ? `?since=${since}#fresh` : ""}`);
      return html(layout(env, { title: "내 입찰 알림 | 입찰알리미", noindex: true, ads: false, body: `<section class="card msg"><h1>알림 관리 페이지를 열 수 없습니다</h1><p>이 브라우저에서 연 알림을 찾지 못했습니다. 받은 메일의 관리 주소(조건 변경 · 연장 · 수신 중단)를 한 번 열면 그 뒤로는 바로 열립니다.</p><p><a href="/recover">관리 주소 다시 받기</a> · <a href="/alerts">알림 신청</a></p></section>` }), 404, PRIVATE);
    }
    return null;
  }
  if (m === "POST") {
    const mm = /^\/api\/sub\/([0-9a-f]{32})\/(push|push-del|push-test)$/.exec(p);
    // 암호화 키가 없으면 이 경로도 없는 것으로 본다. 지우기는 남긴다 (예전에 켠 기기의 주소를 지울 수 있게)
    if (mm) return pushOn(env) || mm[2] === "push-del" ? act(req, env, mm[1], mm[2]) : json({ error: "없는 주소입니다." }, 404, PRIVATE);
  }
  return null;
}
