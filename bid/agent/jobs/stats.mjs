// compute_stats {yms[] | years}: 로컬 사본(mirror, node:sqlite)으로 월별 통계(HIST.stats_month)와
// 업체 요약(HIST.companies)을 다시 만든다. Worker 에는 HIST 읽기 API 가 없어서 PC 가 백필 때 모아 둔 사본을 쓴다.
// 사본에 그 달 자료가 없으면 건너뛰고 결과에 적는다 (먼저 backfill_g2b 가 돌아야 한다).
import { JobError, kstNow } from "./common.mjs";

export function monthsBack(years, now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600e3);
  const out = [];
  for (let i = 0; i < Math.min(60, years * 12); i++) {
    const t = k.getUTCFullYear() * 12 + k.getUTCMonth() - i;
    out.push(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`);
  }
  return out;
}

export async function computeStats(ctx) {
  const { job, api } = ctx;
  const yms = Array.isArray(job.payload?.yms) ? job.payload.yms : monthsBack(Number(job.payload?.years) || 1);
  if (!yms.every((y) => /^\d{4}-(0[1-9]|1[0-2])$/.test(y))) throw new JobError("잘못된 달 목록");
  const mirror = await ctx.mirror();
  if (!mirror) {
    ctx.warnOnce("mirror", "이 PC 의 Node 에 node:sqlite 가 없어 통계를 만들 수 없습니다 (Node 22.5 이상 필요).");
    return { result: { not_ready: true, reason: "node:sqlite 없음" } };
  }
  const now = kstNow();
  let statRows = 0, compRows = 0;
  const empty = [];
  const seenBiz = new Set();
  for (const ym of yms) {
    if (ctx.signal?.aborted) throw new JobError("취소됨");
    const rows = mirror.statsMonth(ym);
    if (!rows.length) { empty.push(ym); continue; }
    await api.rows(job.id, "stats_month", rows);
    statRows += rows.length;
    const biz = mirror.biznosForMonth(ym).filter((b) => !seenBiz.has(b));
    biz.forEach((b) => seenBiz.add(b));
    const comps = mirror.companies(biz, now);
    if (comps.length) { await api.rows(job.id, "companies", comps); compRows += comps.length; }
    ctx.progress(`통계 ${ym} 완료`);
  }
  if (empty.length) ctx.log.info("stats", `로컬 사본에 자료가 없는 달: ${empty.join(", ")} (백필 뒤에 다시 돌리면 채워집니다)`);
  return { result: { months: yms.length, stats_rows: statRows, companies: compRows, empty_months: empty } };
}
