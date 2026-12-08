// [WS4] 아침 메일 구역: 재입찰 예상 창, 관심 업체 낙찰(알게 된 때 기준), 대량 사전규격·발주계획, 저장한 구역 목록
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./db.mjs";
import { prepare, sectionsFor, sectionsOf, DEFAULT_SECTIONS, SAVED_MARK } from "../../src/features/digest-sections.js";
import { upsertSql } from "../../src/collect/tables.js";

const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const day = (d, n) => new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10);

test("expiry: regular recipient sees contracts entering the 30-day window even with >200 near ones", async () => {
  const env = makeEnv();
  const now = new Date("2026-12-08T00:00:00Z");
  const today = kst(now).slice(0, 10);
  const t = now.toISOString();
  for (let i = 0; i < 300; i++) env.HIST.q("INSERT INTO contracts (id,kind,name,org,rebid_dt,end_dt,updated_at) VALUES (?, '용역', ?, '구청', ?, ?, ?)", `c${i}`, `청사 청소 용역 ${i}`, day(now, 1 + (i % 20)), day(now, 60), t);
  env.HIST.q("INSERT INTO contracts (id,kind,name,org,rebid_dt,end_dt,updated_at) VALUES ('new1','용역','시청 청소 용역 새 창','시청',?,?,?)", day(now, 30), day(now, 75), t);
  const sub = { id: "s", user_id: 1, keywords: "청소", last_sent: new Date(now.getTime() - 864e5).toISOString() };
  const first = { id: "f", user_id: 2, keywords: "청소", last_sent: null };
  const ctx = await prepare(env, [sub, first], now);
  const sx = sectionsFor(ctx, sub, "https://x").find((s) => s.key === "expiry");
  assert.ok(sx, "expiry section present");
  assert.equal(sx.count, 1);
  assert.ok(sx.html.includes("새 창"));
  const fx = sectionsFor(ctx, first, "https://x").find((s) => s.key === "expiry");
  assert.ok(fx && fx.count > 100 && ctx.contracts.every((c) => c.rebid_dt >= today), "first digest still gets the near ones");
});

test("company wins: chosen by when we learned the award (updated_at), not the opening date", async () => {
  const env = makeEnv();
  const now = new Date("2026-12-08T00:00:00Z");
  const last = new Date(now.getTime() - 864e5).toISOString();
  env.DB.q("INSERT INTO watches (user_id, type, value, created_at) VALUES (1, 'company', '1234567890', ?)", last);
  const ins = (id, opened, upd) => env.HIST.q("INSERT INTO awards (id,no,ord,kind,name,org,openg_dt,winner_bizno,winner_nm,amt,rate,status,updated_at) VALUES (?, ?, '000', '용역', ?, '구청', ?, '1234567890', '경쟁사', 100, 88.1, 'awarded', ?)", id, id, `낙찰 ${id}`, opened, upd);
  ins("late", "2026-11-28 10:00:00", new Date(now.getTime() - 3600e3).toISOString());   // 열흘 전 개찰, 어제 밤 등록
  ins("old", "2026-12-07 10:00:00", new Date(now.getTime() - 2 * 864e5).toISOString()); // 지난 메일 전에 이미 알림
  const sub = { id: "s", user_id: 1, keywords: "청소", last_sent: last };
  const ctx = await prepare(env, [sub], now);
  const c = sectionsFor(ctx, sub, "https://x").find((s) => s.key === "company");
  assert.ok(c && c.count === 1 && c.html.includes("낙찰 late") && c.html.includes("2026-11-28"), c?.html);
});

test("awards.updated_at only moves when a winner appears or status advances", () => {
  const sql = upsertSql("awards", ["id", "no", "ord", "kind", "status", "winner_bizno", "updated_at"]);
  const env = makeEnv();
  const run = (st, w, at) => env.HIST.sync.prepare(sql).run("a1", "N", "000", "용역", st, w, at);
  run("opened", "", "2026-12-01T00:00:00Z");
  run("opened", "", "2026-12-02T00:00:00Z");
  assert.equal(env.HIST.q("SELECT updated_at FROM awards")[0].updated_at, "2026-12-01T00:00:00Z", "same data again: unchanged");
  run("awarded", "1234567890", "2026-12-03T00:00:00Z");
  assert.equal(env.HIST.q("SELECT updated_at FROM awards")[0].updated_at, "2026-12-03T00:00:00Z", "winner appears: moves");
  run("awarded", "1234567890", "2026-12-04T00:00:00Z");
  assert.equal(env.HIST.q("SELECT updated_at FROM awards")[0].updated_at, "2026-12-03T00:00:00Z");
});

test("prespec/plan: a busy run with one first_seen does not drop matches beyond 200 rows", async () => {
  const env = makeEnv();
  const now = new Date("2026-12-08T00:00:00Z");
  const fs = kst(new Date(now.getTime() - 3600e3));
  for (let i = 0; i < 900; i++) env.DB.q("INSERT INTO orderplans (id,kind,name,org,first_seen,updated_at) VALUES (?, '용역', ?, '기관', ?, ?)", `p${i}`, i % 100 === 7 ? `청사 청소 ${i}` : `도로 보수 ${i}`, fs, fs);
  const sub = { id: "s", user_id: 1, keywords: "청소", last_sent: new Date(now.getTime() - 864e5).toISOString() };
  const ctx = await prepare(env, [sub], now);
  const p = sectionsFor(ctx, sub, "https://x").find((s) => s.key === "plan");
  assert.equal(p?.count, 9);
});

test("sections: a saved list equal to the column default is not read as 'all on'", () => {
  assert.equal(sectionsOf({ sections: DEFAULT_SECTIONS }).has("company"), true, "never saved: all on");
  const saved = sectionsOf({ sections: `${DEFAULT_SECTIONS},${SAVED_MARK}` });
  assert.equal(saved.has("company"), false);
  assert.equal(saved.has("support"), false);
  assert.equal(saved.has("expiry"), true);
});
