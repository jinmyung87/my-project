// 결제(PayApp) → 이용권 자동 발급 → PRO 기능/엑셀 다운로드까지 사람 손 없이 돌아가는 API.
// 정적 페이지(site/)는 Cloudflare 정적 자산으로 서빙되고, /api/* 와 /__mock/* 만 여기로 온다.
import xlsx from "../files/payroll-2027.xlsx";

const PAYAPP_API = "https://api.payapp.kr/oapi/apiLoad.html";
const XLSX_NAME = "2027_인건비_자동계산기.xlsx";
// PayApp pay_state: 1 요청, 4 결제완료, 8·16·32 요청취소, 9·64 승인취소
const PAID = "4";
const REFUNDED = new Set(["9", "64"]);
const CANCELED = new Set(["8", "16", "32"]);

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const text = (body, status = 200) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

function randomHex(bytes) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function newLicenseKey() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 헷갈리는 0 O 1 I 제외
  const a = crypto.getRandomValues(new Uint8Array(12));
  const chars = [...a].map((b) => alphabet[b % alphabet.length]).join("");
  return `PRO-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}
function safeEqual(a, b) {
  a = String(a ?? ""); b = String(b ?? "");
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const siteOrigin = (req, env) => (env.SITE_URL || new URL(req.url).origin).replace(/\/$/, "");
const getJSON = async (env, key) => JSON.parse((await env.KV.get(key)) || "null");
const putJSON = (env, key, val, opts) => env.KV.put(key, JSON.stringify(val), opts);

// ---------------------------------------------------------------- 주문 생성
async function createOrder(req, env) {
  const body = await req.json().catch(() => ({}));
  const phone = String(body.phone || "").replace(/\D/g, "");
  if (!/^01\d{8,9}$/.test(phone)) return json({ error: "휴대폰 번호를 확인해 주세요." }, 400);

  const orderId = randomHex(16);
  const price = Number(env.PRICE);
  const origin = siteOrigin(req, env);
  const order = { status: "pending", phone, price, createdAt: new Date().toISOString() };
  // 결제 안 한 주문은 7일 뒤 자동 삭제
  await putJSON(env, `order:${orderId}`, order, { expirationTtl: 60 * 60 * 24 * 7 });

  if (env.PAYAPP_MOCK === "1") {
    return json({ orderId, payurl: `${origin}/__mock/pay?order=${orderId}` });
  }

  const form = new URLSearchParams({
    cmd: "payrequest",
    userid: env.PAYAPP_USERID,
    goodname: env.GOODNAME,
    price: String(price),
    recvphone: phone,
    memo: `주문번호 ${orderId}`,
    feedbackurl: `${origin}/api/payapp/feedback`,
    returnurl: `${origin}/pro.html?order=${orderId}`,
    var1: orderId,
    smsuse: "n",
    checkretry: "y",
  });
  const res = await fetch(PAYAPP_API, { method: "POST", body: form });
  const out = new URLSearchParams(await res.text());
  if (out.get("state") !== "1" || !out.get("payurl")) {
    console.error("payrequest failed", out.get("errno"), out.get("errorMessage"));
    return json({ error: out.get("errorMessage") || "결제 요청에 실패했습니다." }, 502);
  }
  order.mulNo = out.get("mul_no");
  await putJSON(env, `order:${orderId}`, order, { expirationTtl: 60 * 60 * 24 * 7 });
  return json({ orderId, payurl: out.get("payurl") });
}

// ---------------------------------------------------------------- 결제 통보 처리 (PayApp → 서버)
async function handleFeedback(req, env) {
  const f = Object.fromEntries((await req.formData()).entries());
  if (!safeEqual(f.userid, env.PAYAPP_USERID) || !safeEqual(f.linkkey, env.PAYAPP_LINKKEY) || !safeEqual(f.linkval, env.PAYAPP_LINKVAL)) {
    console.warn("feedback auth failed", f.mul_no);
    return text("FAIL", 403);
  }
  return applyPayState(env, f.var1, String(f.pay_state), Number(f.price), f.mul_no);
}

async function applyPayState(env, orderId, payState, price, mulNo) {
  const key = `order:${orderId}`;
  const order = await getJSON(env, key);
  if (!order) {
    console.warn("feedback for unknown order", orderId, mulNo);
    return text("SUCCESS"); // 재시도해도 소용없으므로 종료
  }
  if (payState === PAID) {
    if (price !== order.price) {
      console.error("price mismatch", orderId, price, order.price);
      return text("SUCCESS");
    }
    if (order.status !== "paid") {
      const license = newLicenseKey();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + Number(env.LICENSE_DAYS || 365) * 864e5).toISOString();
      await putJSON(env, `license:${license}`, { orderId, phone: order.phone, createdAt: now.toISOString(), expiresAt });
      Object.assign(order, { status: "paid", license, paidAt: now.toISOString(), mulNo: mulNo || order.mulNo });
      await putJSON(env, key, order); // 결제 기록은 TTL 없이 보관
    }
  } else if (REFUNDED.has(payState)) {
    if (order.license) {
      const lic = await getJSON(env, `license:${order.license}`);
      if (lic) await putJSON(env, `license:${order.license}`, { ...lic, revoked: true });
    }
    order.status = "refunded";
    await putJSON(env, key, order);
  } else if (CANCELED.has(payState) && order.status === "pending") {
    order.status = "canceled";
    await putJSON(env, key, order, { expirationTtl: 60 * 60 * 24 * 7 });
  }
  return text("SUCCESS");
}

// ---------------------------------------------------------------- 조회·검증·다운로드
async function orderStatus(orderId, env) {
  if (!/^[0-9a-f]{32}$/.test(orderId)) return json({ status: "unknown" }, 404);
  const order = await getJSON(env, `order:${orderId}`);
  if (!order) return json({ status: "unknown" }, 404);
  return json({ status: order.status, license: order.status === "paid" ? order.license : undefined });
}

async function checkLicense(env, key) {
  key = String(key || "").trim().toUpperCase();
  if (!/^PRO-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)) return { valid: false };
  const lic = await getJSON(env, `license:${key}`);
  if (!lic || lic.revoked) return { valid: false };
  if (new Date(lic.expiresAt) < new Date()) return { valid: false, expired: true };
  return { valid: true, key, expiresAt: lic.expiresAt };
}

async function download(url, env) {
  const r = await checkLicense(env, url.searchParams.get("key"));
  if (!r.valid) return text("유효한 이용권이 필요합니다.", 403);
  return new Response(xlsx, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="payroll-2027.xlsx"; filename*=UTF-8''${encodeURIComponent(XLSX_NAME)}`,
      "cache-control": "no-store",
    },
  });
}

