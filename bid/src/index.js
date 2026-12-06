// 입찰알리미: 나라장터 공고 수집(매시간) → 검색·상세 페이지(무료, 광고) → 맞춤 이메일 알림(7일 무료 → PayApp 30일 이용권)
import { sync } from "./g2b.js";
import { matches, sendDigests, sendEmail, bidRowHtml, emailShell, emailButton, LATEST } from "./alerts.js";
import { homePage, bidPage, alertsPage, managePage, messagePage, termsPage, SEED_KEYWORDS } from "./pages.js";
import { logEvent, logSearch, dailyReport } from "./monitor.js";
import { esc, randomId, safeEqual, kstNowStr, KIND_LIST, REGIONS, regionNeedles, normEmail, hmacHex, bizInfo } from "./util.js";

const PAYAPP_API = "https://api.payapp.kr/oapi/apiLoad.html";
const SEC = { "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "strict-origin-when-cross-origin" };
// 관리 토큰이 들어간 주소의 페이지: 캐시 금지, 외부로 주소가 새지 않게 Referer 차단
const PRIVATE = { "cache-control": "no-store, private", "referrer-policy": "same-origin" };
const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...SEC, ...extra } });
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...SEC } });
const text = (t, status = 200, type = "text/plain", extra = {}) => new Response(t, { status, headers: { "content-type": `${type}; charset=utf-8`, ...SEC, ...extra } });
const originOf = (req, env) => (env.SITE_URL || new URL(req.url).origin).replace(/\/$/, "");
const price = (env) => Number(env.PRICE || 9900);
const trialDays = (env) => Number(env.TRIAL_DAYS || 7);
const isId = (s) => /^[0-9a-f]{32}$/.test(s || "");
const isLocal = (url) => ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
const ACTIVE = `(clse_dt = '' OR clse_dt >= ?) AND ntce_kind <> '취소공고' AND ${LATEST}`;
const LIST_COLS = "id,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,budget,category,ntce_dt,clse_dt,regions";
const likeEsc = (s) => `%${String(s).replace(/[\\%_]/g, (c) => "\\" + c)}%`;
const PER_PAGE = 50, MAX_PAGE = 100;

