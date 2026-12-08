// [WS0] `node --test test/unit` 진입점: Node 24 는 폴더를 그대로 넘기면 이 폴더의 package.json "main"(이 파일)을 실행한다.
// 이 폴더의 *.test.mjs 를 모두 불러 한 번에 돌린다. 새 테스트는 파일 이름만 *.test.mjs 로 지으면 된다.
import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = fileURLToPath(new URL(".", import.meta.url));
for (const f of readdirSync(dir).filter((x) => x.endsWith(".test.mjs")).sort()) await import(pathToFileURL(dir + f).href);
