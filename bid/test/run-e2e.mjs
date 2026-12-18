// [WS0] e2e 전체 실행: test/e2e.mjs(기존) 다음에 test/e2e-*.mjs 를 이름 순서대로 하나씩 돌린다. 하나라도 실패하면 멈춘다.
//   BASE, PERSIST 환경 변수는 각 파일에 그대로 넘어간다 (wrangler dev --test-scheduled 가 떠 있어야 한다)
//   ONLY=e2e-auth 처럼 주면 그 파일만 돌린다
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL(".", import.meta.url));
const files = ["e2e.mjs", ...readdirSync(dir).filter((f) => /^e2e-.+\.mjs$/.test(f)).sort()]
  .filter((f) => !process.env.ONLY || f.startsWith(process.env.ONLY));
for (const f of files) {
  console.log(`\n=== ${f} ===`);
  const r = spawnSync(process.execPath, [dir + f], { stdio: "inherit", env: process.env });
  if (r.status !== 0) { console.error(`FAILED: ${f}`); if (!process.env.KEEP) process.exit(r.status || 1); process.exitCode = 1; }
}
console.log(`\nE2E FILES PASSED (${files.length})`);
