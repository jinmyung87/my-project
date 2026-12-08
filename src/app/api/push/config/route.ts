/**
 * GET /api/push/config — is "브라우저를 닫아도 받기 (웹 푸시)" available, and the VAPID public key.
 *   200 { enabled: true, publicKey } | { enabled: false }   (no-store)
 * Request-time (`connection()`), so env changes apply without a rebuild.
 */
import { connection } from "next/server";
import { pushSettings } from "@/lib/push/config";
import { NO_STORE } from "@/lib/push/auth";

export async function GET() {
  await connection();
  const s = pushSettings();
  return Response.json(s.enabled ? { enabled: true, publicKey: s.publicKey } : { enabled: false }, { headers: NO_STORE });
}
