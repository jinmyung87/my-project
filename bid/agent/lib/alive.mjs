// 에이전트가 살아서 일하는지 알리는 파일 (data\alive). 1분마다 지금 시각을 쓴다.
// scripts/watch.mjs 가 5분마다 이 파일을 보고, 프로세스는 있는데 오래 멈춰 있으면 끝낸다 (run.cmd 가 다시 켠다).
import { writeFileSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const ALIVE_EVERY_MS = 60_000;
export const STALE_MS = 30 * 60_000;   // 동기 계산이 길어도 30분은 넘지 않는다

export function alivePath(dataDir) { return join(dataDir, "alive"); }

/** 시작할 때 한 번, 그 뒤 1분마다 쓴다. → stop() */
export function startAlive(dataDir, now = () => Date.now()) {
  const path = alivePath(dataDir);
  const beat = () => { try { writeFileSync(path, String(now())); } catch {} };
  beat();
  const t = setInterval(beat, ALIVE_EVERY_MS);
  t.unref();
  return { stop() { clearInterval(t); } };
}

/** 마지막으로 살아 있던 시각(ms). 파일이 없거나 깨졌으면 null */
export function readAlive(dataDir) {
  const path = alivePath(dataDir);
  try {
    const v = Number(readFileSync(path, "utf8").trim());
    if (Number.isFinite(v) && v > 0) return v;
    return statSync(path).mtimeMs;
  } catch { return null; }
}

/**
 * 끝내야 하는지 판단한다.
 * lockPid: data\agent.lock 의 pid (없으면 NaN), lockMs: 잠금 파일을 만든 시각, aliveMs: readAlive 값
 * → { kill:boolean, why:string }
 */
export function judge({ now, lockPid, lockMs, aliveMs, pidAlive, staleMs = STALE_MS }) {
  if (!Number.isInteger(lockPid) || lockPid <= 0) return { kill: false, why: "돌고 있는 에이전트 없음" };
  if (!pidAlive(lockPid)) return { kill: false, why: "잠금의 pid 가 이미 끝남" };
  // alive 가 잠금보다 오래됐으면 이번 실행에서는 아직 한 번도 안 쓴 것: 잠금 시각부터 센다
  const since = Math.max(aliveMs || 0, lockMs || 0);
  if (!since) return { kill: false, why: "시각을 모름" };
  const age = now - since;
  if (age > staleMs) return { kill: true, why: `${Math.round(age / 60000)}분째 응답 없음` };
  return { kill: false, why: "정상" };
}
