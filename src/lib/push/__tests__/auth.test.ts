import { describe, expect, it } from "vitest";
import { isAuthorized, isCrossSite, readJsonObject, recordIdFor } from "../auth";

const SECRET = "s3cret-value-that-is-long-enough";

describe("cron auth", () => {
  it("accepts only the exact bearer secret", () => {
    expect(isAuthorized(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(isAuthorized(`bearer ${SECRET}`, SECRET)).toBe(true);
    expect(isAuthorized(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(isAuthorized(`Bearer ${SECRET.slice(1)}`, SECRET)).toBe(false);
    expect(isAuthorized(SECRET, SECRET)).toBe(false);
    expect(isAuthorized("Bearer ", SECRET)).toBe(false);
    expect(isAuthorized(null, SECRET)).toBe(false);
  });
  it("rejects everything when no secret is configured", () => {
    expect(isAuthorized("Bearer ", null)).toBe(false);
    expect(isAuthorized(`Bearer ${SECRET}`, null)).toBe(false);
  });
});

describe("request helpers", () => {
  it("hashes endpoints to a stable id", () => {
    const id = recordIdFor("https://fcm.googleapis.com/fcm/send/x");
    expect(id).toMatch(/^[a-f0-9]{40}$/);
    expect(recordIdFor("https://fcm.googleapis.com/fcm/send/x")).toBe(id);
  });
  it("rejects cross-site browser requests", () => {
    const req = (h: Record<string, string>) => new Request("https://site.test/api/push/subscribe", { method: "POST", headers: h });
    expect(isCrossSite(req({ host: "site.test", origin: "https://evil.test" }))).toBe(true);
    expect(isCrossSite(req({ host: "site.test", origin: "https://site.test" }))).toBe(false);
    expect(isCrossSite(req({ "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(isCrossSite(req({}))).toBe(false);
  });
  it("enforces JSON + size cap", async () => {
    const post = (body: string, type = "application/json") =>
      new Request("https://site.test/x", { method: "POST", headers: { "content-type": type, host: "site.test" }, body });
    expect(await readJsonObject(post('{"a":1}'), 100)).toEqual({ a: 1 });
    expect(((await readJsonObject(post("x".repeat(200)), 100)) as Response).status).toBe(413);
    expect(((await readJsonObject(post("{}", "text/plain"), 100)) as Response).status).toBe(415);
    expect(((await readJsonObject(post("[1]"), 100)) as Response).status).toBe(400);
  });
});
