// 자식 프로세스 실행: shell:false 만 쓴다. 시간 초과·취소·메모리 초과 때 프로세스 트리 전체를 끝낸다.
import { spawn, execFile } from "node:child_process";
import { readFileSync } from "node:fs";

const IS_WIN = process.platform === "win32";

/** spawn 옵션. 항상 shell:false, windowsHide. 테스트가 이 함수를 직접 검사한다. */
export function spawnOptions({ cwd, env } = {}) {
  return Object.freeze({ cwd, env, shell: false, windowsHide: true, detached: !IS_WIN, stdio: ["pipe", "pipe", "pipe"] });
}

/** 프로세스 트리 강제 종료 */
export function killTree(pid) {
  if (!pid) return Promise.resolve();
  return new Promise((resolve) => {
    if (IS_WIN) {
      execFile("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, shell: false }, () => resolve());
    } else {
      try { process.kill(-pid, "SIGKILL"); } catch { try { process.kill(pid, "SIGKILL"); } catch {} }
      resolve();
    }
  });
}

/** 프로세스 메모리(RSS, MB). 모르면 0 */
export function rssMb(pid) {
  return new Promise((resolve) => {
    if (IS_WIN) {
      execFile("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { windowsHide: true, shell: false }, (err, out) => {
        if (err) return resolve(0);
        const m = String(out).match(/"([\d.,\s]+)\s*K"/i);
        resolve(m ? Number(m[1].replace(/[^\d]/g, "")) / 1024 : 0);
      });
    } else {
      try {
        const m = readFileSync(`/proc/${pid}/status`, "utf8").match(/VmRSS:\s+(\d+)\s+kB/);
        resolve(m ? Number(m[1]) / 1024 : 0);
      } catch { resolve(0); }
    }
  });
}

/**
 * 실행하고 끝날 때까지 기다린다.
 * → { code, stdout(Buffer), stderr(string), timedOut, killedFor: ""|"timeout"|"rss"|"abort"|"output" }
 */
export function runProc({ cmd, args = [], cwd, env, input, timeoutMs = 120000, rssLimitMb = 1536, signal, maxOutput = 64 * 1024 * 1024, onSpawn } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(cmd, args, spawnOptions({ cwd, env })); } catch (e) { return reject(e); }
    onSpawn?.(child);
    const out = [];
    let outLen = 0, err = "", killedFor = "", settled = false;
    const kill = (why) => { if (!killedFor) { killedFor = why; killTree(child.pid); } };
    const timer = setTimeout(() => kill("timeout"), timeoutMs);
    const watch = rssLimitMb > 0 ? setInterval(async () => {
      const mb = await rssMb(child.pid);
      if (mb > rssLimitMb) kill("rss");
    }, 2000) : null;
    const onAbort = () => kill("abort");
    if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener("abort", onAbort, { once: true }); }
    child.stdout.on("data", (d) => { outLen += d.length; if (outLen > maxOutput) kill("output"); else out.push(d); });
    child.stderr.on("data", (d) => { if (err.length < 200000) err += d.toString("utf8"); });
    child.on("error", (e) => { if (settled) return; settled = true; cleanup(); reject(e); });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ code, stdout: Buffer.concat(out), stderr: err, timedOut: killedFor === "timeout", killedFor });
    });
    function cleanup() { clearTimeout(timer); if (watch) clearInterval(watch); signal?.removeEventListener?.("abort", onAbort); }
    child.stdin.on("error", () => {});
    if (input != null) child.stdin.end(input); else child.stdin.end();
  });
}
