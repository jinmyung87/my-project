// collect_agency {source, day?}: 다른 기관 공고 → DB.bids (src = 출처, id 접두어 '<src>:').
//   lh, d2b, kogas, bizinfo : 공용 코드 AGENCY_SPECS 의 API 를 부른다 (그 날과 전날, 2일)
//   self                    : 자체전자조달기관 CSV (15159273). 포털 파일은 로그인 후 내려받아야 해서
//                             운영자가 data\inbox\ 에 넣은 CSV 를 읽는다 (처리한 파일은 sha 로 기억).
//   kwater                  : 계약정보(HIST.contracts)라 이 작업의 범위가 아니다 → Worker 크론이 받는다. 건너뜀.
// 키가 없거나 활용신청이 안 됐으면 "꺼짐" 으로 완료하고 하루에 한 번만 경고한다.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { JobError, makeMeter, isNotEnabled, isQuota, readJson, writeJson, store, kstDay } from "./common.mjs";

/** CSV 바이트 → 글 (UTF-8 이 아니면 CP949) */
export function decodeCsv(buf) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch { return new TextDecoder("euc-kr").decode(buf); }
}

async function collectSelf(ctx, ag) {
  const st = store(ctx.dataDir);
  const dir = st.inbox();
  let files = [];
  try { files = readdirSync(dir).filter((f) => /\.csv$/i.test(f)).map((f) => join(dir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs); } catch {}
  const doneFile = join(dir, ".done.json");
  const done = readJson(doneFile, {}) || {};
  const todo = files.filter((f) => !done[createHash("sha256").update(readFileSync(f)).digest("hex")]);
  if (!todo.length) {
    ctx.warnOnce("self-csv", `자체전자조달기관 CSV 가 없습니다. 공공데이터포털(15159273)에서 받은 CSV 를 ${dir} 폴더에 넣어 주세요.`);
    return { result: { source: "self", not_ready: true, reason: "CSV 파일 없음" } };
  }
  let sent = 0, skipped = 0;
  for (const f of todo) {
    const buf = readFileSync(f);
    const rows = ag.parseCsv(decodeCsv(buf)).map((r) => { try { return ag.selfCsvRow(r); } catch { return null; } });
    const ok = rows.filter((r) => r && r.src === "self" && String(r.id).startsWith("self:"));
    skipped += rows.length - ok.length;
    for (let i = 0; i < ok.length; i += 1000) {
      await ctx.api.rows(ctx.job.id, "bids", ok.slice(i, i + 1000));
      ctx.progress(`CSV ${sent + Math.min(1000, ok.length - i)}건 보냄`);
    }
    sent += ok.length;
    done[createHash("sha256").update(buf).digest("hex")] = new Date().toISOString();
  }
  writeJson(doneFile, done);
  return { result: { source: "self", files: todo.length, rows: sent, skipped } };
}

export async function collectAgency(ctx) {
  const { job, api, log } = ctx;
  const src = String(job.payload?.source || "");
  const ag = ctx.shared?.agency;
  if (!ag) throw new JobError("공용 코드(agency.js)를 찾지 못했습니다. update.ps1 을 다시 실행해 주세요", { retryable: true });
  const spec = ag.AGENCY_SPECS[src];
  if (!spec) throw new JobError(`모르는 출처: ${src}`);
  const enabled = (ctx.settings.agency_sources || []).map(String);
  if (!enabled.includes(src)) return { result: { source: src, skipped: true, reason: "꺼진 출처 (/admin/settings 의 agency_sources)" } };
  if (spec.table !== "bids") return { result: { source: src, skipped: true, reason: "계약정보는 Worker 크론이 받습니다" } };
  if (src === "self") return collectSelf(ctx, ag);

  const sec = ctx.secrets() || {};
  const key = sec[spec.key] || (spec.keyRequired ? "" : sec.G2B_SERVICE_KEY || ctx.cfg.G2B_SERVICE_KEY || "");
  if (!key) {
    ctx.warnOnce(`agency-key:${src}`, `${spec.label}: 인증키(${spec.key})가 없어 건너뜁니다. /admin/keys 에 넣으면 자동으로 받습니다.`);
    return { result: { source: src, not_enabled: true, reason: "키 없음" } };
  }
  const day = /^\d{4}-\d{2}-\d{2}$/.test(job.payload?.day || "") ? job.payload.day : kstDay(new Date(Date.now() - 864e5));
  const to = new Date(`${day}T23:59:00+09:00`);
  const from = new Date(to.getTime() - 2 * 864e5 + 60e3);
  const base = ag.agencyUrl(src, ctx.settings[`agency_url_${src}`] || "");
  let items = [];
  try {
    const r = await ctx.shared.client.callPaged({
      service: src, op: "", base, key, keyParam: spec.keyParam, params: spec.params(from, to), noPaging: spec.noPaging, noType: spec.noType,
      fetchImpl: ctx.fetchImpl, meter: makeMeter(api), maxPages: 20,
    });
    items = r.items;
  } catch (e) {
    if (isNotEnabled(e)) {
      ctx.warnOnce(`ne:${src}`, `${spec.label}: 활용신청이 안 된 서비스입니다. 공공데이터포털(${spec.portal})에서 신청해 주세요.`);
      return { result: { source: src, not_enabled: true } };
    }
    if (isQuota(e)) throw new JobError(`${spec.label}: 오늘 호출 한도에 닿았습니다`, { retryable: true, code: "quota" });
    throw new JobError(`${spec.label} 호출 실패: ${String(e.message).slice(0, 200)}`, { retryable: true });
  }
  const rows = items.map((it) => { try { return spec.norm(it); } catch { return null; } }).filter((r) => r && r.src === src && String(r.id).startsWith(`${src}:`));
  if (rows.length) await api.rows(job.id, "bids", rows);
  if (items.length && !rows.length) log.warn("agency", `${src}: 응답 ${items.length}건을 하나도 바꾸지 못했습니다. 필드 이름을 확인해 주세요 [verify]`);
  return { result: { source: src, day, items: items.length, rows: rows.length } };
}
