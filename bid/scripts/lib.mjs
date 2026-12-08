// [WS0] scripts/*.mjs 공용: 스키마 파일·DB 이름 표와 판단 함수 (단위 테스트가 이 함수들을 직접 부른다)
export const DATABASES = [
  { binding: "DB", name: "bid-alert", schema: "schema.sql", migrations: "migrations", probe: "bids" },
  { binding: "HIST", name: "bid-hist", schema: "schema-hist.sql", migrations: "migrations/hist", probe: "notices" },
  { binding: "HISTB", name: "bid-hist-bidders", schema: "schema-hist-bidders.sql", migrations: "migrations/histb", probe: "bidders" },
];

// 원격 DB 에 전체 스키마 파일(schema*.sql)을 돌려도 되는지. rows 는 probe 표의 행 수(모르면 null).
// 행이 있거나 셀 수 없으면 거절한다. 원격에는 migrations 만 적용한다.
export function remoteFileAllowed(file, rows) {
  const base = String(file).split(/[\\/]/).pop();
  if (!/^schema.*\.sql$/i.test(base)) return { ok: false, why: "원격 DB 에는 migrations 폴더의 파일만 적용합니다 (wrangler d1 migrations apply)" };
  if (rows === null || rows === undefined || Number.isNaN(Number(rows))) return { ok: false, why: "행 수를 확인하지 못해 멈춥니다" };
  if (Number(rows) > 0) return { ok: false, why: `이미 자료가 ${rows}행 있는 DB 입니다. 전체 스키마 대신 migrations 를 적용하세요` };
  return { ok: true, why: "" };
}

// wrangler.toml 에 아직 만들지 않은 원격 자원(PLACEHOLDER)이 남았는지
export function placeholders(toml) {
  return String(toml).split(/\r?\n/).filter((line) => {
    if (/^\s*#/.test(line)) return false; // 주석 줄은 보지 않는다
    const [code, comment = ""] = line.split("#");
    // database_id 는 값에, R2 버킷은 bucket_name 줄의 주석에 PLACEHOLDER 표시가 남는다
    return /PLACEHOLDER/.test(code) || (/^\s*bucket_name/.test(code) && /PLACEHOLDER/.test(comment));
  }).map((l) => l.trim());
}

// PLACEHOLDER 가 남은 [[d1_databases]]·[[r2_buckets]] 블록을 뺀 설정. → { text, removed: [바인딩 이름] }
// 무료 요금제에서 아직 만들지 않은 HIST·HISTB·FILES 없이 배포할 때 쓴다 (기능은 꺼지고 /admin 에 상태가 보인다).
export function stripPlaceholderBlocks(toml) {
  const lines = String(toml).split(/\r?\n/);
  const out = [], removed = [];
  let block = null;
  const flush = () => {
    if (!block) return;
    const isRes = /^\s*\[\[(d1_databases|r2_buckets)\]\]/.test(block[0]);
    if (isRes && placeholders(block.join("\n")).length) {
      const b = block.map((l) => /^\s*binding\s*=\s*"([^"]+)"/.exec(l)).find(Boolean);
      removed.push(b ? b[1] : block[0].trim());
    } else out.push(...block);
    block = null;
  };
  for (const line of lines) {
    if (/^\s*\[/.test(line)) { flush(); block = [line]; }
    else if (block) block.push(line);
    else out.push(line);
  }
  flush();
  return { text: out.join("\n"), removed };
}

// 이 저장소에 설치된 wrangler 를 셸 없이 실행한다 (경로에 공백이 있어도 인자가 깨지지 않는다)
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
export const ROOT = fileURLToPath(new URL("../", import.meta.url));
const WRANGLER = ROOT + "node_modules/wrangler/bin/wrangler.js";
export const wrangler = (args, opts = {}) => execFileSync(process.execPath, [WRANGLER, ...args], { cwd: ROOT, stdio: "inherit", ...opts });
