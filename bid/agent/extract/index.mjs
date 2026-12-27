// 추출 진입점: 매직 바이트 확인 → (ZIP 이면 안전하게 풀기, 1단계까지) → 형식별 자식 프로세스 추출 → 품질 검사.
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runProc } from "../lib/proc.mjs";
import { readZip, ZipError, safeEntryName, ZIP_LIMITS } from "../lib/zip.mjs";
import { checkMagic, detectType, extOf } from "../lib/magic.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CHILD = join(HERE, "child.mjs");
const PY = join(HERE, "py", "extract.py");

/** 글 품질: 한글 비율, 깨진 글자 비율 (공백 제외 글자 기준) */
export function quality(text) {
  const t = String(text || "").replace(/\[p\.\d+\]/g, "").replace(/\s+/g, "");
  if (!t.length) return { chars: 0, hangul: 0, bad: 0, ok: false };
  let h = 0, bad = 0;
  for (const ch of t) {
    const c = ch.codePointAt(0);
    if ((c >= 0xac00 && c <= 0xd7a3) || (c >= 0x3131 && c <= 0x318e)) h++;
    else if (c === 0xfffd || (c >= 0xe000 && c <= 0xf8ff) || c < 32) bad++;
  }
  const hangul = h / t.length, badr = bad / t.length;
  return { chars: t.length, hangul, bad: badr, ok: hangul >= 0.2 && badr <= 0.05 };
}

/** 이름으로 우선순위 (작을수록 먼저) */
export function priority(name) {
  const n = String(name || "");
  const ext = extOf(n);
  if (/제안\s*요청서|RFP/i.test(n)) return 0;
  if (/과업\s*(지시|내용)서|과업지시/.test(n)) return 1;
  if (/공고(문|서)?/.test(n)) return 2;
  if (ext === "hwp" || ext === "hwpx" || ext === "docx") return 3;
  if (ext === "pdf") return 4;
  if (ext === "xlsx") return 5;
  return 6;
}

async function runChild(type, file, opts) {
  const r = await runProc({ cmd: process.execPath, args: [CHILD, type, file], timeoutMs: opts.timeoutMs ?? 120000, rssLimitMb: opts.rssLimitMb ?? 1536, signal: opts.signal });
  if (r.killedFor) return { ok: false, status: "failed", error: r.killedFor === "rss" ? "메모리 한도 초과" : r.killedFor === "timeout" ? "추출 시간 초과" : `중단: ${r.killedFor}` };
  try { return JSON.parse(r.stdout.toString("utf8")); } catch { return { ok: false, status: "failed", error: `추출기 출력 오류 (code ${r.code})` }; }
}

async function runPython(type, file, opts) {
  if (!opts.python) return { ok: false, status: "unavailable" };
  const r = await runProc({ cmd: opts.python, args: ["-I", PY, type, file], timeoutMs: opts.timeoutMs ?? 120000, rssLimitMb: opts.rssLimitMb ?? 1536, signal: opts.signal });
  if (r.killedFor) return { ok: false, status: "failed", error: `python 중단: ${r.killedFor}` };
  try { return JSON.parse(r.stdout.toString("utf8")); } catch { return { ok: false, status: "failed", error: "python 출력 오류" }; }
}

/**
 * 파일 하나 추출 (ZIP 은 받지 않는다).
 * → { status: "extracted"|"ocr_needed"|"encrypted"|"failed", text, chars, error, engine }
 */
export async function extractFile(file, type, opts = {}) {
  let r = await runChild(type, file, opts);
  let engine = "node";
  const needsPdfCheck = type === "pdf";
  if (opts.python && (type === "pdf" || type === "hwp") && (!r.ok || (needsPdfCheck && !quality(r.text).ok))) {
    const p = await runPython(type, file, opts);
    if (p.ok && (!r.ok || quality(p.text).hangul > quality(r.text).hangul)) { r = p; engine = "python"; }
    else if (!r.ok && p.status === "encrypted") r = p;
  }
  if (!r.ok) return { status: r.status === "encrypted" ? "encrypted" : "failed", text: "", chars: 0, error: r.error || "추출 실패", engine };
  const q = quality(r.text);
  if (type === "pdf" && !q.ok) return { status: "ocr_needed", text: "", chars: 0, error: "글자를 읽을 수 없는 PDF (스캔본으로 보입니다)", engine };
  if (!q.chars) return { status: "failed", text: "", chars: 0, error: "글자가 없습니다", engine };
  return { status: "extracted", text: r.text, chars: q.chars, error: null, engine };
}

/**
 * 내려받은 첨부(버퍼) 하나를 처리한다. ZIP 이면 1단계까지 푼다.
 * name: 표시용 원래 이름. 로컬 파일 이름은 항상 <sno>.<ext> (또는 <sno>-<k>.<ext>).
 * → { status, error, parts: [{ name, status, text, chars, error }] }
 */
