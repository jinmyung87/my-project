#!/usr/bin/env node
// 실제 응답 표본 저장 (명세 WS3): 진짜 조달청 키로 오퍼레이션마다 응답 하나(3건)를 받아
// 개인정보를 지운 뒤 data/fixtures/g2b/<서비스>.<오퍼레이션>.json 에 둔다. 사장님이 bid/test/fixtures/ 로 복사한다.
//   node scripts/capture-fixtures.mjs [--day 2026-12-01]
// 지우는 것: 대표자·담당자 이름, 전화, 이메일 (normalize.stripPersonal + redact). 키는 저장하지 않는다.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../lib/config.mjs";
import { loadShared } from "../lib/shared.mjs";
import { redactDeep } from "../lib/redact.mjs";

const cfg = loadConfig();
const sh = await loadShared();
if (!sh) { console.error("공용 코드가 없습니다"); process.exit(1); }
const key = cfg.G2B_SERVICE_KEY;
if (!key) { console.error(".env 에 G2B_SERVICE_KEY 를 넣고 다시 실행해 주세요 (표본 받기용, 끝나면 지워도 됩니다)"); process.exit(1); }
const di = process.argv.indexOf("--day");
const day = di > 0 ? process.argv[di + 1] : new Date(Date.now() - 2 * 864e5 + 9 * 3600e3).toISOString().slice(0, 10);
const from = new Date(`${day}T00:00:00+09:00`), to = new Date(`${day}T23:59:00+09:00`);
const outDir = join(cfg.DATA_DIR, "fixtures", "g2b");
mkdirSync(outDir, { recursive: true });

const plan = [];
for (const [service, fams] of Object.entries(sh.specs.BACKFILL)) for (const f of fams) plan.push({ service, family: f.family, kind: "servc" });
plan.push({ service: "scsbid", family: "openg", kind: "servc" });
for (const p of plan) {
  const op = sh.specs.opName(p.service, p.family, p.kind);
  try {
    const r = await sh.client.callPage({ service: p.service, op, key, rows: 3, page: 1, params: sh.specs.windowParams(p.service, p.family, from, to) });
    const items = r.items.slice(0, 3).map((it) => redactDeep(sh.normalize.stripPersonal ? sh.normalize.stripPersonal(it) : it).value);
    writeFileSync(join(outDir, `${p.service}.${op}.json`), JSON.stringify({ op, day, total: r.total, items }, null, 1));
    console.log(`저장 ${p.service}.${op} (${items.length}건)`);
  } catch (e) {
    console.log(`실패 ${p.service}.${op}: ${e.name} ${String(e.message).slice(0, 100)}`);
  }
}
console.log(`\n폴더: ${outDir}\n내용을 한 번 열어 개인정보가 없는지 확인한 뒤 bid/test/fixtures/g2b/ 로 복사해 주세요.`);
