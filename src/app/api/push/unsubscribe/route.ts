/**
 * POST /api/push/unsubscribe — forget this browser's push registration.
 * Request JSON: { endpoint }  →  200 { ok: true } (also when it was not stored), 400 invalid_endpoint,
 * 403/413/415 like /api/push/subscribe, 503 push_disabled | store_error. no-store.
 */
import { connection } from "next/server";
import { pushSettings } from "@/lib/push/config";
import { NO_STORE, fail, readJsonObject, recordIdFor } from "@/lib/push/auth";
import { getPushStore } from "@/lib/push/store";
import { isAllowedEndpoint } from "@/lib/push/validate";

export async function POST(request: Request) {
  await connection();
  const body = await readJsonObject(request, 2_000);
  if (body instanceof Response) return body;
  if (!isAllowedEndpoint(body.endpoint)) return fail(400, "invalid_endpoint");
  const store = pushSettings().store ? getPushStore() : null;
  if (!store) return fail(503, "push_disabled");
  try {
    await store.delete(recordIdFor(body.endpoint));
  } catch (e) {
    console.error("[push/unsubscribe] store error:", e instanceof Error ? e.message : "unknown");
    return fail(503, "store_error");
  }
  return Response.json({ ok: true }, { headers: NO_STORE });
}