// ---------------------------------------------------------------- 무료 페이지
// preset: 색인용 고정 주소(/kind/용역, /region/부산, /c/분류명, /k/키워드)에서 미리 정해지는 조건
async function listing(url, env, preset = null) {
  const sp = url.searchParams;
  const q = (preset?.q ?? sp.get("q") ?? "").trim().slice(0, 50);
  const kind = preset?.kind ?? (KIND_LIST.includes(sp.get("kind")) ? sp.get("kind") : "");
  const region = preset?.region ?? (REGIONS.includes(sp.get("region")) ? sp.get("region") : "");
  const category = preset?.category ?? "";
  const sort = ["new", "clse", "amt"].includes(sp.get("sort")) ? sp.get("sort") : "new";
  const page = Math.max(1, Math.min(MAX_PAGE, parseInt(sp.get("page"), 10) || 1));
  const now = kstNowStr();
  const where = [ACTIVE], args = [now];
  if (q) {
    for (const w of q.split(/\s+/).slice(0, 4)) {
      where.push("(name LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\' OR dminstt LIKE ? ESCAPE '\\')");
      args.push(likeEsc(w), likeEsc(w), likeEsc(w));
    }
  }
  if (kind) { where.push("kind = ?"); args.push(kind); }
  if (category) { where.push("category = ?"); args.push(category); }
  if (region) {
    const needles = regionNeedles(region);
    where.push(`(regions = '' OR regions LIKE '%전국%' OR ${needles.map(() => "regions LIKE ? ESCAPE '\\'").join(" OR ")})`);
    args.push(...needles.map(likeEsc));
  }
  // 마감일이 없는 공고는 마감 임박순에서 뒤로 보낸다
  const order = { new: "ntce_dt DESC", clse: "(clse_dt = '') ASC, clse_dt ASC", amt: "presmpt DESC" }[sort];
  const w = where.join(" AND ");
  const soon = kstNowStr(new Date(Date.now() + 2 * 864e5));
  const [{ results: rows }, cnt, last, today, closing] = await Promise.all([
    env.DB.prepare(`SELECT ${LIST_COLS} FROM bids WHERE ${w} ORDER BY ${order}, id LIMIT ${PER_PAGE} OFFSET ?`).bind(...args, (page - 1) * PER_PAGE).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM bids WHERE ${w}`).bind(...args).first(),
    env.DB.prepare("SELECT v FROM meta WHERE k='last_sync'").first(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM bids WHERE ${ACTIVE} AND ntce_dt >= ?`).bind(now, now.slice(0, 10)).first(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM bids WHERE ${ACTIVE} AND clse_dt <> '' AND clse_dt <= ?`).bind(now, soon).first(),
  ]);
  const total = cnt?.n || 0;
  // 고정 주소인데 해당 공고가 한 번도 없었다면 없는 페이지로 처리 (빈 페이지가 검색엔진에 쌓이지 않게)
  if (preset?.category && !total && !(await env.DB.prepare("SELECT 1 FROM bids WHERE category = ? LIMIT 1").bind(category).first())) return null;
  if (q && !preset && page === 1) await logSearch(env, q, total);
  const lastSync = last?.v ? kstNowStr(new Date(last.v)).slice(0, 16) : "";
  return html(homePage(env, {
    q, kind, region, category, sort, page, rows, total, lastSync, price: price(env), perPage: PER_PAGE, maxPage: MAX_PAGE,
    stats: { today: today?.n || 0, closing: closing?.n || 0 }, landing: preset?.path || "",
  }));
}

function presetOf(p) {
  const seg = (prefix) => { try { return decodeURIComponent(p.slice(prefix.length)); } catch { return ""; } };
  if (p.startsWith("/kind/")) { const v = seg("/kind/"); return KIND_LIST.includes(v) ? { kind: v, path: `/kind/${encodeURIComponent(v)}` } : null; }
  if (p.startsWith("/region/")) { const v = seg("/region/"); return REGIONS.includes(v) ? { region: v, path: `/region/${encodeURIComponent(v)}` } : null; }
  if (p.startsWith("/k/")) { const v = seg("/k/"); return SEED_KEYWORDS.includes(v) ? { q: v, path: `/k/${encodeURIComponent(v)}` } : null; }
  if (p.startsWith("/c/")) { const v = seg("/c/").slice(0, 80); return v ? { category: v, path: `/c/${encodeURIComponent(v)}` } : null; }
  return null;
}

async function bidDetail(id, env) {
  const b = await env.DB.prepare("SELECT * FROM bids WHERE id=?").bind(id).first();
  if (!b) return html(messagePage(env, "공고를 찾을 수 없습니다", '<p><a href="/">공고 검색으로</a></p>'), 404);
  const now = kstNowStr();
  // 같은 분류의 진행 중 공고, 없으면 같은 수요기관 공고
  const rel = (col, val) => val
    ? env.DB.prepare(`SELECT ${LIST_COLS} FROM bids WHERE ${ACTIVE} AND ${col} = ? AND no <> ? ORDER BY ntce_dt DESC LIMIT 5`).bind(now, val, b.no).all().then((r) => r.results)
    : Promise.resolve([]);
  const [latest, byCat] = await Promise.all([
    env.DB.prepare("SELECT id, ntce_kind FROM bids WHERE no=? ORDER BY ord DESC LIMIT 1").bind(b.no).first(),
    rel("category", b.category),
  ]);
  const related = byCat.length ? byCat : await rel("dminstt", b.dminstt);
  const state = b.ntce_kind === "취소공고" || latest?.ntce_kind === "취소공고" ? "canceled"
    : latest && latest.id !== b.id ? "superseded"
    : b.clse_dt && b.clse_dt < now ? "closed" : "open";
  return html(bidPage(env, b, related, { state, latestId: latest?.id || b.id }));
}

async function sitemap(req, env) {
  const o = originOf(req, env);
  const { results } = await env.DB.prepare(
    `SELECT id, updated_at FROM bids WHERE ntce_kind <> '취소공고' AND ${LATEST} ORDER BY ntce_dt DESC LIMIT 5000`).all();
  const { results: cats } = await env.DB.prepare(
    `SELECT category, COUNT(*) AS n FROM bids WHERE ${ACTIVE} AND category <> '' GROUP BY category ORDER BY n DESC LIMIT 300`).bind(kstNowStr()).all();
  const loc = (path, extra = "") => `<url><loc>${esc(o + path)}</loc>${extra}</url>`;
  const urls = [
    loc("/", "<changefreq>hourly</changefreq>"), loc("/alerts"),
    ...KIND_LIST.map((k) => loc(`/kind/${encodeURIComponent(k)}`, "<changefreq>hourly</changefreq>")),
    ...REGIONS.map((r) => loc(`/region/${encodeURIComponent(r)}`, "<changefreq>daily</changefreq>")),
    ...SEED_KEYWORDS.map((k) => loc(`/k/${encodeURIComponent(k)}`, "<changefreq>daily</changefreq>")),
    ...cats.map((c) => loc(`/c/${encodeURIComponent(c.category)}`, "<changefreq>daily</changefreq>")),
    ...results.map((r) => loc(`/bid/${encodeURIComponent(r.id)}`, `<lastmod>${r.updated_at.slice(0, 10)}</lastmod>`)),
  ];
  return text(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`, 200, "application/xml", { "cache-control": "public, max-age=3600" });
}

// ---------------------------------------------------------------- 구독
function cleanSub(body) {
  const list = (s, n) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, n).join(",");
  const kinds = list(body.kinds, 3).split(",").filter((k) => KIND_LIST.includes(k)).join(",");
  return {
    keywords: list(body.keywords, 20).slice(0, 300),
    excludes: list(body.excludes, 20).slice(0, 300),
    kinds: kinds || "물품,용역,공사",
    region: REGIONS.includes(body.region) ? body.region : "",
    min_amt: Math.max(0, Math.round(Number(body.min_amt) || 0)),
    max_amt: Math.max(0, Math.round(Number(body.max_amt) || 0)),
  };
}