// ---------------------------------------------------------------- 로컬 테스트용 가짜 결제창
function mockPayPage(url) {
  const order = url.searchParams.get("order") || "";
  if (!/^[0-9a-f]{32}$/.test(order)) return text("bad order", 400);
  return new Response(`<!DOCTYPE html><meta charset="utf-8"><title>MOCK 결제</title>
<h2>테스트 결제창 (PAYAPP_MOCK=1)</h2><p>주문 ${order}</p>
<form method="post" action="/__mock/complete"><input type="hidden" name="order" value="${order}">
<button id="pay">결제 완료 처리</button></form>`, { headers: { "content-type": "text/html; charset=utf-8" } });
}
async function mockComplete(req, env) {
  const order = String((await req.formData()).get("order") || "");
  const o = await getJSON(env, `order:${order}`);
  if (o) await applyPayState(env, order, PAID, o.price, "MOCK");
  return Response.redirect(`${new URL(req.url).origin}/pro.html?order=${order}`, 303);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === "/api/order" && req.method === "POST") return await createOrder(req, env);
      if (p.startsWith("/api/order/") && req.method === "GET") return await orderStatus(p.slice("/api/order/".length), env);
      if (p === "/api/payapp/feedback" && req.method === "POST") return await handleFeedback(req, env);
      if (p === "/api/license/verify" && req.method === "POST") {
        const body = await req.json().catch(() => ({}));
        return json(await checkLicense(env, body.key));
      }
      if (p === "/api/download" && req.method === "GET") return await download(url, env);
      if (env.PAYAPP_MOCK === "1") {
        if (p === "/__mock/pay") return mockPayPage(url);
        if (p === "/__mock/complete" && req.method === "POST") return await mockComplete(req, env);
      }
      if (p.startsWith("/api/")) return json({ error: "not found" }, 404);
      return env.ASSETS.fetch(req);
    } catch (e) {
      console.error(e);
      return json({ error: "서버 오류" }, 500);
    }
  },
};
