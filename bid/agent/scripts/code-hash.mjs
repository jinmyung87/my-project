#!/usr/bin/env node
// 공용 코드 해시 출력. /admin/settings 의 "PC 에이전트 공용 코드 해시" 칸(또는 Worker 비밀값 AGENT_CODE_HASH)에 넣는 값.
//   node scripts/code-hash.mjs              → 에이전트가 쓰는 폴더 (C:\bidagent\shared 또는 ../src/collect)
//   node scripts/code-hash.mjs <폴더>        → 그 폴더의 *.js
// 알고리즘: 파일 이름순으로 "이름\n<내용(줄바꿈 LF 로 맞춤)의 sha256>\n" 을 이어 붙인 글의 sha256.
import { resolve } from "node:path";
import { codeHash, sharedDir } from "../lib/shared.mjs";

const dir = process.argv[2] ? resolve(process.argv[2]) : sharedDir();
if (!dir) { console.error("공용 코드 폴더를 찾지 못했습니다."); process.exit(1); }
console.log(codeHash(dir));
console.error(`(폴더: ${dir})`);
