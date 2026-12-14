import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { judge, readAlive, startAlive, STALE_MS } from "../lib/alive.mjs";

const alive = () => true, dead = () => false;
const now = 10 * 60 * 60_000;

test("멈춘 에이전트 판단: 30분 넘게 alive 가 그대로일 때만 끝낸다", () => {
  assert.equal(judge({ now, lockPid: NaN, lockMs: 0, aliveMs: 0, pidAlive: alive }).kill, false);          // 안 돌고 있음
  assert.equal(judge({ now, lockPid: 42, lockMs: 1, aliveMs: 1, pidAlive: dead }).kill, false);            // pid 이미 끝남
  assert.equal(judge({ now, lockPid: 42, lockMs: now - 3600_000, aliveMs: now - 60_000, pidAlive: alive }).kill, false); // 1분 전 살아 있음
  assert.equal(judge({ now, lockPid: 42, lockMs: now - 3600_000, aliveMs: now - STALE_MS + 1000, pidAlive: alive }).kill, false);
  const r = judge({ now, lockPid: 42, lockMs: now - 3600_000, aliveMs: now - STALE_MS - 60_000, pidAlive: alive });
  assert.equal(r.kill, true); assert.match(r.why, /31분째/);
  // alive 가 예전 실행 것이면 이번 잠금 시각부터 센다 (막 시작한 에이전트를 끄지 않음)
  assert.equal(judge({ now, lockPid: 42, lockMs: now - 60_000, aliveMs: now - 5 * 3600_000, pidAlive: alive }).kill, false);
  // alive 파일이 없어도 잠금이 오래됐으면 끝낸다
  assert.equal(judge({ now, lockPid: 42, lockMs: now - STALE_MS - 1, aliveMs: null, pidAlive: alive }).kill, true);
});

test("alive 파일: 시작할 때 바로 쓰고 읽힌다", () => {
  const d = mkdtempSync(join(tmpdir(), "alive-"));
  try {
    assert.equal(readAlive(d), null);
    const a = startAlive(d, () => 1234567);
    assert.equal(readAlive(d), 1234567);
    a.stop();
  } finally { rmSync(d, { recursive: true, force: true }); }
});
