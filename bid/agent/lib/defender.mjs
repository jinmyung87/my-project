// Windows Defender 로 업로드 파일 검사 (명세 3.6 step 2).
//   MpCmdRun.exe -Scan -ScanType 3 -File <path> -DisableRemediation
//   종료 코드 0 = 깨끗함, 2 = 위협 발견, 그 밖 = 검사 실패.
// 일반 사용자(bidagent)가 돌릴 수 있는지는 PC 마다 확인해야 한다 [verify] → selftest 가 표시한다.
// 검사를 할 수 없으면 업로드는 읽지 않는다 (ok:false).
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { runProc } from "./proc.mjs";

/** MpCmdRun.exe 경로. 없으면 "" */
export function findDefender(override = "") {
  if (override && existsSync(override)) return override;
  if (process.platform !== "win32") return "";
  const pd = process.env.ProgramData || "C:\\ProgramData";
  const plat = join(pd, "Microsoft", "Windows Defender", "Platform");
  try {
    const vers = readdirSync(plat).filter((d) => /^\d+(\.\d+)+/.test(d)).sort((a, b) => cmpVer(b, a));
    for (const v of vers) { const p = join(plat, v, "MpCmdRun.exe"); if (existsSync(p)) return p; }
  } catch {}
  const pf = process.env.ProgramFiles || "C:\\Program Files";
  const old = join(pf, "Windows Defender", "MpCmdRun.exe");
  return existsSync(old) ? old : "";
}
function cmpVer(a, b) {
  const x = a.split(/[.-]/).map(Number), y = b.split(/[.-]/).map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
  return 0;
}

/** → { ok, available, detail } */
export async function defenderScan(file, { exe = findDefender(), timeoutMs = 5 * 60 * 1000, run = runProc } = {}) {
  if (!exe) return { ok: false, available: false, detail: "MpCmdRun.exe 를 찾지 못했습니다" };
  const r = await run({ cmd: exe, args: ["-Scan", "-ScanType", "3", "-File", file, "-DisableRemediation"], timeoutMs, rssLimitMb: 4096 });
  if (r.killedFor) return { ok: false, available: true, detail: `검사 중단: ${r.killedFor}` };
  if (r.code === 0) return { ok: true, available: true, detail: "깨끗함" };
  if (r.code === 2) return { ok: false, available: true, detail: "위협 발견" };
  return { ok: false, available: false, detail: `검사 실패 (종료 코드 ${r.code})` };
}
