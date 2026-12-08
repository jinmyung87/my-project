import type { AlertCondition } from "@/components/live/alertEngine";

/** `PushSubscription.toJSON()` minus expirationTime. */
export interface PushSubscriptionJSON {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * One browser's web-push registration. `alerts` carry their own engine state inline
 * (armed / lastFiredAt / fireCount / bias label — the same fields the in-tab engine uses).
 */
export interface PushRecord {
  v: 1;
  /** sha-256 of the endpoint (hex, 40 chars) */
  id: string;
  sub: PushSubscriptionJSON;
  alerts: AlertCondition[];
  /** epoch ms */
  createdAt: number;
  /** epoch ms of the last sync from the browser (expiry is measured from here) */
  updatedAt: number;
  /** epoch ms of the last push sent */
  lastSentAt?: number;
}

/** What the service worker receives (JSON). Descriptive copy only; `url` is an internal path. */
export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}
