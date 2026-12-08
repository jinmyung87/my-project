/**
 * GET|POST /api/push/check — scheduled run (GitHub Actions every 10 min, see .github/workflows/push-check.yml).
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` (constant-time compare).
 *   200 RunResult counts { ok, subscriptions, evaluated, sent, failed, removedGone, removedExpired, removedInvalid, truncated, asOf }
 *   401 unauthorized · 503 not_configured (CRON_SECRET missing / < 16 chars) | push_disabled | data_unavailable | store_error
 *
 * Builds the quotes payload once (cached getters; snapshot-fallback sources excluded), evaluates every stored
 * browser with the same pure alert engine as the open tab, sends ≤ 3 pushes per browser (TTL 15 min, urgency
 * normal), deletes 404/410 subscriptions and records idle for 90 days. Small batches, ~25 s time budget.
 */
import { connection } from "next/server";
import { loadFreshQuotes } from "@/lib/data/quotes";
import { cronSecret, fail, isAuthorized, NO_STORE } from "@/lib/push/auth";
import { pushSettings } from "@/lib/push/config";
import { runPushCheck } from "@/lib/push/run";
import { createWebPushSender } from "@/lib/push/sender";
import { getPushStore } from "@/lib/push/store";

export const maxDuration = 60;

async function handle(request: Request) {
  await connection();
  const secret = cronSecret();
  if (!secret) return fail(503, "not_configured");
  if (!isAuthorized(request.headers.get("authorization"), secret)) return fail(401, "unauthorized");

  const settings = pushSettings();
  const store = settings.enabled ? getPushStore() : null;
  if (!store) return fail(503, "push_disabled");

  const payload = await loadFreshQuotes();
  if (!payload) return fail(503, "data_unavailable");

  try {
    const result = await runPushCheck({
      store,
      payload,
      send: createWebPushSender({ subject: settings.subject, publicKey: settings.publicKey, privateKey: settings.privateKey }),
      now: Date.now(),
      budgetMs: 25_000,
      batchSize: 10,
    });
    return Response.json(result, { headers: NO_STORE });
  } catch (e) {
    console.error("[push/check] failed:", e instanceof Error ? e.message : "unknown");
    return fail(503, "store_error");
  }
}

export const GET = handle;
export const POST = handle;
