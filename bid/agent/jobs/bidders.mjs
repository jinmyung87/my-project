// collect_bidders {day, cap?, mode?}: 그 날 개찰된 공고의 투찰업체 순위 → HISTB.bidders / bidder_coverage,
// 유찰·재입찰 사유 → DB.bid_events (명세 2.1).
// 고르는 순서: (1) Worker 가 알려 주는 우선 대상(관심 기관·분류·업체, GET /api/agent/bidder-targets — 없으면 빈 목록)
//              (2) 나머지는 개찰 시각이 늦은 것부터, cap(기본 500) 건까지.
// 할당량이 바닥나면 모은 만큼 보내고 "일부 완료" 로 끝낸다 (실패가 아님).
import { JobError, g2bKey, makeMeter, isNotEnabled, isQuota, sharedLog, readJson, writeJson } from "./common.mjs";
import { join } from "node:path";

const RANK_MAX = 10;
const REASON_FIELDS = ["nobidRsn", "flngRsn", "rbidRsn", "rsn", "rmrk", "nobidRsnNm"]; // [verify] 실제 필드 이름

export async function collectBidders(ctx) {
  const { job, api, log } = ctx;
  const sh = ctx.shared;
  if (!sh) throw new JobError("공용 코드(shared)를 찾지 못했습니다", { retryable: true });
  const day = String(job.payload?.day || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new JobError("잘못된 날짜");
  const cap = Math.max(1, Math.min(100000, Number(job.payload?.cap) || 500));
  const key = g2bKey(ctx);
  if (!key) { ctx.warnOnce("g2b-key", "조달청 인증키(G2B_SERVICE_KEY)가 없어 투찰업체 수집을 건너뜁니다."); return { result: { not_enabled: true } }; }
  const meter = makeMeter(api);
  const now = new Date();
  const from = new Date(`${day}T00:00:00+09:00`), to = new Date(`${day}T23:59:00+09:00`);

  // 1) 그 날의 개찰 결과 목록 (종류 4개)
  const opened = [];
  try {
    for (const kind of sh.specs.KINDS) {
      await sh.client.fetchFamily({ service: "scsbid", family: "openg", kind, from, to, key, fetchImpl: ctx.fetchImpl, meter, log: sharedLog(log, "bidders"),
        onWindow: async (items) => { for (const it of items) opened.push(sh.normalize.openResult(it, kind, now)); } });
    }
  } catch (e) {
    if (isNotEnabled(e)) { ctx.warnOnce("ne:scsbid", "조달청 낙찰정보(scsbid) 서비스가 활용신청되지 않았습니다."); return { result: { not_enabled: true } }; }
    if (isQuota(e)) return { result: { day, partial: true, stopped: "quota", bids: 0 } };
    throw new JobError(`개찰 목록 받기 실패: ${String(e.message).slice(0, 200)}`, { retryable: true });
  }

  // 2) 우선순위
  const targets = await api.bidderTargets(day).catch(() => []);
  const watchBiz = new Set(targets.flatMap((t) => (t && t.bizno ? [String(t.bizno)] : [])));
  const prio = new Set(targets.flatMap((t) => (t && t.no ? [`${t.no}-${t.ord || "000"}`] : typeof t === "string" ? [t] : [])));
  const coveredFile = join(ctx.dataDir, "bidders-covered.json");
  const covered = readJson(coveredFile, {}) || {};
  const uniq = new Map();
  for (const o of opened) if (o?.no && !uniq.has(`${o.no}-${o.ord}`)) uniq.set(`${o.no}-${o.ord}`, o);
  const list = [...uniq.values()].filter((o) => !covered[`${o.no}-${o.ord}`])
    .sort((a, b) => (prio.has(`${b.no}-${b.ord}`) - prio.has(`${a.no}-${a.ord}`)) || String(b.openg_dt).localeCompare(String(a.openg_dt)));

  // 3) 순위 + 사유
  const mirror = await ctx.mirror();
  let calls = 0, nBid = 0, nEv = 0, nCov = 0, stopped = "";
  const bidderRows = [], coverRows = [], eventRows = [];
  const flush = async () => {
    if (bidderRows.length) { await api.rows(job.id, "bidders", bidderRows.splice(0)); }
    if (coverRows.length) { await api.rows(job.id, "bidder_coverage", coverRows.splice(0)); }
    if (eventRows.length) { await api.rows(job.id, "bid_events", eventRows.splice(0)); }
    writeJson(coveredFile, covered);
  };
  for (const o of list) {
    if (calls >= cap) { stopped = "cap"; break; }
    if (ctx.signal?.aborted) throw new JobError("취소됨");
    try {
      const r = await sh.client.fetchFamily({ service: "scsbid", family: "compt", key, fetchImpl: ctx.fetchImpl, meter, params: { bidNtceNo: o.no, bidNtceOrd: o.ord }, maxPages: 3 });
      calls++;
      const rows = (r.items || []).map((it) => sh.normalize.bidder(it, { no: o.no, ord: o.ord })).filter((b) => b && (b.rank <= RANK_MAX || watchBiz.has(b.bizno)));
      bidderRows.push(...rows); nBid += rows.length;
      if (mirror && rows.length) { try { mirror.putBidders(rows); } catch {} }
      coverRows.push({ no: o.no, ord: o.ord, at: now.toISOString() });
      nCov++;
      covered[`${o.no}-${o.ord}`] = day;
      const ev = sh.normalize.eventOfStatus?.(o.status);
      if (ev === "nobid" || ev === "rebid") {
        const fam = ev === "nobid" ? "failing" : "rebid";
        const rr = await sh.client.fetchFamily({ service: "scsbid", family: fam, key, fetchImpl: ctx.fetchImpl, meter, params: { bidNtceNo: o.no, bidNtceOrd: o.ord }, maxPages: 1 });
        calls++;
        const it = (rr.items || [])[0] || {};
        const reason = REASON_FIELDS.map((f) => it[f]).find((v) => v && String(v).trim()) || "";
        eventRows.push({ bid_id: `${o.no}-${o.ord}`, type: ev, at: now.toISOString(), ref: "", detail: String(reason).slice(0, 500) });
        nEv++;
      }
    } catch (e) {
      if (isQuota(e)) { stopped = "quota"; break; }
      if (isNotEnabled(e)) { ctx.warnOnce("ne:scsbid-compt", "투찰업체 순위 오퍼레이션이 활용신청되지 않았습니다."); stopped = "not_enabled"; break; }
      log.warn("bidders", `${o.no}-${o.ord}: ${String(e.message).slice(0, 120)}`);
    }
    if (bidderRows.length >= 400) await flush();
    if (calls % 20 === 0) ctx.progress(`투찰업체 ${calls}/${Math.min(cap, list.length)}`);
  }
  // 60일 넘은 기록은 지운다 (파일이 끝없이 커지지 않게)
  const old = new Date(from.getTime() - 60 * 864e5).toISOString().slice(0, 10);
  for (const [k, v] of Object.entries(covered)) if (String(v) < old) delete covered[k];
  await flush();
  return { result: { day, opened: uniq.size, covered: nCov, calls, bidders: nBid, events: nEv, partial: !!stopped && stopped !== "cap", stopped } };
}
