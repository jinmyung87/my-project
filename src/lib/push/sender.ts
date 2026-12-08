/**
 * Real sender: web-push (VAPID, aes128gcm). TTL 15 min — a market alert older than that is not worth showing.
 * 404/410 from the push service = subscription is gone → the runner deletes it. Errors are logged without
 * endpoints or keys.
 */
import { WebPushError, sendNotification } from "web-push";
import type { PushSender } from "./run";

export const PUSH_TTL_SECONDS = 15 * 60;

export function createWebPushSender(vapid: { subject: string; publicKey: string; privateKey: string }): PushSender {
  return async (sub, message) => {
    try {
      await sendNotification(sub, JSON.stringify(message), {
        vapidDetails: vapid,
        TTL: PUSH_TTL_SECONDS,
        urgency: "normal",
        timeout: 10_000,
      });
      return { ok: true };
    } catch (e) {
      const status = e instanceof WebPushError ? e.statusCode : undefined;
      if (status === 404 || status === 410) return { ok: false, gone: true, status };
      console.error("[push] send failed", status ?? (e instanceof Error ? e.name : "unknown"));
      return { ok: false, gone: false, status };
    }
  };
}
