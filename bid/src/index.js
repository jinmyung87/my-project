// 입찰알리미: 나라장터 공고 수집(매시간) → 검색·상세 페이지(무료, 광고) → 맞춤 이메일 알림(7일 무료 → PayApp 30일 이용권)
import { sync, kstNowStr } from "./g2b.js";
import { matches, sendDigests, sendEmail } from "./alerts.js";
import { homePage, bidPage, alertsPage, managePage, messagePage, termsPage } from "./pages.js";
import { esc, randomId, safeEqual } from "./util.js";

const PAYAPP_API = "https://api.payapp.kr/oapi/apiLoad.html";
const html = (body, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const text = (t, status = 200, type = "text/plain") => new Response(t, { status, headers: { "content-type": `${type}; charset=utf-8` } });
const originOf = (req, env) => (env.SITE_URL || new URL(req.url).origin).replace(/\/$/, "");
const price = (env) => Number(env.PRICE || 9900);
const isId = (s) => /^[0-9a-f]{32}$/.test(s || "");
const ACTIVE = "(clse_dt = '' OR clse_dt >= ?) AND ntce_kind <> '취소공고'";
const LIST_COLS = "id,kind,name,org,dminstt,ntce_kind,contract_method,presmpt,budget,category,ntce_dt,clse_dt,regions";
const likeEsc = (s) => `%${String(s).replace(/[\\%_]/g, (c) => "\\" + c)}%`;

// ---------------------------------------------------------------- 무료 페이지
async function home(url, env) {
  const q = (url.searchParams.get("q") || "").trim().slice(0, 50);
  const kind = ["물품", "용역", "공사"].includes(url.searchParams.get("kind")) ? url.searchParams.get("kind") : "";
  const region = (url.searchParams.get("region") || "").trim().slice(0, 10);
  const sort = ["new", "clse", "amt"].includes(url.searchParams.get("sort")) ? url.searchParams.get("sort") : "new";
  const where = [ACTIVE], args = [kstNowStr()];
  if (q) {
    for (const w of q.split(/\s+/).slice(0, 4)) {
      where.push("(name LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\' OR dminstt LIKE ? ESCAPE '\\')");
      args.push(likeEsc(w), likeEsc(w), likeEsc(w));
    }
  }
  if (kind) { where.push("kind = ?"); args.push(kind); }
  if (region) { where.push("(regions = '' OR regions LIKE ? ESCAPE '\\')"); args.push(likeEsc(region)); }
  const order = { new: "ntce_dt DESC", clse: "clse_dt ASC", amt: "presmpt DESC" }[sort];
  const w = where.join(" AND ");
  const [{ results: rows }, cnt, last] = await Promise.all([
    env.DB.prepare(`SELECT ${LIST_COLS} FROM bids WHERE ${w} ORDER BY ${order} LIMIT 50`).bind(...args).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM bids WHERE ${w}`).bind(...args).first(),
    env.DB.prepare("SELECT v FROM meta WHERE k='last_sync'").first(),
  ]);
  const lastSync = last?.v ? kstNowStr(new Date(last.v)).slice(0, 16) : "";
  return html(homePage(env, { q, kind, region, sort, rows, total: cnt?.n || 0, lastSync }));
}

async function bidDetail(id, env) {
  const b = await env.DB.prepare("SELECT * FROM bids WHERE id=?").bind(id).first();
  if (!b) return html(messagePage(env, "공고를 찾을 수 없습니다", '<p><a href="/">공고 검색으로</a></p>'), 404);
  const { results: related } = await env.DB.prepare(
    `SELECT ${LIST_COLS} FROM bids WHERE ${ACTIVE} AND category = ? AND id <> ? ORDER BY ntce_dt DESC LIMIT 5`)
    .bind(kstNowStr(), b.category, b.id).all();
  return html(bidPage(env, b, related));
}

async function sitemap(req, env) {
  const o = originOf(req, env);
  const { results } = await env.DB.prepare("SELECT id, updated_at FROM bids ORDER BY ntce_dt DESC LIMIT 5000").all();
  const urls = [`<url><loc>${o}/</loc><changefreq>hourly</changefreq></url>`, `<url><loc>${o}/alerts</loc></url>`,
    ...results.map((r) => `<url><loc>${o}/bid/${encodeURIComponent(r.id)}</loc><lastmod>${r.updated_at.slice(0, 10)}</lastmod></url>`)];
  return text(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`, 200, "application/xml");
}

// ---------------------------------------------------------------- 구독
function cleanSub(body) {
  const list = (s, n) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, n).join(",");
  const kinds = list(body.kinds, 3).split(",").filter((k) => ["물품", "용역", "공사"].includes(k)).join(",");
  return {
    keywords: list(body.keywords, 20).slice(0, 300),
    excludes: list(body.excludes, 20).slice(0, 300),
    kinds: kinds || "물품,용역,공사",
    region: String(body.region || "").slice(0, 10),
    min_amt: Math.max(0, Math.round(Number(body.min_amt) || 0)),
    max_amt: Math.max(0, Math.round(Number(body.max_amt) || 0)),
  };
}

async function activeMatches(env, sub) {
  const { results } = await env.DB.prepare(`SELECT ${LIST_COLS} FROM bids WHERE ${ACTIVE} ORDER BY clse_dt ASC LIMIT 5000`).bind(kstNowStr()).all();
  return results.filter((b) => matches(sub, b));
}

async function subscribe(req, env) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return json({ error: "이메일 주소를 확인해 주세요." }, 400);
  const s = cleanSub(body);
  if (!s.keywords) return json({ error: "키워드를 하나 이상 입력해 주세요." }, 400);
  const id = randomId();
  await env.DB.prepare(`INSERT INTO subs (id,email,keywords,excludes,kinds,region,min_amt,max_amt,created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .bind(id, email, s.keywords, s.excludes, s.kinds, s.region, s.min_amt, s.max_amt, new Date().toISOString()).run();
  const o = originOf(req, env);
  await sendEmail(env, email, "[입찰알리미] 이메일 확인 후 무료 체험이 시작됩니다",
    `<p>아래 버튼을 누르면 ${Number(env.TRIAL_DAYS || 7)}일 무료 체험이 시작되고, 내일 아침 7시부터 맞춤 공고가 도착합니다.</p>
     <p><a href="${o}/confirm/${id}" style="background:#1f3a5f;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">이메일 확인하고 시작하기</a></p>
     <p style="font-size:12px;color:#888">본인이 신청하지 않았다면 이 메일을 무시하세요.</p>`);
  const preview = (await activeMatches(env, s)).length;
  return json({ ok: true, message: `✅ ${esc(email)}로 확인 메일을 보냈습니다. 메일의 버튼을 누르면 무료 체험이 시작됩니다.`, preview });
}

async function confirm(id, req, env) {
  const s = isId(id) && (await env.DB.prepare("SELECT * FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "링크가 올바르지 않습니다", "<p>다시 신청해 주세요. <a href='/alerts'>알림 신청</a></p>"), 404);
  if (!s.confirmed) {
    const trialUsed = await env.DB.prepare("SELECT 1 FROM subs WHERE email=? AND trial_used=1 LIMIT 1").bind(s.email).first();
    const until = trialUsed ? null : new Date(Date.now() + Number(env.TRIAL_DAYS || 7) * 864e5).toISOString();
    await env.DB.prepare("UPDATE subs SET confirmed=1, trial_used=?, paid_until=COALESCE(paid_until, ?) WHERE id=?")
      .bind(trialUsed ? 0 : 1, until, id).run();
    const o = originOf(req, env);
    await sendEmail(env, s.email, "[입찰알리미] 알림 설정이 완료되었습니다",
      `<p>${trialUsed ? "이 이메일은 무료 체험을 이미 사용했습니다. 결제 후 알림이 시작됩니다." : "무료 체험이 시작되었습니다. 매일 아침 7시에 맞춤 공고를 보내드립니다."}</p>
       <p>조건 변경·연장·수신 중단: <a href="${o}/manage/${id}">${o}/manage/${id}</a> (이 주소를 보관하세요)</p>`);
  }
  return Response.redirect(`${originOf(req, env)}/manage/${id}`, 303);
}

async function manage(id, env, paid) {
  const s = isId(id) && (await env.DB.prepare("SELECT * FROM subs WHERE id=?").bind(id).first());
  if (!s) return html(messagePage(env, "알림을 찾을 수 없습니다", "<p><a href='/alerts'>새로 신청하기</a></p>"), 404);
  return html(managePage(env, s, await activeMatches(env, s), price(env), paid));
}

async function updateSub(id, req, env) {
  if (!isId(id)) return json({ error: "잘못된 요청" }, 400);
  const s = cleanSub(await req.json().catch(() => ({})));
  if (!s.keywords) return json({ error: "키워드를 하나 이상 입력해 주세요." }, 400);
  const r = await env.DB.prepare("UPDATE subs SET keywords=?,excludes=?,kinds=?,region=?,min_amt=?,max_amt=? WHERE id=?")
    .bind(s.keywords, s.excludes, s.kinds, s.region, s.min_amt, s.max_amt, id).run();
  if (!r.meta.changes) return json({ error: "알림을 찾을 수 없습니다." }, 404);
  return json({ ok: true, message: "✅ 저장했습니다. 내일 아침 발송부터 적용됩니다.", preview: (await activeMatches(env, s)).length });
}

async function unsubscribe(id, env) {
  if (isId(id)) await env.DB.prepare("DELETE FROM subs WHERE id=?").bind(id).run();
  return html(messagePage(env, "알림 수신을 중단했습니다", "<p>이메일 정보는 삭제되었습니다. 언제든 <a href='/alerts'>다시 신청</a>할 수 있습니다.</p>"));
}

// ---------------------------------------------------------------- 결제 (PayApp)
async function createOrder(req, env) {
  const body = await req.json().catch(() => ({}));
  const phone = String(body.phone || "").replace(/\D/g, "");
  if (!/^01\d{8,9}$/.test(phone)) return json({ error: "휴대폰 번호를 확인해 주세요." }, 400);
  const sub = isId(body.sub) && (await env.DB.prepare("SELECT id FROM subs WHERE id=?").bind(body.sub).first());
  if (!sub) return json({ error: "알림 정보를 찾을 수 없습니다." }, 404);
  const id = randomId(), o = originOf(req, env), amount = price(env), days = Number(env.PAY_DAYS || 30);
  await env.DB.prepare("INSERT INTO orders (id,sub_id,phone,price,days,status,created_at) VALUES (?,?,?,?,?,'pending',?)")
    .bind(id, sub.id, phone, amount, days, new Date().toISOString()).run();
  if (env.PAYAPP_MOCK === "1") return json({ orderId: id, payurl: `${o}/__mock/pay?order=${id}` });
  const form = new URLSearchParams({
    cmd: "payrequest", userid: env.PAYAPP_USERID, goodname: `입찰알리미 ${days}일 이용권`, price: String(amount), recvphone: phone,
    memo: `주문 ${id}`, feedbackurl: `${o}/api/payapp/feedback`, returnurl: `${o}/manage/${sub.id}?paid=1`, var1: id, smsuse: "n", checkretry: "y",
  });
  const out = new URLSearchParams(await (await fetch(PAYAPP_API, { method: "POST", body: form })).text());
  if (out.get("state") !== "1" || !out.get("payurl")) return json({ error: out.get("errorMessage") || "결제 요청 실패" }, 502);
  await env.DB.prepare("UPDATE orders SET mul_no=? WHERE id=?").bind(out.get("mul_no"), id).run();
  return json({ orderId: id, payurl: out.get("payurl") });
}

async function applyPayState(env, orderId, state, amount, mulNo) {
  const o = isId(orderId) && (await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(orderId).first());
  if (!o) return text("SUCCESS"); // 모르는 주문: 재시도해도 소용없음
  const now = new Date();
  if (state === "4") {
    if (amount !== o.price || o.status === "paid") return text("SUCCESS");
    const s = await env.DB.prepare("SELECT paid_until FROM subs WHERE id=?").bind(o.sub_id).first();
    const base = s?.paid_until && new Date(s.paid_until) > now ? new Date(s.paid_until) : now;
    const until = new Date(base.getTime() + o.days * 864e5).toISOString();
    await env.DB.batch([
      env.DB.prepare("UPDATE orders SET status='paid', paid_at=?, mul_no=COALESCE(?, mul_no) WHERE id=?").bind(now.toISOString(), mulNo || null, o.id),
      env.DB.prepare("UPDATE subs SET paid_until=?, confirmed=1 WHERE id=?").bind(until, o.sub_id),
    ]);
  } else if ((state === "9" || state === "64") && o.status === "paid") {
    const s = await env.DB.prepare("SELECT paid_until FROM subs WHERE id=?").bind(o.sub_id).first();
    const until = s?.paid_until ? new Date(new Date(s.paid_until).getTime() - o.days * 864e5).toISOString() : null;
    await env.DB.batch([
      env.DB.prepare("UPDATE orders SET status='refunded' WHERE id=?").bind(o.id),
      env.DB.prepare("UPDATE subs SET paid_until=? WHERE id=?").bind(until, o.sub_id),
    ]);
  } else if (["8", "16", "32"].includes(state) && o.status === "pending") {
    await env.DB.prepare("UPDATE orders SET status='canceled' WHERE id=?").bind(o.id).run();
  }
  return text("SUCCESS");
}

async function feedback(req, env) {
  const f = Object.fromEntries((await req.formData()).entries());
  if (!safeEqual(f.userid, env.PAYAPP_USERID) || !safeEqual(f.linkkey, env.PAYAPP_LINKKEY) || !safeEqual(f.linkval, env.PAYAPP_LINKVAL))
    return text("FAIL", 403);
  return applyPayState(env, f.var1, String(f.pay_state), Number(f.price), f.mul_no);
}

// ---------------------------------------------------------------- 라우터
export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname, m = req.method;
    try {
      if (p === "/" && m === "GET") return await home(url, env);
      if (p.startsWith("/bid/") && m === "GET") return await bidDetail(decodeURIComponent(p.slice(5)), env);
      if (p === "/alerts") return html(alertsPage(env, (url.searchParams.get("q") || "").slice(0, 50), price(env)));
      if (p === "/terms") return html(termsPage(env, price(env)));
      if (p.startsWith("/confirm/")) return await confirm(p.slice(9), req, env);
      if (p.startsWith("/manage/")) return await manage(p.slice(8), env, url.searchParams.get("paid") === "1");
      if (p.startsWith("/unsubscribe/")) return await unsubscribe(p.slice(13), env);
      if (p === "/api/subscribe" && m === "POST") return await subscribe(req, env);
      if (p.startsWith("/api/sub/") && m === "POST") return await updateSub(p.slice(9), req, env);
      if (p === "/api/order" && m === "POST") return await createOrder(req, env);
      if (p === "/api/payapp/feedback" && m === "POST") return await feedback(req, env);
      if (p === "/sitemap.xml") return await sitemap(req, env);
      if (p === "/robots.txt") return text(`User-agent: *\nAllow: /\nDisallow: /manage/\nDisallow: /confirm/\nDisallow: /api/\nSitemap: ${originOf(req, env)}/sitemap.xml\n`);
      if (p === "/ads.txt" && env.ADSENSE_CLIENT) return text(`google.com, ${env.ADSENSE_CLIENT.replace("ca-", "")}, DIRECT, f08c47fec0942fa0\n`);
      if (env.PAYAPP_MOCK === "1" && p === "/__mock/pay") {
        const id = url.searchParams.get("order");
        if (!isId(id)) return text("bad order", 400);
        return html(`<meta charset="utf-8"><h2>테스트 결제창</h2><form method="post" action="/__mock/complete"><input type="hidden" name="order" value="${id}"><button id="pay">결제 완료 처리</button></form>`);
      }
      if (env.PAYAPP_MOCK === "1" && p === "/__mock/complete" && m === "POST") {
        const id = String((await req.formData()).get("order"));
        const o = isId(id) && (await env.DB.prepare("SELECT sub_id, price FROM orders WHERE id=?").bind(id).first());
        if (o) await applyPayState(env, id, "4", o.price, "MOCK");
        return Response.redirect(`${url.origin}/manage/${o?.sub_id || ""}?paid=1`, 303);
      }
      return html(messagePage(env, "페이지를 찾을 수 없습니다", '<p><a href="/">공고 검색으로</a></p>'), 404);
    } catch (e) {
      console.error(e);
      return json({ error: "서버 오류" }, 500);
    }
  },

  // 매시 7분: 공고 수집 / 매일 22:00 UTC(= 07:00 KST): 이메일 발송
  async scheduled(event, env, ctx) {
    const origin = (env.SITE_URL || "").replace(/\/$/, "");
    if (event.cron === "0 22 * * *") {
      ctx.waitUntil(sync(env).catch(console.error).then(() => sendDigests(env, origin)));
    } else {
      ctx.waitUntil(sync(env));
    }
  },
};
