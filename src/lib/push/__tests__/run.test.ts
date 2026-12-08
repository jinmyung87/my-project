import { describe, expect, it } from "vitest";
import { FIRE_COOLDOWN_MS, MAX_FIRES_PER_RUN, type AlertCondition } from "@/components/live/alertEngine";
import type { QuotesPayload } from "@/components/live/types";
import { runPushCheck, type PushSender, type SendResult } from "../run";
import { createMemoryStore, createUpstashStore } from "../store";
import type { PushMessage, PushRecord } from "../types";
import { RECORD_TTL_MS } from "../validate";

const T0 = 1_800_000_000_000;
const P256 = "B" + "a".repeat(86);
const AUTH = "c".repeat(22);

function payload(btc: number): QuotesPayload {
  return {
    v: 1,
    asOf: T0 / 1000,
    stale: false,
    q: { "coin:bitcoin": { n: "비트코인", p: btc, c: 1, cur: "KRW", u: 47_000, href: "/bitcoin" } },
    ta: {},
  };
}

function record(id: string, alerts: AlertCondition[], over: Partial<PushRecord> = {}): PushRecord {
  return {
    v: 1,
    id: id.padEnd(40, "0"),
    sub: { endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, keys: { p256dh: P256, auth: AUTH } },
    alerts,
    createdAt: T0,
    updatedAt: T0,
    ...over,
  };
}

const above = (id: string, value: number): AlertCondition => ({ id, kind: "above", key: "coin:bitcoin", value, createdAt: T0, enabled: true, armed: true });

function fakeSender(result: (endpoint: string) => SendResult = () => ({ ok: true })) {
  const sent: Array<{ endpoint: string; msg: PushMessage }> = [];
  const send: PushSender = async (sub, msg) => {
    sent.push({ endpoint: sub.endpoint, msg });
    return result(sub.endpoint);
  };
  return { send, sent };
}

