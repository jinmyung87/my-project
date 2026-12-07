/**
 * POST /api/subscribe — newsletter ("매일 아침 3줄 시장 브리핑") sign-up.
 *
 * Request JSON: { email: string, privacyConsent: true, marketingConsent?: boolean, source?: string, hp?: string }
 *   (`consent: true` is accepted as an alias of privacyConsent; `hp` is a honeypot that must stay empty)
 * Responses:
 *   200 { ok: true, mode: "webhook" }   forwarded to NEWSLETTER_WEBHOOK_URL
 *   200 { ok: true, mode: "demo" }      no webhook configured → nothing is stored (logged with a masked email)
 *   400 { ok: false, error: "invalid_json" | "invalid_email" | "consent_required", message }
 *   403 { ok: false, error: "forbidden_origin", message }      cross-site browser request
 *   413 { ok: false, error: "payload_too_large", message }
 *   415 { ok: false, error: "unsupported_media_type", message } body is not application/json
 *   502 { ok: false, error: "upstream_error", message }
 * Other methods → 405 automatically.
 *
 * Env (server only, never echoed): NEWSLETTER_WEBHOOK_URL, optional NEWSLETTER_WEBHOOK_SECRET (sent as X-Webhook-Secret).
 * The forwarded payload records consent timestamps (정보통신망법: 광고성 정보 수신 동의 일시 보관).
 *
 * Hardening: JSON-only + same-origin check (a cross-site form cannot post here), body size cap checked
 * before and after reading, webhook must be https, upstream errors never echoed.
 * NOT done here (needs shared storage / the hosting platform): per-IP rate limiting and bot scoring.
 * Put a rate limit (e.g. 5 requests / 10 min / IP) in front of this route before connecting a real webhook.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_BODY = 2_000;
const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, error: string, message: string) {
  return Response.json({ ok: false, error, message }, { status, headers: NO_STORE });
}

/** Browsers send Origin on cross-site POSTs; reject those. Requests without Origin (curl, server-to-server) pass. */
function isCrossSite(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

/** Only https webhooks (http allowed for localhost during development). Returns null when unusable. */
function webhookUrl(): string | null {
  const raw = process.env.NEWSLETTER_WEBHOOK_URL?.trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    return u.protocol === "https:" || (u.protocol === "http:" && local) ? u.toString() : null;
  } catch {
    return null;
  }
}

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  return `${user.slice(0, 2)}***@${domain ?? ""}`;
}

export async function POST(request: Request) {
  if (isCrossSite(request)) return fail(403, "forbidden_origin", "허용되지 않은 요청입니다.");
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return fail(415, "unsupported_media_type", "요청 형식이 올바르지 않습니다.");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY) return fail(413, "payload_too_large", "요청이 너무 큽니다.");
  const raw = await request.text().catch(() => "");
  if (raw.length > MAX_BODY) return fail(413, "payload_too_large", "요청이 너무 큽니다.");

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return fail(400, "invalid_json", "요청 형식이 올바르지 않습니다.");
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return fail(400, "invalid_email", "올바른 이메일 주소를 입력해 주세요.");
  }
  if (body.privacyConsent !== true && body.consent !== true) {
    return fail(400, "consent_required", "개인정보 수집·이용에 동의해야 구독할 수 있습니다.");
  }
  const marketingConsent = body.marketingConsent === true;
  const source = (typeof body.source === "string" ? body.source : "unknown").replace(/[^\w\-/:.]/g, "").slice(0, 64) || "unknown";

  // Honeypot filled → pretend success without storing anything.
  if (typeof body.hp === "string" && body.hp.trim()) {
    return Response.json({ ok: true, mode: "demo" }, { headers: NO_STORE });
  }

  const createdAt = new Date().toISOString();
  const payload = {
    email,
    privacyConsent: true,
    marketingConsent,
    marketingConsentAt: marketingConsent ? createdAt : null,
    source,
    createdAt,
  };

  const webhook = webhookUrl();
  if (!webhook) {
    if (process.env.NEWSLETTER_WEBHOOK_URL) console.error("[subscribe] NEWSLETTER_WEBHOOK_URL is not a valid https URL — falling back to demo mode");
    console.info("[subscribe] demo mode (no usable NEWSLETTER_WEBHOOK_URL)", { email: maskEmail(email), marketingConsent, source });
    return Response.json({ ok: true, mode: "demo" }, { headers: NO_STORE });
  }

  const headers: Record<string, string> = { "content-type": "application/json" };
  const secret = process.env.NEWSLETTER_WEBHOOK_SECRET;
  if (secret) headers["x-webhook-secret"] = secret;

  try {
    const res = await fetch(webhook, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) {
      console.error("[subscribe] webhook responded with status", res.status);
      return fail(502, "upstream_error", "구독 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.");
    }
  } catch (e) {
    console.error("[subscribe] webhook request failed:", e instanceof Error ? e.name : "unknown error");
    return fail(502, "upstream_error", "구독 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.");
  }
  return Response.json({ ok: true, mode: "webhook" }, { headers: NO_STORE });
}
