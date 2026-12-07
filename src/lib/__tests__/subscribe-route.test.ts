import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/subscribe/route";

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost/api/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json", host: "localhost", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("POST /api/subscribe", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("accepts a valid sign-up in demo mode without storing anything", async () => {
    vi.stubEnv("NEWSLETTER_WEBHOOK_URL", "");
    vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await post({ email: " User@Example.com ", privacyConsent: true, source: "home" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, mode: "demo" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects bad input", async () => {
    expect((await post("{not json")).status).toBe(400);
    expect((await post([])).status).toBe(400);
    expect((await post({ email: "nope", privacyConsent: true })).status).toBe(400);
    const noConsent = await post({ email: "a@b.co" });
    expect(noConsent.status).toBe(400);
    expect((await noConsent.json()).error).toBe("consent_required");
    expect((await post({ email: `${"a".repeat(3000)}@b.co`, privacyConsent: true })).status).toBe(413);
  });

  it("rejects cross-site and non-JSON requests", async () => {
    expect((await post({ email: "a@b.co", privacyConsent: true }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post({ email: "a@b.co", privacyConsent: true }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post({ email: "a@b.co", privacyConsent: true }, { origin: "http://localhost" })).status).toBe(200);
    expect((await post("email=a@b.co", { "content-type": "application/x-www-form-urlencoded" })).status).toBe(415);
  });

  it("never forwards to a non-https webhook and never calls it for honeypot hits", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NEWSLETTER_WEBHOOK_URL", "http://insecure.example/hook");
    expect(await (await post({ email: "a@b.co", privacyConsent: true })).json()).toEqual({ ok: true, mode: "demo" });
    vi.stubEnv("NEWSLETTER_WEBHOOK_URL", "https://hooks.example/hook");
    expect(await (await post({ email: "a@b.co", privacyConsent: true, hp: "bot" })).json()).toEqual({ ok: true, mode: "demo" });
    expect(fetchSpy).not.toHaveBeenCalled();
    const ok = await post({ email: "a@b.co", privacyConsent: true, marketingConsent: true });
    expect(await ok.json()).toEqual({ ok: true, mode: "webhook" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(sent.email).toBe("a@b.co");
    expect(sent.marketingConsent).toBe(true);
    expect(typeof sent.marketingConsentAt).toBe("string");
  });
});
