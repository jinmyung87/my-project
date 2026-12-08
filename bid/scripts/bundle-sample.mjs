// [WS4] 예시 제안서를 Worker 에 묶는다: samples/ydp-2027/proposal.md (+ proposal.docx) → src/sample-data.js
// 원본 파일은 읽기만 한다. 파일이 없으면 SAMPLE = null 을 써서 /ai-proposal 이 '예시 준비 중'을 보여 준다.
// 사용: node scripts/bundle-sample.mjs   (배포 전 npm run deploy 가 먼저 실행한다)
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "samples", "ydp-2027");
const out = join(root, "src", "sample-data.js");
const MD_MAX = 1024 * 1024, DOCX_MAX = 1024 * 1024;

let sample = null;
const md = join(dir, "proposal.md"), docx = join(dir, "proposal.docx");
if (existsSync(md) && statSync(md).size <= MD_MAX) {
  const docxOk = existsSync(docx) && statSync(docx).size <= DOCX_MAX;
  sample = {
    md: readFileSync(md, "utf8"),
    docx_b64: docxOk ? readFileSync(docx).toString("base64") : "",
    built_at: new Date().toISOString(),
  };
}
const head = "// 자동 생성 파일 (scripts/bundle-sample.mjs). 직접 고치지 마세요.\n";
writeFileSync(out, `${head}export const SAMPLE = ${JSON.stringify(sample)};\n`);
console.log(sample ? `sample bundled: md ${sample.md.length} chars, docx ${sample.docx_b64 ? "yes" : "no"}` : "sample not found: SAMPLE = null");
