import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { redact, redactDeep } from "../lib/redact.mjs";
import { factCheck } from "../lib/factcheck.mjs";
import { runProc, killTree } from "../lib/proc.mjs";
import { scrub, addSecret } from "../lib/log.mjs";
import { tmp } from "./helpers.mjs";

test("개인정보 지우기: 직함 붙은 이름, 전화, 이메일", () => {
  const r = redact("담당: 홍길동 팀장 (010-1234-5678, hong@test.go.kr), 문의 02-123-4567. 유지관리 담당 배정");
  assert.ok(!r.text.includes("홍길동"));
  assert.ok(!r.text.includes("010-1234-5678"));
  assert.ok(!r.text.includes("hong@test.go.kr"));
  assert.ok(!r.text.includes("02-123-4567"));
  assert.match(r.text, /유지관리 담당/, "업무명은 남긴다");
  assert.deepEqual(r.counts, { name: 1, phone: 2, email: 1 });
  const d = redactDeep({ intro: "김철수 대표가 설립", records: [{ summary: "박영희 PM 수행" }], n: 3 });
  assert.equal(d.count, 2);
  assert.equal(d.value.n, 3);
});

test("사실 확인: 지어낸 숫자·기관을 표시하고 허용 안 된 링크를 지운다", () => {
  const rfp = "정기점검 월 1회. 장애 통보 후 2시간 이내 도착. 사업비 300,000,000원. 발주: 한국시험공단";
  const md = "월 1회 점검합니다. 응답 시간을 37% 단축했습니다. 사업비 3억원 규모. 한국가짜공단 실적. [자료](https://evil.example.com/x) 와 https://www.g2b.go.kr/a 참고. [RFP Ⅲ-2] 2시간 이내.";
  const r = factCheck(md, { rfp, profile: { records: [] } }, { allowHosts: ["www.g2b.go.kr"] });
  const vals = r.flagged.map((f) => f.value);
  assert.ok(vals.includes("37%"), JSON.stringify(vals));
  assert.ok(vals.includes("한국가짜공단"), JSON.stringify(vals));
  assert.ok(!vals.some((v) => v.startsWith("3억")), "단위 환산한 3억원은 근거 있음");
  assert.ok(!vals.includes("1회") && !vals.some((v) => v.startsWith("2시간")));
  assert.match(r.text, /⟦근거 없음: 37%⟧/);
  assert.ok(!r.text.includes("evil.example.com"));
  assert.ok(r.text.includes("https://www.g2b.go.kr/a"));
  assert.equal(r.links_removed, 1);
  const c = factCheck("당사 제안 목표: 장애 처리 시간 25% 단축.", { rfp: "", profile: {} });
  assert.equal(c.flagged.length, 0);
  assert.equal(c.commitments.length, 1);
});

test("로그: 키·토큰을 가린다", () => {
  addSecret("super-secret-token-value");
  const s = scrub("Bearer super-secret-token-value sk-ant-abcdefghijklmnop serviceKey=ABCDEF&x=1");
  assert.ok(!s.includes("super-secret-token-value"));
  assert.ok(!s.includes("sk-ant-abcdefghijklmnop"));
  assert.ok(!s.includes("ABCDEF"));
});

test("프로세스: 시간 초과면 자식까지 트리째 끝낸다", async () => {
  const t = tmp();
  try {
    const pidFile = join(t.dir, "child.pid");
    const script = join(t.dir, "parent.mjs");
    writeFileSync(script, `import { spawn } from "node:child_process"; import { writeFileSync } from "node:fs";
const c = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { stdio: "ignore" });
writeFileSync(${JSON.stringify(pidFile)}, String(c.pid)); setInterval(() => {}, 1000);`);
    const t0 = Date.now();
    const r = await runProc({ cmd: process.execPath, args: [script], timeoutMs: 1500, rssLimitMb: 0 });
    assert.equal(r.killedFor, "timeout");
    assert.ok(Date.now() - t0 < 15000);
    const { readFileSync } = await import("node:fs");
    const childPid = Number(readFileSync(pidFile, "utf8"));
    await new Promise((res) => setTimeout(res, 500));
    let alive = true;
    try { process.kill(childPid, 0); } catch { alive = false; }
    if (alive) await killTree(childPid);
    assert.equal(alive, false, "손자 프로세스도 끝나야 한다");
  } finally { t.cleanup(); }
});

test("프로세스: 취소 신호로 멈춘다", async () => {
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 200);
  const r = await runProc({ cmd: process.execPath, args: ["-e", "setInterval(()=>{},1000)"], timeoutMs: 20000, rssLimitMb: 0, signal: ac.signal });
  assert.equal(r.killedFor, "abort");
});