// 키워드·구분은 DB에서 먼저 거르고, 제외어·금액·지역은 matches() 로 마무리한다
async function activeMatches(env, sub) {
  const kws = sub.keywords.split(",").map((k) => k.trim()).filter(Boolean).slice(0, 20);
  const kinds = sub.kinds.split(",").filter((k) => KIND_LIST.includes(k));
  const where = [ACTIVE], args = [kstNowStr()];
  if (kws.length) {
    where.push(`(${kws.map(() => "(name LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\' OR dminstt LIKE ? ESCAPE '\\')").join(" OR ")})`);
    for (const k of kws) args.push(likeEsc(k), likeEsc(k), likeEsc(k));
  }
  if (kinds.length) { where.push(`kind IN (${kinds.map(() => "?").join(",")})`); args.push(...kinds); }
  const { results } = await env.DB.prepare(
    `SELECT ${LIST_COLS} FROM bids WHERE ${where.join(" AND ")} ORDER BY (clse_dt = '') ASC, clse_dt ASC LIMIT 1000`).bind(...args).all();
  return results.filter((b) => matches(sub, b));
}

const CONFIRM_SUBJECT = "[입찰알리미] 이메일 확인 후 무료 체험이 시작됩니다";

async function subscribe(req, env) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return json({ error: "이메일 주소를 확인해 주세요." }, 400);
  const s = cleanSub(body);
  if (!s.keywords) return json({ error: "키워드를 하나 이상 입력해 주세요." }, 400);
  const message = `<b>${esc(email)}</b>로 확인 메일을 보냈습니다. 메일의 버튼을 누르면 ${trialDays(env)}일 무료 체험이 시작됩니다. 메일이 안 보이면 스팸함도 확인해 주세요.`;
  const preview = (await activeMatches(env, s)).length;
  // 같은 주소로 확인 메일을 반복해서 보내지 못하게 한다 (24시간에 3통까지)
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM outbox WHERE to_email=? AND subject=? AND created_at > ?")
    .bind(email, CONFIRM_SUBJECT, new Date(Date.now() - 864e5).toISOString()).first();
  if ((recent?.n || 0) >= 3) return json({ ok: true, message, preview });
  const id = randomId();
  await env.DB.prepare(`INSERT INTO subs (id,email,keywords,excludes,kinds,region,min_amt,max_amt,created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .bind(id, email, s.keywords, s.excludes, s.kinds, s.region, s.min_amt, s.max_amt, new Date().toISOString()).run();
  const o = originOf(req, env);
  await sendEmail(env, email, CONFIRM_SUBJECT, emailShell(env, `
    <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">이메일 주소를 확인해 주세요</h2>
    <p>아래 버튼을 누르면 <b>${trialDays(env)}일 무료 체험</b>이 시작되고, 조건에 맞는 새 공고가 있는 날 아침 7시에 메일로 보내드립니다.</p>
    <p style="font-size:14px">지금 조건에 맞는 진행 중 공고: <b>${preview}건</b></p>
    ${emailButton(`${o}/confirm/${id}`, "이메일 확인하고 시작하기")}
    <p style="font-size:13px;color:#56616e">카드 등록은 없습니다. 체험이 끝나도 자동으로 결제되지 않습니다(이후 ${Number(env.PAY_DAYS || 30)}일 ${price(env).toLocaleString("ko-KR")}원, 원할 때만 결제).<br>본인이 신청하지 않았다면 이 메일을 무시하세요. 아무 일도 일어나지 않습니다.</p>`));
  return json({ ok: true, message, preview });
}

// 메일 보안 프로그램이 링크를 미리 열어도 체험이 시작되지 않도록, 링크(GET)는 버튼만 보여주고 버튼(POST)으로 확정한다
async function confirmPage(id, req, env) {
  const s = isId(id) && (await env.DB.prepare("SELECT id, email, confirmed FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "링크가 올바르지 않습니다", "<p>링크가 만료되었거나 잘못되었습니다. <a href='/alerts'>알림을 다시 신청</a>해 주세요.</p>"), 404, PRIVATE);
  if (s.confirmed) return Response.redirect(`${originOf(req, env)}/manage/${id}`, 303);
  return html(messagePage(env, "이메일 확인", `<p><b>${esc(s.email)}</b> 주소로 맞춤 입찰공고 알림을 시작합니다.</p>
    <form method="post" action="/confirm/${id}"><button class="btn navy" id="confirm">확인하고 ${trialDays(env)}일 무료 체험 시작</button></form>
    <p class="muted">카드 등록 없이 시작하며, 체험이 끝나도 자동으로 결제되지 않습니다.</p>`), 200, PRIVATE);
}

async function confirm(id, req, env) {
  const s = isId(id) && (await env.DB.prepare("SELECT * FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "링크가 올바르지 않습니다", "<p><a href='/alerts'>알림을 다시 신청</a>해 주세요.</p>"), 404, PRIVATE);
  const o = originOf(req, env);
  if (!s.confirmed) {
    // 체험은 이메일당 한 번. 수신 중단으로 주소를 지워도 남도록 복원할 수 없는 해시로 기록한다
    let fresh = !(await env.DB.prepare("SELECT 1 FROM subs WHERE email=? AND trial_used=1 LIMIT 1").bind(s.email).first());
    if (fresh) {
      const hash = await hmacHex(env.TRIAL_SALT || env.PAYAPP_LINKVAL || "bid-alert", normEmail(s.email));
      const r = await env.DB.prepare("INSERT OR IGNORE INTO trials (email_hash, used_at) VALUES (?, ?)").bind(hash, new Date().toISOString()).run();
      fresh = r.meta.changes === 1;
    }
    const until = fresh ? new Date(Date.now() + trialDays(env) * 864e5).toISOString() : null;
    const r = await env.DB.prepare("UPDATE subs SET confirmed=1, trial_used=?, paid_until=COALESCE(paid_until, ?) WHERE id=? AND confirmed=0")
      .bind(fresh ? 1 : 0, until, id).run();
    if (r.meta.changes) {
      const top = (await activeMatches(env, s)).slice(0, 5);
      await sendEmail(env, s.email, "[입찰알리미] 알림 설정이 완료되었습니다", emailShell(env, `
        <h2 style="margin:0 0 8px;font-size:19px;color:#16324f">알림 설정이 완료되었습니다</h2>
        <p>${fresh ? `${trialDays(env)}일 무료 체험이 시작되었습니다. 조건에 맞는 새 공고가 있는 날 아침 7시에 메일을 보내드립니다(없는 날은 보내지 않습니다).` : "이 이메일은 무료 체험을 이미 사용했습니다. 아래 관리 페이지에서 결제하면 알림이 시작됩니다."}</p>
        <p style="font-size:14px">내 조건: <b>${esc(s.keywords.slice(0, 60))}</b>${s.region ? ` · 소재지 ${esc(s.region)}` : ""}</p>
        ${top.length ? `<h3 style="margin:18px 0 4px;font-size:15px;color:#16324f">지금 조건에 맞는 진행 중 공고</h3><table style="width:100%;border-collapse:collapse">${top.map((b) => bidRowHtml(b, o)).join("")}</table>` : ""}
        ${emailButton(`${o}/manage/${id}`, "내 알림 관리 페이지 열기")}
        <p style="font-size:13px;color:#56616e">위 버튼의 주소가 로그인 대신입니다. 조건 변경·연장·수신 중단을 모두 여기서 합니다. 이 메일을 보관해 두세요.</p>`));
    }
  }
  return Response.redirect(`${o}/manage/${id}`, 303);
}

async function manage(id, env, paid) {
  const s = isId(id) && (await env.DB.prepare("SELECT * FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "알림을 찾을 수 없습니다", "<p>수신을 중단했거나 주소가 잘못되었습니다. <a href='/alerts'>새로 신청하기</a></p>"), 404, PRIVATE);
  const [matched, lastOrder, hasPaid] = await Promise.all([
    activeMatches(env, s),
    env.DB.prepare("SELECT status FROM orders WHERE sub_id=? ORDER BY created_at DESC LIMIT 1").bind(id).first(),
    env.DB.prepare("SELECT 1 FROM orders WHERE sub_id=? AND status='paid' LIMIT 1").bind(id).first(),
  ]);
  return html(managePage(env, s, matched, { price: price(env), payDays: Number(env.PAY_DAYS || 30), paid, lastOrder: lastOrder?.status || "", hasPaid: !!hasPaid }), 200, PRIVATE);
}

async function updateSub(id, req, env) {
  if (!isId(id)) return json({ error: "잘못된 요청" }, 400);
  const s = cleanSub(await req.json().catch(() => ({})));
  if (!s.keywords) return json({ error: "키워드를 하나 이상 입력해 주세요." }, 400);
  const r = await env.DB.prepare("UPDATE subs SET keywords=?,excludes=?,kinds=?,region=?,min_amt=?,max_amt=? WHERE id=?")
    .bind(s.keywords, s.excludes, s.kinds, s.region, s.min_amt, s.max_amt, id).run();
  if (!r.meta.changes) return json({ error: "알림을 찾을 수 없습니다." }, 404);
  return json({ ok: true, message: "저장했습니다. 다음 아침 발송부터 적용됩니다.", preview: (await activeMatches(env, s)).length });
}

async function unsubscribePage(id, env) {
  const s = isId(id) && (await env.DB.prepare("SELECT email, paid_until FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "이미 수신이 중단되었습니다", "<p>이 알림은 삭제된 상태입니다. 언제든 <a href='/alerts'>다시 신청</a>할 수 있습니다.</p>"), 200, PRIVATE);
  const left = s.paid_until ? Math.ceil((new Date(s.paid_until) - Date.now()) / 864e5) : 0;
  return html(messagePage(env, "알림 수신을 중단할까요?", `<p><b>${esc(s.email)}</b>로 보내던 맞춤 공고 알림을 중단합니다.</p>
    <ul><li>저장한 조건과 이메일 주소가 삭제됩니다.</li>${left > 0 ? `<li class="warn">남은 이용 기간 ${left}일도 함께 사라지며 되돌릴 수 없습니다.</li>` : ""}<li>메일이 너무 많다면 중단 대신 <a href="/manage/${id}">조건을 좁혀 보세요</a>(제외 키워드·금액·지역).</li></ul>
    <form method="post" action="/unsubscribe/${id}"><button class="btn danger" id="unsub">수신 중단하고 삭제</button> <a class="btn ghost" href="/manage/${id}">계속 받기</a></form>`), 200, PRIVATE);
}

async function unsubscribe(id, env) {
  const s = isId(id) && (await env.DB.prepare("SELECT email FROM subs WHERE id=?").bind(id).first());
  if (s) {
    await env.DB.prepare("DELETE FROM subs WHERE id=?").bind(id).run();
    // 같은 주소의 다른 알림이 없으면 발송 기록의 주소도 지운다
    if (!(await env.DB.prepare("SELECT 1 FROM subs WHERE email=? LIMIT 1").bind(s.email).first()))
      await env.DB.prepare("DELETE FROM outbox WHERE to_email=?").bind(s.email).run();
  }
  return html(messagePage(env, "알림 수신을 중단했습니다", "<p>이메일 주소와 알림 조건을 삭제했습니다. 무료 체험 중복 방지를 위해 복원할 수 없는 식별값만 1년간 보관합니다.</p><p>언제든 <a href='/alerts'>다시 신청</a>할 수 있습니다.</p>"), 200, PRIVATE);
}

// ---------------------------------------------------------------- 결제 (PayApp)
async function createOrder(req, env, url) {
  const body = await req.json().catch(() => ({}));
  const phone = String(body.phone || "").replace(/\D/g, "");
  if (!/^01\d{8,9}$/.test(phone)) return json({ error: "휴대폰 번호를 확인해 주세요." }, 400);
  const sub = isId(body.sub) && (await env.DB.prepare("SELECT id FROM subs WHERE id=?").bind(body.sub).first());
  if (!sub) return json({ error: "알림 정보를 찾을 수 없습니다." }, 404);
  const mock = env.PAYAPP_MOCK === "1" && isLocal(url);
  // 사업자 정보를 채우지 않은 상태로 실제 결제를 받지 않는다
  if (!mock && bizInfo(env).placeholder) return json({ error: "결제 준비 중입니다. 잠시 후 다시 시도해 주세요." }, 503);
  const id = randomId(), o = originOf(req, env), amount = price(env), days = Number(env.PAY_DAYS || 30);
  await env.DB.prepare("INSERT INTO orders (id,sub_id,phone,price,days,status,created_at) VALUES (?,?,?,?,?,'pending',?)")
    .bind(id, sub.id, phone, amount, days, new Date().toISOString()).run();
  if (mock) return json({ orderId: id, payurl: `${o}/__mock/pay?order=${id}` });
  const form = new URLSearchParams({
    cmd: "payrequest", userid: env.PAYAPP_USERID, goodname: `입찰알리미 ${days}일 이용권`, price: String(amount), recvphone: phone,
    memo: `주문 ${id}`, feedbackurl: `${o}/api/payapp/feedback`, returnurl: `${o}/manage/${sub.id}?paid=1`, var1: id, smsuse: "n", checkretry: "y",
  });
  const out = new URLSearchParams(await (await fetch(PAYAPP_API, { method: "POST", body: form })).text());
  if (out.get("state") !== "1" || !out.get("payurl")) return json({ error: out.get("errorMessage") || "결제 요청 실패" }, 502);
  await env.DB.prepare("UPDATE orders SET mul_no=? WHERE id=?").bind(out.get("mul_no"), id).run();
  return json({ orderId: id, payurl: out.get("payurl") });
}

// 상태 변경과 기간 가감은 조건이 붙은 UPDATE 두 개를 한 묶음으로 실행한다.
// 같은 통보가 겹쳐 오거나, 환불 뒤에 결제완료 통보가 늦게 다시 와도 한 번만 반영된다.
async function applyPayState(env, orderId, state, amount, mulNo) {
  const o = isId(orderId) && (await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(orderId).first());
  if (!o) return text("SUCCESS"); // 모르는 주문: 재시도해도 소용없음
  const nowIso = new Date().toISOString();
  const ISO = "strftime('%Y-%m-%dT%H:%M:%fZ', ";
  if (state === "4") {
    if (o.status !== "pending") return text("SUCCESS");
    if (amount !== o.price) { await logEvent(env, "error", "pay", `결제 금액 불일치: 주문 ${o.id} 통보 ${amount}원 / 주문 ${o.price}원`); return text("SUCCESS"); }
    const [subRes, ordRes] = await env.DB.batch([
      env.DB.prepare(`UPDATE subs SET paid_until = ${ISO}max(julianday(coalesce(paid_until, ?1)), julianday(?1)) + ?2), confirmed=1
        WHERE id=?3 AND EXISTS (SELECT 1 FROM orders WHERE id=?4 AND status='pending')`).bind(nowIso, o.days, o.sub_id, o.id),
      env.DB.prepare("UPDATE orders SET status='paid', paid_at=?, mul_no=COALESCE(?, mul_no) WHERE id=? AND status='pending'").bind(nowIso, mulNo || null, o.id),
    ]);
    if (ordRes.meta.changes && !subRes.meta.changes) {
      // 결제는 됐는데 알림이 이미 삭제된 경우: 운영자가 환불하도록 알린다
      await logEvent(env, "error", "pay", `환불 필요: 결제됐지만 알림이 삭제된 주문 ${o.id}`);
      const admin = bizInfo(env).email;
      if (admin && !bizInfo(env).placeholder) await sendEmail(env, admin, "[입찰알리미] 환불이 필요한 결제가 있습니다", `<p>주문 ${esc(o.id)} (${o.price.toLocaleString("ko-KR")}원): 결제는 완료됐지만 해당 알림이 삭제된 상태입니다. PayApp에서 환불해 주세요.</p>`);
    }
  } else if (state === "9" || state === "64") {
    if (o.status === "paid") {
      await env.DB.batch([
        env.DB.prepare(`UPDATE subs SET paid_until = ${ISO}julianday(paid_until) - ?1)
          WHERE id=?2 AND paid_until IS NOT NULL AND EXISTS (SELECT 1 FROM orders WHERE id=?3 AND status='paid')`).bind(o.days, o.sub_id, o.id),
        env.DB.prepare("UPDATE orders SET status='refunded' WHERE id=? AND status='paid'").bind(o.id),
      ]);
    } else if (o.status === "pending") {
      await env.DB.prepare("UPDATE orders SET status='canceled' WHERE id=? AND status='pending'").bind(o.id).run();
    }
  } else if (["8", "16", "32"].includes(state)) {
    await env.DB.prepare("UPDATE orders SET status='canceled' WHERE id=? AND status='pending'").bind(o.id).run();
  }
  return text("SUCCESS");
}

async function feedback(req, env) {
  const f = Object.fromEntries((await req.formData()).entries());
  if (!safeEqual(f.userid, env.PAYAPP_USERID) || !safeEqual(f.linkkey, env.PAYAPP_LINKKEY) || !safeEqual(f.linkval, env.PAYAPP_LINKVAL))
    return text("FAIL", 403);
  return applyPayState(env, f.var1, String(f.pay_state), Number(f.price), f.mul_no);
}

// 오래된 데이터 정리 (매일 아침 발송 뒤)
async function cleanup(env, now = new Date()) {
  const ago = (d) => new Date(now.getTime() - d * 864e5);
  await env.DB.batch([
    env.DB.prepare("UPDATE bids SET raw=NULL WHERE raw IS NOT NULL AND clse_dt <> '' AND clse_dt < ?").bind(kstNowStr(ago(30))),
    env.DB.prepare("DELETE FROM bids WHERE clse_dt <> '' AND clse_dt < ?").bind(kstNowStr(ago(180))),
    env.DB.prepare("DELETE FROM outbox WHERE created_at < ?").bind(ago(30).toISOString()),
    env.DB.prepare("DELETE FROM subs WHERE confirmed=0 AND created_at < ?").bind(ago(7).toISOString()),
    env.DB.prepare("UPDATE orders SET phone='' WHERE status IN ('pending','canceled') AND phone <> '' AND created_at < ?").bind(ago(30).toISOString()),
    env.DB.prepare("DELETE FROM trials WHERE used_at < ?").bind(ago(365).toISOString()),
    env.DB.prepare("DELETE FROM logs WHERE at < ?").bind(ago(30).toISOString()),
    env.DB.prepare("DELETE FROM searches WHERE day < ?").bind(kstNowStr(ago(60)).slice(0, 10)),
    env.DB.prepare("DELETE FROM daily WHERE day < ?").bind(kstNowStr(ago(400)).slice(0, 10)),
  ]);
}

// ---------------------------------------------------------------- 라우터
async function route(req, env, url, m) {
  const p = url.pathname;
  // 다른 사이트에서 보낸 요청으로 신청·수정·결제가 실행되지 않게 한다 (PayApp 통보는 서버 간 요청이라 제외)
  if (m === "POST" && p !== "/api/payapp/feedback") {
    const o = req.headers.get("origin");
    // 주소 자체가 비밀 토큰인 확인·수신중단 폼은 출처를 숨기는 브라우저(Origin: null)도 허용한다
    const tokenForm = (p.startsWith("/confirm/") || p.startsWith("/unsubscribe/")) && o === "null";
    if (o && !tokenForm && o !== url.origin && o !== (env.SITE_URL || "").replace(/\/$/, ""))
      return p.startsWith("/api/") ? json({ error: "잘못된 요청" }, 403) : html(messagePage(env, "요청을 처리할 수 없습니다", '<p>페이지를 새로고침한 뒤 다시 시도해 주세요. <a href="/">처음으로</a></p>'), 403);
  }
  if (m === "GET") {
    if (p === "/") return await listing(url, env);
    const preset = presetOf(p);
    if (preset) { const r = await listing(url, env, preset); if (r) return r; }
    if (p.startsWith("/bid/")) { let id = ""; try { id = decodeURIComponent(p.slice(5)); } catch {} return await bidDetail(id, env); }
    if (p === "/alerts") {
      const { results: sample } = await env.DB.prepare(`SELECT ${LIST_COLS} FROM bids WHERE ${ACTIVE} ORDER BY ntce_dt DESC LIMIT 3`).bind(kstNowStr()).all();
      return html(alertsPage(env, (url.searchParams.get("q") || "").slice(0, 50), { price: price(env), payDays: Number(env.PAY_DAYS || 30), trialDays: trialDays(env), sample }));
    }
    if (p === "/terms") return html(termsPage(env, price(env)));
    if (p.startsWith("/confirm/")) return await confirmPage(p.slice(9), req, env);
    if (p.startsWith("/manage/")) return await manage(p.slice(8), env, url.searchParams.get("paid") === "1");
    if (p.startsWith("/unsubscribe/")) return await unsubscribePage(p.slice(13), env);
    if (p === "/sitemap.xml") return await sitemap(req, env);
    if (p === "/robots.txt") return text(`User-agent: *\nAllow: /\nDisallow: /manage/\nDisallow: /confirm/\nDisallow: /unsubscribe/\nDisallow: /api/\nDisallow: /__mock/\nDisallow: /alerts?\nSitemap: ${originOf(req, env)}/sitemap.xml\n`);
    if (p === "/ads.txt" && env.ADSENSE_CLIENT) return text(`google.com, ${env.ADSENSE_CLIENT.replace("ca-", "")}, DIRECT, f08c47fec0942fa0\n`);
  }
  if (m === "POST") {
    if (p.startsWith("/confirm/")) return await confirm(p.slice(9), req, env);
    if (p.startsWith("/unsubscribe/")) return await unsubscribe(p.slice(13), env);
    if (p === "/api/subscribe") return await subscribe(req, env);
    if (p.startsWith("/api/sub/")) return await updateSub(p.slice(9), req, env);
    if (p === "/api/order") return await createOrder(req, env, url);
    if (p === "/api/payapp/feedback") return await feedback(req, env);
  }
  // 테스트 결제창: 내 PC에서 테스트 모드로 실행할 때만 열린다
  if (env.PAYAPP_MOCK === "1" && isLocal(url)) {
    if (p === "/__mock/pay" && m === "GET") {
      const id = url.searchParams.get("order");
      if (!isId(id)) return text("bad order", 400);
      return html(messagePage(env, "테스트 결제창", `<p class="muted">테스트 모드입니다. 실제 결제는 일어나지 않습니다.</p><form method="post" action="/__mock/complete"><input type="hidden" name="order" value="${id}"><button class="btn" id="pay">결제 완료 처리</button></form>`));
    }
    if (p === "/__mock/complete" && m === "POST") {
      const id = String((await req.formData()).get("order"));
      const o = isId(id) && (await env.DB.prepare("SELECT sub_id, price FROM orders WHERE id=?").bind(id).first());
      if (o) await applyPayState(env, id, "4", o.price, "MOCK");
      return Response.redirect(`${url.origin}/manage/${o?.sub_id || ""}?paid=1`, 303);
    }
  }
  return html(messagePage(env, "페이지를 찾을 수 없습니다", '<p>주소가 바뀌었거나 삭제된 페이지입니다. <a href="/">공고 검색으로</a></p>'), 404);
}

export default {
  async fetch(req, rawEnv) {
    const url = new URL(req.url);
    // 페이지 안의 대표 주소(canonical)·공유 주소를 만들 때 쓰는 사이트 주소
    const env = { ...rawEnv, ORIGIN: originOf(req, rawEnv) };
    const head = req.method === "HEAD";
    try {
      const res = await route(req, env, url, head ? "GET" : req.method);
      return head ? new Response(null, { status: res.status, headers: res.headers }) : res;
    } catch (e) {
      await logEvent(env, "error", "http", `${req.method} ${url.pathname}: ${e?.stack || e}`);
      return url.pathname.startsWith("/api/")
        ? json({ error: "서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." }, 500)
        : html(messagePage(env, "일시적인 오류가 발생했습니다", '<p>잠시 후 다시 시도해 주세요. <a href="/">공고 검색으로</a></p>'), 500);
    }
  },

  // 매시 7분: 공고 수집 / 매일 22:00 UTC(= 07:00 KST): 수집 후 이메일 발송, 오래된 데이터 정리
  async scheduled(event, env, ctx) {
    const origin = (env.SITE_URL || "").replace(/\/$/, "");
    const safe = (area, p) => p.catch((e) => logEvent(env, "error", area, e));
    if (event.cron !== "0 22 * * *") return ctx.waitUntil(safe("sync", sync(env)));
    ctx.waitUntil((async () => {
      await safe("sync", sync(env));
      // 사이트 주소가 없으면 메일 속 링크가 모두 깨지므로 보내지 않는다 (내 PC 테스트는 예외)
      if (origin || env.EMAIL_MOCK === "1") await safe("digest", sendDigests(env, origin));
      else await logEvent(env, "error", "config", "SITE_URL 이 비어 있어 아침 메일을 보내지 않았습니다. wrangler.toml 의 SITE_URL 을 채우고 다시 배포하세요.");
      await safe("report", dailyReport(env, origin));
      await safe("cleanup", cleanup(env));
    })());
  },
};