describe("runPushCheck", () => {
  it("fires once per crossing, persists state, re-arms after moving back", async () => {
    const store = createMemoryStore([record("a", [above("x1", 65_000_000)])]);
    const s = fakeSender();
    const run = (btc: number, i: number) => runPushCheck({ store, payload: payload(btc), send: s.send, now: T0 + i * (FIRE_COOLDOWN_MS + 1) });

    let r = await run(66_000_000, 1);
    expect(r).toMatchObject({ subscriptions: 1, evaluated: 1, sent: 1 });
    expect(s.sent[0].msg).toMatchObject({ url: "/bitcoin", tag: "st-alert-x1" });
    expect(s.sent[0].msg.body).toContain("시세 보기");
    expect(s.sent[0].msg.body).not.toMatch(/매수|매도|사세요|파세요/);
    const stored = store.records.get("a".padEnd(40, "0"))!;
    expect(stored.alerts[0]).toMatchObject({ armed: false, fireCount: 1 });
    expect(stored.lastSentAt).toBe(T0 + (FIRE_COOLDOWN_MS + 1));

    r = await run(66_500_000, 2); // still above → no repeat
    expect(r.sent).toBe(0);
    await run(60_000_000, 3); // back below → re-armed
    expect(store.records.get("a".padEnd(40, "0"))!.alerts[0].armed).toBe(true);
    r = await run(66_000_000, 4); // crosses again → fires again
    expect(r.sent).toBe(1);
    expect(s.sent).toHaveLength(2);
  });

  it("removes subscriptions the push service reports gone (404/410)", async () => {
    const store = createMemoryStore([record("gone", [above("g", 1)]), record("live", [above("l", 1)])]);
    const s = fakeSender((ep) => (ep.endsWith("/gone") ? { ok: false, gone: true, status: 410 } : { ok: true }));
    const r = await runPushCheck({ store, payload: payload(2), send: s.send, now: T0 });
    expect(r).toMatchObject({ sent: 1, removedGone: 1 });
    expect([...store.records.keys()]).toEqual(["live".padEnd(40, "0")]);
  });

  it("counts other failures without deleting", async () => {
    const store = createMemoryStore([record("a", [above("x", 1)])]);
    const r = await runPushCheck({ store, payload: payload(2), send: fakeSender(() => ({ ok: false, gone: false, status: 500 })).send, now: T0 });
    expect(r).toMatchObject({ sent: 0, failed: 1, removedGone: 0 });
    expect(store.records.size).toBe(1);
  });

  it(`caps at ${MAX_FIRES_PER_RUN} notifications per subscription per run`, async () => {
    const alerts = Array.from({ length: 6 }, (_, i) => above(`c${i}`, 1));
    const store = createMemoryStore([record("a", alerts)]);
    const s = fakeSender();
    const r = await runPushCheck({ store, payload: payload(2), send: s.send, now: T0 });
    expect(r.sent).toBe(MAX_FIRES_PER_RUN);
    const r2 = await runPushCheck({ store, payload: payload(2), send: s.send, now: T0 + 1000 });
    expect(r2.sent).toBe(3); // the rest stayed armed for the next run
  });

  it("respects the overall send cap and leaves unsent conditions armed", async () => {
    const store = createMemoryStore([record("a", [above("x", 1), above("y", 1)])]);
    const s = fakeSender();
    const r = await runPushCheck({ store, payload: payload(2), send: s.send, now: T0, maxSends: 1 });
    expect(r.sent).toBe(1);
    const alerts = store.records.get("a".padEnd(40, "0"))!.alerts;
    expect(alerts.filter((a) => a.armed === true)).toHaveLength(1);
  });

  it("stops at the time budget", async () => {
    const store = createMemoryStore(Array.from({ length: 5 }, (_, i) => record(`r${i}`, [above("x", 1)])));
    let t = 0;
    const r = await runPushCheck({ store, payload: payload(2), send: fakeSender().send, now: T0, batchSize: 2, budgetMs: 10, clock: () => (t += 6) });
    expect(r.truncated).toBe(true);
    expect(r.evaluated).toBeLessThan(5);
  });

  it("drops records idle for 90 days", async () => {
    const store = createMemoryStore([record("old", [above("x", 1)], { updatedAt: T0 - RECORD_TTL_MS - 1 })]);
    const s = fakeSender();
    const r = await runPushCheck({ store, payload: payload(2), send: s.send, now: T0 });
    expect(r).toMatchObject({ removedExpired: 1, sent: 0 });
    expect(store.records.size).toBe(0);
  });

  it("does not fire for a condition that is already true on first look", async () => {
    const fresh: AlertCondition = { id: "f", kind: "above", key: "coin:bitcoin", value: 1, createdAt: T0, enabled: true };
    const store = createMemoryStore([record("a", [fresh])]);
    const r = await runPushCheck({ store, payload: payload(2), send: fakeSender().send, now: T0 });
    expect(r.sent).toBe(0);
  });

  it("keeps a browser sync that happened during the run", async () => {
    const store = createMemoryStore([record("a", [above("x", 1)])]);
    const send: PushSender = async () => {
      // user edits conditions while the push is in flight
      await store.put(record("a", [above("x", 1), above("new", 5)], { updatedAt: T0 + 5 }), { fromBrowser: true });
      return { ok: true };
    };
    await runPushCheck({ store, payload: payload(2), send, now: T0 });
    const rec = store.records.get("a".padEnd(40, "0"))!;
    expect(rec.alerts.map((a) => a.id)).toEqual(["x", "new"]);
    expect(rec.alerts[0]).toMatchObject({ armed: false, fireCount: 1 });
    expect(rec.updatedAt).toBe(T0 + 5);
  });
});

describe("Upstash REST store", () => {
  it("speaks the REST protocol without leaking the token into bodies", async () => {
    const calls: Array<{ url: string; body: unknown; auth: string | null }> = [];
    const fake = (async (url: string | URL | Request, init?: RequestInit) => {
      const body: unknown = JSON.parse(String(init?.body));
      calls.push({ url: String(url), body, auth: new Headers(init?.headers).get("authorization") });
      const out = String(url).endsWith("/pipeline") ? [{ result: "OK" }, { result: 1 }] : { result: Array.isArray(body) && body[0] === "SMEMBERS" ? ["abc"] : "OK" };
      return new Response(JSON.stringify(out), { status: 200 });
    }) as typeof fetch;
    const store = createUpstashStore({ url: "https://x.upstash.io", token: "tok" }, fake);
    const rec = record("a", []);
    await store.put(rec, { fromBrowser: true });
    await store.put(rec);
    expect(await store.listIds()).toEqual(["abc"]);
    expect(calls[0]).toMatchObject({ url: "https://x.upstash.io/pipeline", auth: "Bearer tok" });
    expect((calls[0].body as unknown[][])[0].slice(-2)).toEqual(["EX", 90 * 24 * 3600]);
    expect((calls[1].body as unknown[]).slice(-2)).toEqual(["XX", "KEEPTTL"]);
    expect(JSON.stringify(calls.map((c) => c.body))).not.toContain("tok");
  });
});
