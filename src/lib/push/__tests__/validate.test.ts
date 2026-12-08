import { describe, expect, it } from "vitest";
import { MAX_ALERTS } from "@/components/live/alertEngine";
import { carryAlertState, isAllowedEndpoint, isExpired, parseAlertList, parseRecord, parseSubscription, RECORD_TTL_MS } from "../validate";

const P256 = "B" + "a".repeat(86); // 87 chars
const AUTH = "c".repeat(22);

describe("push endpoint allowlist (SSRF guard)", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc:def",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
    "https://wns2-par02p.notify.windows.com/w/?token=AwYAAAB",
    "https://web.push.apple.com/QGuQyavXutnMH",
    "https://api.push.apple.com/3/device/x",
  ])("accepts %s", (u) => expect(isAllowedEndpoint(u)).toBe(true));

  it.each([
    "http://fcm.googleapis.com/fcm/send/abc", // not https
    "https://fcm.googleapis.com:8443/fcm/send/abc", // port
    "https://user:pw@fcm.googleapis.com/x", // credentials
    "https://evil.com/fcm.googleapis.com",
    "https://fcm.googleapis.com.evil.com/x",
    "https://notify.windows.com.evil.com/x",
    "https://push.services.mozilla.com/x", // bare suffix without subdomain
    "https://evilpush.services.mozilla.com/x", // suffix must include the dot
    "https://127.0.0.1/x",
    "https://localhost/x",
    "https://169.254.169.254/latest/meta-data",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "not a url",
    `https://fcm.googleapis.com/${"a".repeat(1100)}`,
    42,
    null,
  ])("rejects %s", (u) => expect(isAllowedEndpoint(u)).toBe(false));
});

describe("parseSubscription", () => {
  const ok = { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: P256, auth: AUTH }, expirationTime: null };
  it("accepts toJSON() shape and drops extra fields", () => {
    expect(parseSubscription(ok)).toEqual({ endpoint: ok.endpoint, keys: { p256dh: P256, auth: AUTH } });
  });
  it("rejects bad keys / endpoint", () => {
    expect(parseSubscription({ ...ok, endpoint: "https://example.com/x" })).toBeNull();
    expect(parseSubscription({ ...ok, keys: { p256dh: "short", auth: AUTH } })).toBeNull();
    expect(parseSubscription({ ...ok, keys: { p256dh: P256, auth: "bad key with spaces!!" } })).toBeNull();
    expect(parseSubscription({ endpoint: ok.endpoint })).toBeNull();
    expect(parseSubscription([])).toBeNull();
  });
});

describe("parseAlertList", () => {
  const a = (i: number) => ({ id: `a${i}`, kind: "above", key: "coin:bitcoin", value: 1000 + i, createdAt: 1, enabled: true });
  it("validates with the existing alert validator", () => {
    expect(parseAlertList([a(1), { id: "z", kind: "zone", asset: "bitcoin" }])).toHaveLength(2);
    expect(parseAlertList([])).toEqual([]);
  });
  it(`caps at ${MAX_ALERTS} and rejects invalid / duplicate entries`, () => {
    expect(parseAlertList(Array.from({ length: MAX_ALERTS }, (_, i) => a(i)))).toHaveLength(MAX_ALERTS);
    expect(parseAlertList(Array.from({ length: MAX_ALERTS + 1 }, (_, i) => a(i)))).toBeNull();
    expect(parseAlertList([a(1), a(1)])).toBeNull();
    expect(parseAlertList([{ ...a(1), value: -5 }])).toBeNull();
    expect(parseAlertList([{ ...a(1), id: "<script>" }])).toBeNull();
    expect(parseAlertList("nope")).toBeNull();
  });
});

describe("records", () => {
  const rec = {
    v: 1,
    id: "0123456789abcdef0123456789abcdef01234567",
    sub: { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: P256, auth: AUTH } },
    alerts: [{ id: "a1", kind: "move", key: "coin:bitcoin", pct: 3, createdAt: 1, enabled: true }, { id: "bad" }],
    createdAt: 1,
    updatedAt: 2,
  };
  it("parses stored records, dropping invalid alerts", () => {
    const r = parseRecord(rec);
    expect(r?.alerts).toHaveLength(1);
    expect(parseRecord({ ...rec, id: "../../x" })).toBeNull();
    expect(parseRecord({ ...rec, sub: { ...rec.sub, endpoint: "https://evil.com" } })).toBeNull();
    expect(parseRecord({ ...rec, updatedAt: "x" })).toBeNull();
  });
  it("expires after 90 days without a browser sync", () => {
    expect(isExpired({ updatedAt: 0 }, RECORD_TTL_MS)).toBe(false);
    expect(isExpired({ updatedAt: 0 }, RECORD_TTL_MS + 1)).toBe(true);
  });
  it("carries engine state only for unchanged definitions", () => {
    const prev = [
      { id: "a", kind: "above" as const, key: "coin:bitcoin", value: 10, createdAt: 1, enabled: true, armed: false, lastFiredAt: 99, fireCount: 2 },
      { id: "b", kind: "above" as const, key: "coin:bitcoin", value: 10, createdAt: 1, enabled: true, armed: false, lastFiredAt: 99 },
    ];
    const incoming = [
      { id: "a", kind: "above" as const, key: "coin:bitcoin", value: 10, createdAt: 1, enabled: true, armed: true },
      { id: "b", kind: "above" as const, key: "coin:bitcoin", value: 20, createdAt: 1, enabled: true, armed: true }, // edited
    ];
    const [a, b] = carryAlertState(incoming, prev);
    expect(a).toMatchObject({ armed: false, lastFiredAt: 99, fireCount: 2 });
    expect(b).toMatchObject({ value: 20, armed: true });
    expect(b.lastFiredAt).toBeUndefined();
  });
});
