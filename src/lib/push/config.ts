/**
 * Web Push configuration from env (server only — never import from client components).
 *
 * The feature is ON only when the VAPID keys + subject are valid AND a store is available:
 *   - Upstash Redis (UPSTASH_REDIS_REST_URL https + UPSTASH_REDIS_REST_TOKEN), or
 *   - outside production: the local JSON file store (.data/push.json).
 */
import { isVapidPrivateKey, isVapidPublicKey, isVapidSubject } from "./validate";

export type PushStoreKind = "upstash" | "file";

export interface PushSettings {
  enabled: boolean;
  publicKey: string;
  privateKey: string;
  subject: string;
  store: PushStoreKind | null;
}

export function upstashEnv(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() ?? "";
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? "";
  if (!url || !token) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    return { url: u.origin, token };
  } catch {
    return null;
  }
}

export function pushStoreKind(): PushStoreKind | null {
  if (upstashEnv()) return "upstash";
  if (process.env.NODE_ENV !== "production") return "file";
  return null;
}

export function pushSettings(): PushSettings {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = process.env.VAPID_SUBJECT?.trim() ?? "";
  const store = pushStoreKind();
  const keysOk = isVapidPublicKey(publicKey) && isVapidPrivateKey(privateKey) && isVapidSubject(subject);
  return { enabled: keysOk && store !== null, publicKey, privateKey, subject, store };
}

/** For server-rendered copy (e.g. /alerts FAQ): is web push offered on this deployment? */
export function isPushConfigured(): boolean {
  return pushSettings().enabled;
}

/** Max stored subscriptions (abuse guard for the free Redis tier). PUSH_MAX_SUBSCRIPTIONS overrides. */
export function maxSubscriptions(): number {
  const n = Number(process.env.PUSH_MAX_SUBSCRIPTIONS);
  return Number.isInteger(n) && n > 0 ? n : 5000;
}
