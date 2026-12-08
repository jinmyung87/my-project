/**
 * Server-side helpers for the /api/push/* routes (no Next imports — unit-testable).
 */
import { createHash, timingSafeEqual } from "node:crypto";

/** Minimum CRON_SECRET length accepted (shorter values count as "not configured"). */
export const MIN_SECRET_LENGTH = 16;

export function cronSecret(): string | null {
  const s = process.env.CRON_SECRET?.trim() ?? "";
  return s.length >= MIN_SECRET_LENGTH ? s : null;
}

/** `Authorization: Bearer <secret>` — constant-time comparison (hashes first, so lengths always match). */
export function isAuthorized(header: string | null | undefined, secret: string | null): boolean {
  if (!secret || typeof header !== "string") return false;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header);
  const given = m ? m[1] : "";
  const a = createHash("sha256").update(given, "utf8").digest();
  const b = createHash("sha256").update(secret, "utf8").digest();
  return timingSafeEqual(a, b) && given.length > 0;
}

/** Stable record id for a push endpoint (the endpoint itself is never used as a key or logged). */
export function recordIdFor(endpoint: string): string {
  return createHash("sha256").update(endpoint, "utf8").digest("hex").slice(0, 40);
}

export const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } as const;

export function fail(status: number, error: string, message?: string) {
  return Response.json({ ok: false, error, ...(message ? { message } : {}) }, { status, headers: NO_STORE });
}

/** Same rule as /api/subscribe: browsers send Origin on cross-site POSTs; reject those. No Origin (curl) passes. */
export function isCrossSite(request: Request): boolean {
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

/** JSON object body with a size cap checked before and after reading. Returns a Response on failure. */
export async function readJsonObject(request: Request, maxBytes: number): Promise<Record<string, unknown> | Response> {
  if (isCrossSite(request)) return fail(403, "forbidden_origin");
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return fail(415, "unsupported_media_type");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) return fail(413, "payload_too_large");
  const raw = await request.text().catch(() => "");
  if (Buffer.byteLength(raw, "utf8") > maxBytes) return fail(413, "payload_too_large");
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    return parsed as Record<string, unknown>;
  } catch {
    return fail(400, "invalid_json");
  }
}
