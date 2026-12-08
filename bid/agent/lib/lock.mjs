// 한 PC 에서 에이전트는 하나만 돈다. agent.lock 에 pid 를 쓰고, 그 pid 가 죽었으면 넘겨받는다.
import { openSync, writeSync, closeSync, readFileSync, unlinkSync } from "node:fs";

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

/** → { ok:true, release() } | { ok:false, pid } */
export function acquireLock(path, pid = process.pid) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(path, "wx");
      writeSync(fd, String(pid));
      closeSync(fd);
      let released = false;
      return {
        ok: true,
        release() {
          if (released) return;
          released = true;
          try { if (readFileSync(path, "utf8").trim() === String(pid)) unlinkSync(path); } catch {}
        },
      };
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      let other = NaN;
      try { other = Number(readFileSync(path, "utf8").trim()); } catch {}
      if (pidAlive(other) && other !== pid) return { ok: false, pid: other };
      try { unlinkSync(path); } catch {}
    }
  }
  return { ok: false, pid: NaN };
}
