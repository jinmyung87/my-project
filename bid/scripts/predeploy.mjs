// [WS0] 배포 전 확인 + 배포.
// wrangler.toml 에 아직 만들지 않은 원격 자원(PLACEHOLDER: bid-hist / bid-hist-bidders / bid-files)이 남아 있어도 배포를 멈추지 않는다.
// 그 블록만 뺀 임시 설정(wrangler.deploy.tmp.toml)으로 배포하고, 빠진 기능을 알려 준다. 무료 요금제에서도 그대로 배포된다.
// 나중에 자원을 만들고 database_id 를 넣거나 버킷 줄의 PLACEHOLDER 주석을 지우면, 그 블록이 배포에 들어가고 기능이 켜진다.
//   node scripts/predeploy.mjs           확인만 (무엇이 빠지는지 보여 줌)
//   node scripts/predeploy.mjs --deploy  임시 설정으로 wrangler deploy 후 임시 파일 삭제 (npm run deploy)
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { stripPlaceholderBlocks, ROOT, wrangler } from "./lib.mjs";

const FEATURE = { HIST: "과거 자료·통계·계약 만료 예측", HISTB: "투찰업체·경쟁사 분석", FILES: "첨부 파일·AI 제안서 파일" };
const { text, removed } = stripPlaceholderBlocks(readFileSync(join(ROOT, "wrangler.toml"), "utf8"));
if (removed.length) {
  console.warn("아직 만들지 않은 자원은 빼고 배포합니다. 해당 기능은 꺼지고 /admin 에 상태가 보입니다:");
  for (const b of removed) console.warn(`  ${b}: ${FEATURE[b] || "기능"} 꺼짐`);
  console.warn("켜려면: npx wrangler d1 create bid-hist / npx wrangler d1 create bid-hist-bidders / npx wrangler r2 bucket create bid-files 후 wrangler.toml 의 PLACEHOLDER 를 바꿉니다.");
}
if (!process.argv.includes("--deploy")) { console.log("predeploy: ok"); process.exit(0); }
const tmp = join(ROOT, "wrangler.deploy.tmp.toml");
writeFileSync(tmp, `# scripts/predeploy.mjs 가 만든 임시 배포 설정. 고치지 마세요 (원본: wrangler.toml)\n${text}`, "utf8");
try { wrangler(["deploy", "--config", tmp]); }
finally { rmSync(tmp, { force: true }); }