export async function extractAttachment(buf, { name, ext, sno, dir, ...opts }) {
  mkdirSync(dir, { recursive: true });
  const e = (ext || extOf(name) || detectType(buf)).toLowerCase();
  const mg = checkMagic(buf, e);
  if (!mg.ok) return { status: mg.error === "not a file" ? "failed" : "blocked", error: mg.error === "not a file" ? "failed: not a file" : mg.error, parts: [] };
  if (mg.type === "zip") return extractZip(buf, { name, sno, dir, depth: 0, ...opts });
  const local = join(dir, `${sno}.${mg.type}`);
  writeFileSync(local, buf);
  const r = await extractFile(local, mg.type, opts);
  return { status: r.status, error: r.error, parts: [{ name, ...r }] };
}

/** 첨부 하나(바깥 ZIP + 안쪽 ZIP 전부)가 함께 쓰는 한도. 안쪽 ZIP 마다 새 300MB 를 주지 않는다 */
export const newZipBudget = (limits = ZIP_LIMITS) => ({ bytesLeft: limits.maxTotal, entriesLeft: limits.maxEntries });

async function extractZip(buf, { name, sno, dir, depth, zipBudget, ...opts }) {
  const budget = zipBudget || newZipBudget();
  let z;
  try { z = readZip(buf); }
  catch (err) { return { status: err instanceof ZipError && err.code === "encrypted" ? "encrypted" : "failed", error: err instanceof ZipError ? `failed: ${err.code}` : String(err.message), parts: [] }; }
  const parts = [];
  let k = 0, odd = 0;
  const files = z.entries.filter((x) => !x.isDir).sort((a, b) => priority(a.name) - priority(b.name));
  for (const ent of files) {
    k++;
    if (safeEntryName(ent.name) == null) { parts.push({ name: `${name} › (위험한 경로)`, status: "blocked", text: "", chars: 0, error: "zip slip: 압축 밖을 가리키는 경로" }); continue; }
    const inner = ent.name.split(/[\\/]/).pop();
    const iext = extOf(inner);
    // 읽을 줄 모르는 형식도 남긴다 (요약 화면의 '읽지 못한 파일'에 나온다). 사진·도면이 수백 장일 수 있어 묶음마다 20개까지만
    if (!["hwp", "hwpx", "pdf", "docx", "xlsx", "zip", "txt"].includes(iext)) { if (++odd <= 20) parts.push({ name: `${name} › ${inner}`, status: "format", text: "", chars: 0, error: "읽을 수 없는 파일 형식" }); continue; }
    // 전체 한도: 이 항목의 풀린 크기를 먼저 빼 보고, 넘으면 더 풀지 않는다 (ZipError 'total')
    if (budget.entriesLeft <= 0 || !(Number(ent.usize) <= budget.bytesLeft)) {
      const err = new ZipError("total", "첨부 전체를 풀었을 때 크기·항목 수 한도를 넘어 나머지는 풀지 않았습니다");
      parts.push({ name: `${name} › ${inner}`, status: "failed", text: "", chars: 0, error: `failed: ${err.code} · ${err.message}` });
      budget.entriesLeft = 0;
      break;
    }
    budget.bytesLeft -= Number(ent.usize) || 0;
    budget.entriesLeft -= 1;
    let data;
    try { data = z.read(ent); } catch (err) { parts.push({ name: `${name} › ${inner}`, status: err.code === "encrypted" ? "encrypted" : "failed", text: "", chars: 0, error: String(err.message) }); continue; }
    const mg = checkMagic(data, iext);
    if (!mg.ok) { parts.push({ name: `${name} › ${inner}`, status: "blocked", text: "", chars: 0, error: mg.error }); continue; }
    if (mg.type === "zip") {
      if (depth >= 1) { parts.push({ name: `${name} › ${inner}`, status: "failed", text: "", chars: 0, error: "ZIP 안의 ZIP 은 한 번까지만 풉니다" }); continue; }
      const sub = await extractZip(data, { name: `${name} › ${inner}`, sno: `${sno}-${k}`, dir, depth: depth + 1, zipBudget: budget, ...opts });
      parts.push(...(sub.parts.length ? sub.parts : [{ name: `${name} › ${inner}`, status: sub.status, text: "", chars: 0, error: sub.error }]));
      continue;
    }
    const local = join(dir, `${sno}-${k}.${mg.type}`);
    writeFileSync(local, data);
    const r = await extractFile(local, mg.type, opts);
    parts.push({ name: `${name} › ${inner}`, ...r });
  }
  const good = parts.filter((p) => p.status === "extracted");
  return { status: good.length ? "extracted" : parts.some((p) => p.status === "ocr_needed") ? "ocr_needed" : parts.some((p) => p.status === "encrypted") ? "encrypted" : "failed", error: good.length ? null : "ZIP 안에서 읽을 수 있는 문서를 찾지 못했습니다", parts };
}

/** 추출된 조각들 → rfp.md (우선순위 순, 문서마다 # 이름 머리) */
export function buildRfpMd(parts, { maxChars = 400000 } = {}) {
  const good = parts.filter((p) => p.status === "extracted" && p.text).sort((a, b) => priority(a.name) - priority(b.name));
  let md = good.map((p) => `# ${String(p.name).replace(/[\r\n#]/g, " ").slice(0, 200)}\n\n${p.text}`).join("\n\n");
  let truncated = false;
  if (md.length > maxChars) { md = md.slice(0, maxChars) + "\n\n[알림: 입력 한도를 넘어 뒷부분을 잘랐습니다]"; truncated = true; }
  return { md, truncated, docs: good.length };
}
