#!/usr/bin/env node
// 0단계 시험 (명세 3.6 Step 0): 실제 첨부 주소 20개를 이 PC 에서 내려받아 보고 결과를 기록한다.
//   node scripts/spike-attach.mjs urls.txt [--hosts a.go.kr,b.or.kr]
//   urls.txt: 한 줄에 주소 하나 (조달청 공고 상세의 첨부 주소를 복사해 넣는다)
// 파일은 저장하지 않는다 (메모리에서 형식만 보고 버린다). 결과: 화면 표 + data/spike-attach-<시각>.json
// 18/20 이상 성공하면 /proposal/new 의 자동 첨부 받기를 기본으로 바꿔도 된다. 보인 호스트는 /admin/settings 의 attach_hosts_extra 에 넣는다.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fetchGuarded, BASE_ALLOW } from "../lib/netguard.mjs";
import { detectType } from "../lib/magic.mjs";
import { loadConfig } from "../lib/config.mjs";

const file = process.argv[2];
if (!file) { console.error("사용법: node scripts/spike-attach.mjs urls.txt [--hosts a,b]"); process.exit(2); }
const hi = process.argv.indexOf("--hosts");
const extra = hi > 0 ? String(process.argv[hi + 1] || "").split(",").map((s) => s.trim()).filter(Boolean) : [];
const urls = readFileSync(file, "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#")).slice(0, 50);
const cfg = loadConfig();
const out = [];
for (const u of urls) {
  const t0 = Date.now();
  const row = { url: u.replace(/([?&](?:serviceKey|key|token)=)[^&]+/gi, "$1***"), ok: false };
  try {
    const r = await fetchGuarded(u, { allowHosts: [...BASE_ALLOW, ...extra], maxBytes: 100 * 1024 * 1024 });
    const magic = detectType(r.buf);
    Object.assign(row, { ok: !["html", "unknown"].includes(magic), status: r.status, content_type: r.contentType.slice(0, 80), magic, size: r.buf.length, final_host: new URL(r.finalUrl).hostname, hops: r.hops.length - 1 });
  } catch (e) {
    Object.assign(row, { error: `${e.code || "error"}: ${String(e.message).slice(0, 120)}` });
  }
  row.ms = Date.now() - t0;
  out.push(row);
  console.log(`${row.ok ? "성공" : "실패"}  ${row.magic || "-"}  ${row.final_host || "-"}  ${row.size ?? "-"}B  ${row.error || ""}`);
}
const okN = out.filter((r) => r.ok).length;
console.log(`\n성공 ${okN}/${out.length}. 보인 호스트: ${[...new Set(out.map((r) => r.final_host).filter(Boolean))].join(", ") || "-"}`);
mkdirSync(cfg.DATA_DIR, { recursive: true });
const f = join(cfg.DATA_DIR, `spike-attach-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(f, JSON.stringify({ at: new Date().toISOString(), ok: okN, total: out.length, rows: out }, null, 1));
console.log(`기록: ${f}`);
