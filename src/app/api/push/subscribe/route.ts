/**
 * POST /api/push/subscribe — register / update this browser for web push with its current alert conditions.
 *
 * Request JSON: { subscription: PushSubscription.toJSON(), alerts: AlertCondition[] (≤ 20) }
 * Responses (all no-store):
 *   200 { ok: true, id, alerts: n }
 *   400 invalid_json | invalid_subscription (endpoint must be https on a known push service) | invalid_alerts
 *   403 forbidden_origin · 413 payload_too_large · 415 unsupported_media_type
 *   503 push_disabled | capacity | store_error
 *
 * Upsert by sha-256(endpoint). Engine state of unchanged conditions is kept (no duplicate notification after a
 * re-sync). Every sync resets the 90-day expiry. Nothing identifying is stored: endpoint + keys + conditions.
 * NOT done here: per-IP rate limiting (put one in front at the hosting layer, e.g. 30 req / 10 min / IP).
 */
import { connection } from "next/server";
import { pushSettings, maxSubscriptions } from "@/lib/push/config";
import { NO_STORE, fail, readJsonObject, recordIdFor } from "@/lib/push/auth";
import { getPushStore } from "@/lib/push/store";
import type { PushRecord } from "@/lib/push/types";
import { carryAlertState, parseAlertList, parseSubscription } from "@/lib/push/validate";

const MAX_BODY = 16_000;

export async function POST(request: Request) {
  await connection();
  const body = await readJsonObject(request, MAX_BODY);
  if (body instanceof Response) return body;
  const sub = parseSubscription(body.subscription);
  if (!sub) return fail(400, "invalid_subscription");
  const alerts = parseAlertList(body.alerts ?? []);
  if (!alerts) return fail(400, "invalid_alerts");

  const settings = pushSettings();
  const store = settings.enabled ? getPushStore() : null;
  if (!store) return fail(503, "push_disabled");

  const id = recordIdFor(sub.endpoint);
  const now = Date.now();
  try {
    const prev = await store.get(id);
    if (!prev && (await store.count()) >= maxSubscriptions()) return fail(503, "capacity");
    const rec: PushRecord = {
      v: 1,
      id,
      sub,
      alerts: prev ? carryAlertState(alerts, prev.alerts) : alerts,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      lastSentAt: prev?.lastSentAt,
    };
    await store.put(rec, { fromBrowser: true });
  } catch (e) {
    console.error("[push/subscribe] store error:", e instanceof Error ? e.message : "unknown");
    return fail(503, "store_error");
  }
  return Response.json({ ok: true, id, alerts: alerts.length }, { headers: NO_STORE });
}
