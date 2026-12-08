// [WS0] 스키마·마이그레이션: 새로 만든 DB 와 (운영 스키마 + migrations) 로 올린 DB 가 같은 구조인지
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { openD1, structure, migrationFiles, read, ROOT } from "./db.mjs";

test("DB: schema.sql == 0001_baseline + 0002_platform (+ later migrations)", () => {
  const fresh = structure(openD1(["schema.sql"]));
  const upgraded = structure(openD1(migrationFiles("migrations")));
  assert.deepEqual(upgraded, fresh);
});

test("0001_baseline is the 2026-12-08 production schema (git HEAD) and only uses IF NOT EXISTS", () => {
  const base = read("migrations/0001_baseline.sql");
  for (const stmt of base.split(";").map((s) => s.replace(/--.*$/gm, "").trim()).filter(Boolean)) assert.match(stmt, /IF NOT EXISTS/, stmt.slice(0, 60));
  let head = null;
  try { head = execFileSync("git", ["show", "HEAD:./schema.sql"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch {}
  // HEAD 가 이미 새 스키마로 바뀐 뒤(커밋 후)에는 비교하지 않는다
  if (head && !head.includes("[WS0] begin")) assert.ok(base.endsWith(head), "baseline must equal git HEAD schema.sql");
});

test("baseline also applies cleanly on top of an existing production DB (no-op)", () => {
  const d = openD1(["migrations/0001_baseline.sql"]);
  d.sync.exec("INSERT INTO bids (id,no,ord,kind,name,first_seen,updated_at) VALUES ('a-000','a','000','용역','x','t','t')");
  d.sync.exec(read("migrations/0001_baseline.sql"));
  d.sync.exec(read("migrations/0002_platform.sql"));
  const row = d.q("SELECT src, re_ntce, bef_no FROM bids")[0];
  assert.deepEqual(row, { src: "g2b", re_ntce: 0, bef_no: "" });
});

test("HIST / HISTB: schema files == their migrations", () => {
  assert.deepEqual(structure(openD1(migrationFiles("migrations/hist"))), structure(openD1(["schema-hist.sql"])));
  assert.deepEqual(structure(openD1(migrationFiles("migrations/histb"))), structure(openD1(["schema-hist-bidders.sql"])));
});

test("schema files carry owner fences", () => {
  const s = read("schema.sql");
  for (const ws of ["WS0", "WS1", "WS2", "WS4"]) {
    assert.ok(s.includes(`-- [${ws}] begin`) && s.includes(`-- [${ws}] end`), ws);
    assert.ok(s.indexOf(`-- [${ws}] begin`) < s.indexOf(`-- [${ws}] end`), ws);
  }
  assert.ok(read("schema-hist.sql").includes("-- [WS1] begin"));
  assert.ok(read("schema-hist-bidders.sql").includes("-- [WS1] begin"));
});

test("users: one row per (provider, provider_id); kakao and google ids never collide", () => {
  const d = openD1(["schema.sql"]);
  const ins = (p, id) => d.sync.prepare("INSERT INTO users (provider, provider_id, created_at) VALUES (?, ?, 't')").run(p, id);
  ins("kakao", "900001");
  ins("google", "900001");
  assert.throws(() => ins("kakao", "900001"), /UNIQUE/);
  const cols = d.q("PRAGMA table_info(users)").map((c) => c.name);
  assert.ok(cols.includes("provider") && cols.includes("provider_id") && !cols.includes("kakao_id"));
  assert.ok(d.q("PRAGMA table_info(subs)").some((c) => c.name === "user_id"));
});
