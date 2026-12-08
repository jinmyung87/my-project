/**
 * One scheduled check run (called by GET|POST /api/push/check every ~10 minutes).
 * No Next imports, no clock except the injected one — unit-tested with a memory store + fake sender.
 *
 * For every stored browser: evaluate its conditions with the same pure alert engine the open tab uses
 * (fire once per crossing, re-arm with hysteresis, 5-min cooldown, ≤ MAX_FIRES_PER_RUN per subscription),
 * send the fires as web pushes, persist the engine state, drop gone (404/410) and expired subscriptions.
 */
import { evaluateAlerts, type AlertFire } from "@/components/live/alertEngine";
import { safeInternalHref } from "@/components/live/notify";
import type { QuotesPayload } from "@/components/live/types";
import type { PushStore } from "./store";
import type { PushMessage, PushRecord, PushSubscriptionJSON } from "./types";
import { carryAlertState, isExpired } from "./validate";

export type SendResult = { ok: true } | { ok: false; gone: boolean; status?: number };
export type PushSender = (sub: PushSubscriptionJSON, message: PushMessage) => Promise<SendResult>;

export interface RunOptions {
  store: PushStore;
  payload: QuotesPayload;
  send: PushSender;
  /** epoch ms used for the engine + expiry */
  now: number;
  /** monotonic-ish clock for the time budget (defaults to Date.now) */
  clock?: () => number;
  /** stop starting new batches after this many ms */
  budgetMs?: number;
  batchSize?: number;
  /** overall cap on pushes per run */
  maxSends?: number;
}

export interface RunResult {
  ok: true;
  subscriptions: number;
  evaluated: number;
  sent: number;
  failed: number;
  removedGone: number;
  removedExpired: number;
  removedInvalid: number;
  truncated: boolean;
  asOf: number;
}

export function toPushMessage(f: AlertFire): PushMessage {
  return {
    title: f.title.slice(0, 80),
    body: f.body.slice(0, 240),
    url: safeInternalHref(f.href),
    tag: f.tag.slice(0, 64),
  };
}

export async function runPushCheck(o: RunOptions): Promise<RunResult> {
  const clock = o.clock ?? Date.now;
  const started = clock();
  const budget = o.budgetMs ?? 25_000;
  const batchSize = Math.max(1, o.batchSize ?? 10);
  const maxSends = o.maxSends ?? 1000;
  const r: RunResult = {
    ok: true,
    subscriptions: 0,
    evaluated: 0,
    sent: 0,
    failed: 0,
    removedGone: 0,
    removedExpired: 0,
    removedInvalid: 0,
    truncated: false,
    asOf: o.payload.asOf,
  };

  const ids = await o.store.listIds();
  r.subscriptions = ids.length;

  for (let i = 0; i < ids.length; i += batchSize) {
    if (clock() - started > budget || r.sent >= maxSends) {
      r.truncated = true;
      break;
    }
    const batch = ids.slice(i, i + batchSize);
    const recs = await o.store.getMany(batch);
    await Promise.all(batch.map((id, j) => handleOne(id, recs[j] ?? null)));
  }
  return r;

  async function handleOne(id: string, rec: PushRecord | null) {
    if (!rec) {
      // expired in Redis (TTL) or unreadable → clean the index
      r.removedInvalid++;
      await o.store.delete(id);
      return;
    }
    if (isExpired(rec, o.now)) {
      r.removedExpired++;
      await o.store.delete(id);
      return;
    }
    r.evaluated++;
    const { next, fired, changed } = evaluateAlerts(rec.alerts, o.payload, o.now);
    let sentHere = 0;
    const unsent = new Set<string>();
    for (const f of fired) {
      if (r.sent >= maxSends) {
        unsent.add(f.id); // over the run cap: leave this condition armed for the next run
        continue;
      }
      const res = await o.send(rec.sub, toPushMessage(f)).catch((): SendResult => ({ ok: false, gone: false }));
      if (res.ok) {
        r.sent++;
        sentHere++;
      } else if (res.gone) {
        r.removedGone++;
        await o.store.delete(rec.id);
        return;
      } else {
        r.failed++;
      }
    }
    if (!changed && !sentHere) return;
    const prevById = new Map(rec.alerts.map((a) => [a.id, a]));
    const evaluated = unsent.size ? next.map((a) => (unsent.has(a.id) ? (prevById.get(a.id) ?? a) : a)) : next;
    // re-read so a browser sync that happened meanwhile is not overwritten; carry our engine state over
    const fresh = await o.store.get(rec.id);
    if (!fresh) return;
    const updated: PushRecord = {
      ...fresh,
      alerts: carryAlertState(fresh.alerts, evaluated),
      lastSentAt: sentHere ? o.now : fresh.lastSentAt,
    };
    await o.store.put(updated);
  }
}
