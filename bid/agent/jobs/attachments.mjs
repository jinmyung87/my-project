// fetch_attachments {bid_id, proposal_id?} : 첨부를 안전하게 내려받아 R2 att/<bid>/<sno>.<ext> 와 로컬 보관소에 둔다.
// extract_text {bid_id, proposal_id?}      : 첨부·사용자 업로드에서 글을 뽑아 rfp.md 를 만들고 R2 txt/<bid>/rfp.md 에 둔다.
// 둘 다 payload 에 summary:true 가 와도 된다 (AI 공고 요약용 묶음이라는 표시). extract_text 는 이때 받지 못한 첨부를 한 번 더 받아 보고, 그래도 읽을 글이 없으면
// '글자를 읽지 못함'이 아니라 '내려받지 못한 첨부가 있습니다'로 알린다 (Worker 는 앞의 것만 끝난 답으로 본다. src/summaries.js 의 failSummary).
// 첨부 목록: Worker 의 공고 정보(GET /api/agent/bids/:id, 아직 없으면 null) → 로컬 목록 → 조달청 첨부 API.
// R2 가 없거나(503) 쓰기가 거절되면 로컬 보관소만으로 이어 간다 (Free 요금제에서 R2 미설정 허용).
import { createHash } from "node:crypto";
import { writeFileSync, readFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { fetchGuarded, GuardError, BASE_ALLOW } from "../lib/netguard.mjs";
import { checkMagic, extOf, detectType, ALLOWED_EXT } from "../lib/magic.mjs";
import { extractAttachment, buildRfpMd, priority } from "../extract/index.mjs";
import { JobError, g2bKey, makeMeter, isNotEnabled, isQuota, readJson, writeJson, store } from "./common.mjs";

export const MAX_FILES = 30;
export const MAX_BYTES = 95 * 1024 * 1024; // R2 PUT 한도와 같다
const NEED_UPLOAD = "제안요청서를 직접 올려 주세요";

const sha256 = (b) => createHash("sha256").update(b).digest("hex");

export function attachHosts(ctx) {
  const s = ctx.settings || {};
  const sh = ctx.shared;
  if (sh?.urls?.allowedHosts) return sh.urls.allowedHosts(s.agency_sources || [], (s.attach_hosts_extra || []).join(","));
  return [...new Set([...BASE_ALLOW, ...(s.attach_hosts_extra || [])])];
}

/** 응답 item 에서 [{n,u}] 를 고른다 (필드 이름이 서비스마다 달라 후보를 본다) [verify] */
export function pickAttachItems(items) {
  const out = [];
  for (const it of items || []) {
    const u = it.atchFileUrl || it.fileUrl || it.eorderAtchFileUrl || it.ppsFnlRfpIssAtchFileUrl || it.atchFileDwnldUrl || Object.entries(it).find(([k, v]) => /url$/i.test(k) && /^https:/i.test(String(v)))?.[1];
    const n = it.atchFileNm || it.fileNm || it.eorderAtchFileNm || it.ppsFnlRfpIssAtchFileNm || Object.entries(it).find(([k]) => /(file)?nm$/i.test(k))?.[1];
    if (u) out.push({ n: String(n || "첨부"), u: String(u) });
  }
  return out;
}

/** 첨부 목록 [{n,u}] */
export async function attachList(ctx, bidId) {
  const { api, job, log } = ctx;
  const st = store(ctx.dataDir);
  let bid = null, lost = null; // lost: 잠깐의 오류로 공고 정보를 읽지 못함 (공고가 없으면 bidGet 이 null 을 준다)
  try { bid = await api.bidGet(bidId, job.id); } catch (e) { lost = e; log.warn("attach", `공고 정보 읽기 실패: ${e.message}`); }
  // 다른 길로도 목록을 얻지 못했는데 '첨부 없음'으로 끝내면 되돌릴 수 없다 → 나중에 다시 한다
  const none = (from) => { if (lost) throw new JobError(`공고 정보를 받지 못했습니다: ${lost.message}`, { retryable: true }); return { list: [], from }; };
  try {
    if (bid?.attach) { const l = typeof bid.attach === "string" ? JSON.parse(bid.attach) : bid.attach; if (Array.isArray(l) && l.length) return { list: l, from: "worker" }; }
  } catch (e) { log.warn("attach", `공고 정보의 첨부 목록이 깨졌습니다: ${e.message}`); }
  const man = readJson(st.manifest(bidId));
  if (man?.list?.length) return { list: man.list.map((x) => ({ n: x.name, u: x.url })), from: "local" };
  // 조달청 첨부 API (공고번호로 조회, inqryDiv=2) [verify 오퍼레이션 이름·필드]
  const sh = ctx.shared;
  const key = g2bKey(ctx);
  if (!sh || !key || bidId.includes(":")) return none("none");
  const [no, ord = "000"] = bidId.split("-");
  const base = sh.client.baseOf("bid");
  const ops = [sh.specs.opName("bid", "attach"), "getBidPblancListInfoEorderAtchFileInfo02", "getBidPblancListPPIFnlRfpIssAtchFileInfo02"].filter(Boolean);
  const meter = makeMeter(api);
  const list = [];
  for (const op of [...new Set(ops)]) {
    try {
      const r = await sh.client.callPaged({ service: "bid", op, base, key, fetchImpl: ctx.fetchImpl, meter, maxPages: 2, params: { inqryDiv: "2", bidNtceNo: no, bidNtceOrd: ord } });
      list.push(...pickAttachItems(r.items));
    } catch (e) {
      if (isQuota(e)) throw new JobError("오늘 조달청 호출 한도에 닿았습니다", { retryable: true });
      if (!isNotEnabled(e)) log.warn("attach", `${op}: ${String(e.message).slice(0, 120)}`);
    }
  }
  const seen = new Set();
  return list.length ? { list: list.filter((x) => !seen.has(x.u) && seen.add(x.u)), from: "g2b" } : none("g2b");
}

/** 파일 이름 → 확장자 (없으면 Content-Disposition, 그래도 없으면 내용으로) */
function extFor(name, cd, buf) {
  let e = extOf(name);
  if (!ALLOWED_EXT.includes(e)) {
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(cd || "");
    if (m) { try { e = extOf(decodeURIComponent(m[1])); } catch { e = extOf(m[1]); } }
  }
  if (!ALLOWED_EXT.includes(e)) e = detectType(buf) || e;
  return ALLOWED_EXT.includes(e) ? e : "";
}

/** R2 에 올리기. 실패해도 작업은 이어 간다 → key | null */
export async function tryPut(ctx, key, buf) {
  try { await ctx.api.putFile(key, buf, ctx.job.id); return key; }
  catch (e) { ctx.warnOnce(`r2:${e.status || 0}`, `파일 저장소(R2)에 올리지 못했습니다 (${e.status || e.message}). 로컬 보관소만 씁니다.`); return null; }
}

/** keepGood: 앞서 제대로 받아 둔 파일은 다시 받지 않는다 (못 받은 것만 다시 받아 볼 때) */
export async function fetchAttachments(ctx, { keepGood = false } = {}) {
  const { job, api, log } = ctx;
  const bidId = String(job.payload?.bid_id || "");
  if (!/^[A-Za-z0-9:_-]{1,64}$/.test(bidId)) throw new JobError("잘못된 공고 id");
  const st = store(ctx.dataDir);
  const dir = st.attDir(bidId);
  mkdirSync(dir, { recursive: true });
  const { list, from } = await attachList(ctx, bidId);
  const hosts = attachHosts(ctx);
  // 앞서 받아 둔 같은 주소의 파일 (내용이 그때 그대로일 때만)
  const old = new Map((readJson(st.manifest(bidId))?.list || []).filter((x) => x?.url && x.file && x.sha256).map((x) => [x.url, x]));
  const earlier = (u) => { const x = old.get(u); try { const buf = x && existsSync(x.file) ? readFileSync(x.file) : null; return buf && sha256(buf) === x.sha256 ? { buf, type: x.ext } : null; } catch { return null; } };
  const items = [];
  const rows = [];
  let k = 0;
  for (const a of list.slice(0, MAX_FILES)) {
    k++;
    if (ctx.signal?.aborted) throw new JobError("취소됨");
    const it = { sno: k, name: String(a.n || `첨부 ${k}`).slice(0, 200), url: String(a.u || ""), ext: "", status: "new", error: null, size: null, sha256: null, file: null, file_key: null };
    const keep = async ({ buf, type }) => {
      it.ext = type; it.size = buf.length; it.sha256 = sha256(buf); it.status = "fetched"; it.error = null;
      it.file = join(dir, `${k}.${type}`);
      writeFileSync(it.file, buf);
      it.file_key = await tryPut(ctx, `att/${bidId}/${k}.${type}`, buf);
    };
    const had = keepGood && earlier(it.url);
    if (had) await keep(had);
    else try {
      ctx.progress(`첨부 ${k}/${Math.min(list.length, MAX_FILES)} 내려받는 중`);
      const r = await fetchGuarded(it.url, { allowHosts: hosts, maxBytes: MAX_BYTES, ...(ctx.netOpts || {}) });
      const ext = extFor(it.name, r.contentDisposition, r.buf);
      const mg = checkMagic(r.buf, ext || "bin");
      if (!ext || !mg.ok) { it.status = mg.error === "not a file" ? "failed" : "blocked"; it.error = mg.error === "not a file" ? "failed: not a file" : mg.error || "허용되지 않은 파일 형식"; }
      else await keep({ buf: r.buf, type: mg.type });
    } catch (e) {
      it.status = e instanceof GuardError && ["host", "scheme", "private", "url", "ip", "port", "cred"].includes(e.code) ? "blocked" : "failed";
      it.error = `${e.code || "error"}: ${String(e.message).slice(0, 200)}`;
    }
    // 이번에 받지 못했어도 앞서 받아 둔 같은 파일이 있으면 그것을 쓴다
    const again = it.status === "failed" ? earlier(it.url) : null;
    if (again) { log.warn("attach", `${it.name}: 다시 받지 못해(${it.error}) 앞서 받은 파일을 씁니다`); await keep(again); }
    items.push(it);
    rows.push({ bid_id: bidId, sno: k, name: it.name, url: it.status === "blocked" ? "" : it.url, ext: it.ext, size: it.size, sha256: it.sha256, file_key: it.file_key, status: it.status, error: it.error });
  }
  writeJson(st.manifest(bidId), { bid_id: bidId, at: new Date().toISOString(), from, list: items.map(({ file, ...x }) => ({ ...x, file })) });
  if (rows.length) { try { await api.rows(job.id, "attachments", rows); } catch (e) { log.warn("attach", `attachments 행 쓰기 실패: ${e.message}`); } }
  const fetched = items.filter((x) => x.status === "fetched").length;
  if (!list.length) log.warn("attach", `${bidId}: 첨부 목록이 없습니다 (${from})`);
  return { result: { bid_id: bidId, files: items.length, fetched, failed: items.length - fetched, from } };
}

// ------------------------------------------------------------------ 업로드 + Defender

/** 사용자 업로드 목록: Worker 의 제안서 정보 → 없으면 upl/<pid>/<n>.<ext> 를 차례로 시험 */
export async function uploadsOf(ctx, pid, info) {
  const ups = info?.proposal?.uploads;
  const list = typeof ups === "string" ? (() => { try { return JSON.parse(ups); } catch { return []; } })() : Array.isArray(ups) ? ups : null;
  if (list) return list.filter((u) => u && /^upl\/[a-f0-9]{32}\/\d{1,2}\.[a-z0-9]{1,5}$/.test(u.key || "")).map((u) => ({ key: u.key, name: u.name || u.key.split("/").pop(), ext: u.key.split(".").pop() }));
  const out = [];
  for (let n = 1; n <= 5; n++) {
    let found = false;
    for (const ext of ["hwp", "hwpx", "pdf", "docx"]) {
      const key = `upl/${pid}/${n}.${ext}`;
      try { const b = await ctx.api.getFile(key, ctx.job.id); if (b) { out.push({ key, name: `업로드 ${n}.${ext}`, ext, buf: b }); found = true; break; } } catch { /* 권한 없음·없음 */ }
    }
    if (!found && n > 1) break;
  }
  return out;
}

/**
 * 공고 첨부(사용자 업로드는 빼고)에서 글을 뽑는다. 우선순위 순.
 * → { parts, rows, lost } (rows 는 attachments 표에 쓸 행. 쓰는 것은 부르는 쪽이 한다. lost 는 받지 못해 읽어 보지도 못한 첨부의 이름)
 */
export async function extractBidParts(ctx, bidId, man, exDir) {
  mkdirSync(exDir, { recursive: true });
  const opts = { python: ctx.cfg.PYTHON || "", timeoutMs: ctx.cfg.EXTRACT_TIMEOUT_MS, rssLimitMb: ctx.cfg.RSS_LIMIT_MB, signal: ctx.signal };
  const parts = [], rows = [], lost = (man?.list || []).filter((x) => x.status === "failed" && !x.file_key).map((x) => x.name);
  const list = [...(man?.list || [])].filter((x) => x.status === "fetched" || x.status === "extracted" || x.file_key).sort((a, b) => priority(a.name) - priority(b.name));
  for (const it of list) {
    if (ctx.signal?.aborted) throw new JobError("취소됨");
    let buf = null;
    if (it.file && existsSync(it.file)) buf = readFileSync(it.file);
    else if (it.file_key) buf = await ctx.api.getFile(it.file_key, ctx.job.id).catch(() => null);
    if (!buf) { lost.push(it.name); rows.push({ bid_id: bidId, sno: it.sno, name: it.name, url: it.url || "", status: "failed", error: "파일을 찾지 못했습니다" }); continue; }
    ctx.progress(`첨부 ${it.sno} 읽는 중`);
    const r = await extractAttachment(buf, { name: it.name, ext: it.ext, sno: it.sno, dir: exDir, ...opts });
    parts.push(...(r.parts.length ? r.parts : [{ name: it.name, status: r.status, text: "", chars: 0, error: r.error }])); // 열지도 못한 첨부도 이유를 남긴다
    const chars = r.parts.filter((p) => p.status === "extracted").reduce((s, p) => s + (p.chars || 0), 0);
    rows.push({ bid_id: bidId, sno: it.sno, name: it.name, url: it.url || "", status: r.status, error: r.error ? String(r.error).slice(0, 300) : null, chars: chars || null });
  }
  return { parts, rows, lost };
}

/** 글(rfp.md)에 든 것과 못 든 것: { v, missed: 받지 못한 첨부가 있음, files: [{ n, s: 상태 }] }. ZIP 은 안에 든 파일마다 한 줄 (이름은 "묶음.zip › 안쪽 파일"), 받지 못한 첨부는 s 가 lost. 사용자가 올린 파일은 넣지 않는다 */
export const notesOf = (parts, lost) => ({ v: 1, missed: lost.length > 0, files: [...parts.filter((p) => !p.upload), ...lost.map((name) => ({ name, status: "lost" }))].slice(0, 200).map((p) => ({ n: String(p.name).slice(0, 200), s: p.status })) });

export async function extractText(ctx) {
  const { job, api, log } = ctx;
  const bidId = String(job.payload?.bid_id || "");
  const pid = job.payload?.proposal_id ? String(job.payload.proposal_id) : "";
  if (!/^[A-Za-z0-9:_-]{1,64}$/.test(bidId)) throw new JobError("잘못된 공고 id");
  const st = store(ctx.dataDir);
  let man = readJson(st.manifest(bidId));
  const forSummary = job.payload?.summary === true;
  if (!man) { log.info("extract", `${bidId}: 첨부 목록이 없어 먼저 내려받습니다`); await fetchAttachments(ctx); man = readJson(st.manifest(bidId)) || { list: [] }; }
  else if (forSummary && man.list?.some((x) => x.status === "failed")) { log.info("extract", `${bidId}: 받지 못한 첨부를 다시 받아 봅니다`); await fetchAttachments(ctx, { keepGood: true }); man = readJson(st.manifest(bidId)) || man; }
  const exDir = join(ctx.workDir, "extract");
  mkdirSync(exDir, { recursive: true });
  const opts = { python: ctx.cfg.PYTHON || "", timeoutMs: ctx.cfg.EXTRACT_TIMEOUT_MS, rssLimitMb: ctx.cfg.RSS_LIMIT_MB, signal: ctx.signal };
  const parts = [];
  const rows = [];
  const notes = [];

  // 1) 사용자 업로드 (Defender 검사를 통과한 것만)
  if (pid) {
    const info = await api.proposalGet(pid, job.id).catch(() => null);
    const ups = await uploadsOf(ctx, pid, info);
    let n = 0;
    for (const u of ups) {
      n++;
      const buf = u.buf || (await api.getFile(u.key, job.id).catch(() => null));
      if (!buf) { notes.push(`${u.name}: 파일을 받지 못했습니다`); continue; }
      const f = join(exDir, `upl-${n}.${u.ext}`);
      writeFileSync(f, buf);
      const scan = await ctx.defender(f);
      if (!scan.ok) { notes.push(`${u.name}: ${scan.available ? "백신 검사에서 문제가 발견되어" : "백신 검사를 할 수 없어"} 읽지 않았습니다`); log.warn("extract", `업로드 검사: ${scan.detail}`); continue; }
      ctx.progress(`업로드 ${n} 읽는 중`);
      const r = await extractAttachment(buf, { name: `[업로드] ${u.name}`, ext: u.ext, sno: `u${n}`, dir: exDir, ...opts });
      parts.push(...r.parts.map((p) => ({ ...p, name: p.name, upload: true })));
    }
  }

  // 2) 공고 첨부 (우선순위 순)
  const bidDocs = await extractBidParts(ctx, bidId, man, exDir);
  parts.push(...bidDocs.parts);
  rows.push(...bidDocs.rows);

  const { md, truncated, docs } = buildRfpMd(parts);
  if (!docs) {
    if (rows.length) await api.rows(job.id, "attachments", rows).catch(() => {});
    // 받지 못한 것이 있으면 '읽을 글이 없음'이라고 할 수 없다. 잠깐의 오류일 수 있으니 나중에 다시 해 본다
    if (forSummary && (bidDocs.lost.length || !man.list?.length)) throw new JobError(`내려받지 못한 첨부가 있습니다 (${man.list?.length ? `${man.list.length}개 중 ${bidDocs.lost.length}개` : "첨부 목록 없음"})`, { retryable: true, code: "download" });
    throw new JobError(`${NEED_UPLOAD}. (읽을 수 있는 문서가 없습니다${notes.length ? ": " + notes.join("; ") : ""})`, { code: "no_text" });
  }
  mkdirSync(join(st.rfp(bidId), ".."), { recursive: true });
  writeFileSync(st.rfp(bidId), md, "utf8");
  const about = notesOf(parts, bidDocs.lost);
  writeJson(st.notes(bidId), about);
  if (pid) {
    mkdirSync(st.propDir(pid), { recursive: true });
    copyFileSync(st.rfp(bidId), join(st.propDir(pid), "rfp.md"));
    writeJson(join(st.propDir(pid), "link.json"), { bid_id: bidId, at: new Date().toISOString(), notes });
  }
  const textKey = await tryPut(ctx, `txt/${bidId}/rfp.md`, Buffer.from(md, "utf8"));
  if (textKey) await tryPut(ctx, `txt/${bidId}/rfp.json`, Buffer.from(JSON.stringify(about), "utf8"));
  for (const r of rows) if (r.status === "extracted") r.text_key = textKey;
  if (rows.length) { try { await api.rows(job.id, "attachments", rows); } catch (e) { log.warn("extract", `attachments 행 쓰기 실패: ${e.message}`); } }
  return { result: { bid_id: bidId, docs, chars: md.length, truncated, text_key: textKey, notes }, result_key: textKey };
}
