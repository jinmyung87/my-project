// 공용 코드(shared/) 찾기·읽기·해시.
// - 설치본: C:\bidagent\shared\*.js (install.ps1 / update.ps1 이 bid/src/collect/*.js 를 복사)
// - 저장소에서 바로 돌릴 때: agent/../src/collect
// 코드 해시(hello 의 code_hash): 파일 이름순으로 "이름\n<내용 sha256>\n" 을 이어 붙인 글의 sha256.
//   내용의 줄바꿈은 \n 으로 맞춘 뒤 해시한다 (Windows 복사본과 저장소 파일이 같은 값이 되게).
//   관리자는 selftest 또는 scripts/code-hash.mjs 가 보여 주는 값을 /admin/settings 의 "공용 코드 해시" 칸에 넣는다.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { AGENT_DIR } from "./config.mjs";

const NEED = ["g2b-client.js", "specs.js", "normalize.js"];

/** 공용 코드 폴더. 없으면 "" */
export function sharedDir(agentDir = AGENT_DIR) {
  for (const d of [join(agentDir, "shared"), resolve(agentDir, "..", "src", "collect")]) {
    if (NEED.every((f) => existsSync(join(d, f)))) return d;
  }
  return "";
}

const sha = (s) => createHash("sha256").update(s).digest("hex");

/** 폴더의 *.js 해시. 폴더가 없으면 "" */
export function codeHash(dir = sharedDir()) {
  if (!dir) return "";
  const files = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
  return sha(files.map((f) => `${f}\n${sha(readFileSync(join(dir, f), "utf8").replace(/\r\n?/g, "\n"))}\n`).join(""));
}

let cache = null;
/** → { dir, specs, client, normalize, agency, urls, concentration, orgprofile } | null (공용 코드가 없거나 읽기 실패) */
export async function loadShared(dir = sharedDir()) {
  if (cache && cache.dir === dir) return cache;
  if (!dir) return null;
  const imp = async (f) => { try { return await import(pathToFileURL(join(dir, f)).href); } catch { return null; } };
  const [specs, client, normalize, agency, urls, concentration, orgprofile] = await Promise.all(["specs.js", "g2b-client.js", "normalize.js", "agency.js", "urls.js", "concentration.js", "orgprofile.js"].map(imp));
  if (!specs || !client || !normalize) return null;
  cache = { dir, specs, client, normalize, agency, urls, concentration, orgprofile };
  return cache;
}
