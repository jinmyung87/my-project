/**
 * Web Push — pure validation of untrusted input (request bodies, stored records). No Next imports, no clock.
 * Unit-tested in __tests__/validate.test.ts.
 *
 * SSRF guard: the server later POSTs to `subscription.endpoint`, so only https URLs on the browser vendors'
 * push services are accepted (no ports, no credentials, no IP literals).
 */
import { MAX_ALERTS, normalizeAlert, type AlertCondition } from "@/components/live/alertEngine";
import type { PushRecord, PushSubscriptionJSON } from "./types";

/** Exact push-service hosts. */
const PUSH_HOSTS = new Set(["fcm.googleapis.com", "web.push.apple.com"]);
/** Host suffixes (e.g. updates.push.services.mozilla.com, wns2-par02p.notify.windows.com, api.push.apple.com). */
const PUSH_HOST_SUFFIXES = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"];

export const MAX_ENDPOINT_LENGTH = 1024;
/** Records not refreshed by their browser for this long are dropped (the client re-syncs at least daily while used). */
export const RECORD_TTL_MS = 90 * 24 * 60 * 60 * 1000;

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export function isAllowedPushHost(host: string): boolean {
  const h = host.toLowerCase();
  if (PUSH_HOSTS.has(h)) return true;
  return PUSH_HOST_SUFFIXES.some((s) => h.endsWith(s) && h.length > s.length && /^[a-z0-9.-]+$/.test(h));
}

/** https + known push service + default port + no userinfo. */
export function isAllowedEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > MAX_ENDPOINT_LENGTH) return false;
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.port !== "" || u.username || u.password) return false;
  return isAllowedPushHost(u.hostname);
}

/** `PushSubscription.toJSON()` shape: { endpoint, keys: { p256dh, auth } } (expirationTime ignored). */
export function parseSubscription(x: unknown): PushSubscriptionJSON | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (!isAllowedEndpoint(o.endpoint)) return null;
  const keys = o.keys as Record<string, unknown> | undefined;
  if (!keys || typeof keys !== "object") return null;
  const { p256dh, auth } = keys;
  // P-256 public key = 65 bytes → 87 chars base64url (88 padded); auth secret = 16 bytes → 22 (24 padded)
  if (typeof p256dh !== "string" || p256dh.length < 86 || p256dh.length > 90 || !B64URL.test(p256dh)) return null;
  if (typeof auth !== "string" || auth.length < 21 || auth.length > 24 || !B64URL.test(auth)) return null;
  return { endpoint: o.endpoint, keys: { p256dh, auth } };
}

/**
 * Alert list from a request: array of at most MAX_ALERTS valid conditions (existing validator), unique ids.
 * Any invalid entry rejects the whole list (the client only sends normalised data).
 */
export function parseAlertList(x: unknown): AlertCondition[] | null {
  if (!Array.isArray(x) || x.length > MAX_ALERTS) return null;
  const seen = new Set<string>();
  const out: AlertCondition[] = [];
  for (const item of x) {
    const a = normalizeAlert(item);
    if (!a || seen.has(a.id)) return null;
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

/** Definition part of a condition (engine state excluded) — same fingerprint ⇒ the stored state stays valid. */
export function alertFingerprint(a: AlertCondition): string {
  const o = a as unknown as Record<string, unknown>;
  return JSON.stringify([a.kind, a.enabled, o.key ?? null, o.value ?? null, o.pct ?? null, o.asset ?? null]);
}

/**
 * Keep the engine state (armed / lastFiredAt / fireCount / bias label) of `previous` for conditions whose
 * definition did not change; new or edited conditions take `incoming` as-is (the client's state seeds them).
 */
export function carryAlertState(incoming: readonly AlertCondition[], previous: readonly AlertCondition[]): AlertCondition[] {
  const prev = new Map(previous.map((a) => [a.id, a]));
  return incoming.map((a) => {
    const p = prev.get(a.id);
    if (!p || alertFingerprint(p) !== alertFingerprint(a)) return a;
    const merged = { ...a, armed: p.armed, lastFiredAt: p.lastFiredAt, fireCount: p.fireCount } as AlertCondition;
    if (merged.kind === "bias" && p.kind === "bias") merged.label = p.label;
    return merged;
  });
}

/** Validate a stored record (file / Redis are still untrusted input). */
export function parseRecord(x: unknown): PushRecord | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (o.v !== 1 || typeof o.id !== "string" || !/^[a-f0-9]{16,64}$/.test(o.id)) return null;
  const sub = parseSubscription(o.sub);
  if (!sub) return null;
  if (!Array.isArray(o.alerts)) return null;
  const alerts = o.alerts.map(normalizeAlert).filter((a): a is AlertCondition => a !== null).slice(0, MAX_ALERTS);
  const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? n : undefined);
  const createdAt = num(o.createdAt);
  const updatedAt = num(o.updatedAt);
  if (createdAt === undefined || updatedAt === undefined) return null;
  return { v: 1, id: o.id, sub, alerts, createdAt, updatedAt, lastSentAt: num(o.lastSentAt) };
}

export function isExpired(rec: Pick<PushRecord, "updatedAt">, now: number): boolean {
  return now - rec.updatedAt > RECORD_TTL_MS;
}

/** VAPID key formats (base64url, unpadded): public = 65-byte P-256 point, private = 32 bytes. */
export function isVapidPublicKey(k: string): boolean {
  return /^[A-Za-z0-9_-]{87}$/.test(k);
}
export function isVapidPrivateKey(k: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(k);
}
export function isVapidSubject(s: string): boolean {
  return /^mailto:[^\s@]+@[^\s@]+$/.test(s) || /^https:\/\/[^\s]+$/.test(s);
}
