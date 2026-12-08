// 로그: 콘솔 + logs/agent-YYYY-MM-DD.log. 비밀값(토큰·키)은 지워서 쓴다. 응답 본문은 남기지 않는다.
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const SECRET_PATTERNS = [
  /sk-ant-[A-Za-z0-9_-]{10,}/g,
  /(serviceKey=)[^&\s"]+/gi,
  /(authorization:\s*bearer\s+)\S+/gi,
  /(x-api-key["':\s]+)[^\s"',}]+/gi,
];
const secretValues = new Set();

/** 로그에서 가릴 값을 등록한다 (토큰, 키 원문) */
export function addSecret(v) { if (v && String(v).length >= 8) secretValues.add(String(v)); }

export function scrub(s) {
  let t = String(s);
  for (const v of secretValues) t = t.split(v).join("***");
  for (const re of SECRET_PATTERNS) t = t.replace(re, (m, p1) => (typeof p1 === "string" && p1 && m.startsWith(p1) ? p1 + "***" : "***"));
  return t;
}

let dir = null;
let quiet = false;
export function initLog(logDir, { silent = false } = {}) {
  quiet = silent;
  try { mkdirSync(logDir, { recursive: true }); dir = logDir; } catch { dir = null; }
}

function write(level, area, msg, extra) {
  const ts = new Date().toISOString();
  let line = `${ts} ${level.toUpperCase()} [${area}] ${msg}`;
  if (extra !== undefined) {
    try { line += " " + (typeof extra === "string" ? extra : JSON.stringify(extra)); } catch {}
  }
  line = scrub(line).slice(0, 4000);
  if (!quiet) (level === "error" ? console.error : console.log)(line);
  if (dir) { try { appendFileSync(join(dir, `agent-${ts.slice(0, 10)}.log`), line + "\n"); } catch {} }
}

export const log = {
  info: (area, msg, extra) => write("info", area, msg, extra),
  warn: (area, msg, extra) => write("warn", area, msg, extra),
  error: (area, msg, extra) => write("error", area, msg, extra),
};
