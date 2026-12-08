// `node --test agent/test` 진입점. Node 22+ 는 폴더 인자를 모듈로 풀어 이 파일을 실행한다.
// 이 폴더의 *.test.mjs 를 모두 불러온다 (시험은 node:test 에 등록된다).
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
for (const f of readdirSync(here).filter((x) => x.endsWith(".test.mjs")).sort()) {
  await import(pathToFileURL(join(here, f)).href);
}
