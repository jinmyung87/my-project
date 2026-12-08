// [WS0] 뒤 워크스트림 파일이 모두 있고, index.js 가 쓰는 이름을 내보내는지
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { ROOT } from "./db.mjs";

const OWNED = {
  WS1: ["collect/g2b-client", "collect/specs", "collect/normalize", "collect/tables", "collect/quota", "collect/cron", "collect/retention", "collect/agency", "collect/region", "collect/urls", "g2b", "mock"],
  WS2: ["session", "kakao", "google", "auth", "crypto", "admin", "admin-pages", "client/admin-js", "agent-api", "jobs", "mock-kakao", "mock-google", "notify-admin"],
  WS4: ["features/index", "features/eligibility", "features/digest-sections", "features/competitors", "features/expiry", "features/stats", "features/proposals", "feature-pages", "client/me-js", "alerts", "pages", "monitor"],
};

test("every owned module exists and loads", async () => {
  for (const [ws, list] of Object.entries(OWNED)) for (const f of list) {
    assert.ok(existsSync(`${ROOT}src/${f}.js`), `${ws}: src/${f}.js`);
    await import(`../../src/${f}.js`);
  }
});

test("handler chain members export handle(req, env, c) and stubs pass (null)", async () => {
  for (const f of ["mock", "mock-kakao", "mock-google", "agent-api", "auth", "admin", "features/index"]) {
    const m = await import(`../../src/${f}.js`);
    assert.equal(typeof m.handle, "function", f);
  }
  const cron = await import("../../src/collect/cron.js");
  assert.equal(typeof cron.hourly, "function");
  assert.equal(typeof cron.OWNS_SYNC, "boolean");
  const session = await import("../../src/session.js");
  assert.equal(typeof session.current, "function");
  const jobs = await import("../../src/jobs.js");
  for (const n of ["enqueue", "validatePayload", "requeueStale", "claim", "complete", "fail", "checkAgentHealth"]) assert.equal(typeof jobs[n], "function", n);
  assert.ok(jobs.NEXT && jobs.ROW_SCOPE);
});
