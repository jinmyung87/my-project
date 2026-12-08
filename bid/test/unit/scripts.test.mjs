// [WS0] scripts/: 원격 DB 보호, 배포 전 확인
import { test } from "node:test";
import assert from "node:assert/strict";
import { remoteFileAllowed, placeholders, stripPlaceholderBlocks, DATABASES } from "../../scripts/lib.mjs";
import { read } from "./db.mjs";

test("db:remote guard refuses a full schema on a DB with rows, or when rows are unknown", () => {
  assert.equal(remoteFileAllowed("schema.sql", 3838).ok, false);
  assert.equal(remoteFileAllowed("schema-hist.sql", null).ok, false);
  assert.equal(remoteFileAllowed("schema-hist.sql", 0).ok, true);
  assert.equal(remoteFileAllowed("migrate.sql", 0).ok, false, "only schema*.sql may be run as a file");
  assert.equal(remoteFileAllowed("C:\\x\\schema-hist-bidders.sql", 0).ok, true);
});

// 실제 wrangler.toml 은 자원을 만든 뒤 ID 가 채워진다. 검사는 그 파일에서 ID 를 PLACEHOLDER 로 되돌린 사본으로 한다
const unfilled = (toml) => toml
  .replace(/(database_name = "bid-hist"\s*\ndatabase_id = )"[^"]*"/, '$1"PLACEHOLDER-bid-hist"')
  .replace(/(database_name = "bid-hist-bidders"\s*\ndatabase_id = )"[^"]*"/, '$1"PLACEHOLDER-bid-hist-bidders"')
  .replace(/(bucket_name = "bid-files")[^\n]*/, "$1   # PLACEHOLDER: 버킷을 만들면 이 주석을 지운다");

test("the live wrangler.toml has every remote resource filled", () => {
  assert.deepEqual(placeholders(read("wrangler.toml")), []);
});

test("predeploy finds the uncreated remote resources in wrangler.toml", () => {
  const toml = unfilled(read("wrangler.toml"));
  const left = placeholders(toml);
  assert.equal(left.length, 3, left.join("\n"));
  assert.deepEqual(placeholders('database_id = "b3fa"\n# PLACEHOLDER in a comment line\nbucket_name = "bid-files"\n'), []);
  assert.ok(!/^\s*\[limits\]/m.test(toml), "no [limits] block (Free plan)");
  for (const d of DATABASES) assert.ok(toml.includes(`database_name = "${d.name}"`) && toml.includes(`binding = "${d.binding}"`), d.name);
  assert.ok(/binding = "FILES"/.test(toml));
});

test("predeploy deploys without the uncreated resources (Free plan) instead of stopping", () => {
  const toml = unfilled(read("wrangler.toml"));
  const { text, removed } = stripPlaceholderBlocks(toml);
  assert.deepEqual(removed, ["HIST", "HISTB", "FILES"]);
  assert.deepEqual(placeholders(text), []);
  assert.ok(text.includes('binding = "DB"') && text.includes("[vars]") && text.includes("[triggers]") && text.includes('main = "src/index.js"'));
  const filled = toml.replace("PLACEHOLDER-bid-hist\"", "1234\"");
  assert.deepEqual(stripPlaceholderBlocks(filled).removed, ["HISTB", "FILES"], "a filled block stays in the deploy config");
  assert.ok(/"deploy": "[^"]*predeploy\.mjs --deploy"/.test(read("package.json")), "npm run deploy goes through predeploy");
});
