// backfill_g2b {service, kind, ym}: 그 달을 적응형 창(7일 → 1일 → 6시간 → 1시간)으로 훑어 행을 보낸다.
// 표·정규화는 공용 코드(specs.BACKFILL, normalize.js)를 그대로 쓴다. 로컬 사본(mirror)에도 넣는다 (compute_stats 용).
// - 할당량 거절(QuotaError) → 실패(다시 시도 가능): 내일 한도가 풀리면 Worker 가 다시 준다
// - 활용신청 안 됨(NotEnabledError) → 완료 {not_enabled}: 하루에 한 번만 경고
import { JobError, g2bKey, makeMeter, sharedLog, isNotEnabled, isQuota, kstNow } from "./common.mjs";

export function normArgs(n, name, kind, { hosts, now, nowKst }) {
  switch (name) {
    case "bid": return (it) => n.bid(it, kind, { hosts });
    case "notice": return (it) => n.notice(it, kind);
    case "award": return (it) => n.award(it, kind, now);
    case "openResult": return (it) => n.openResult(it, kind, now);
    case "contract": return (it) => n.contract(it, kind, now);
    case "prespec": return (it) => n.prespec(it, kind, { hosts, nowKst });
    case "orderplan": return (it) => n.orderplan(it, kind, { nowKst });
    default: return null;
  }
}

export async function backfillG2b(ctx) {
  const { job, api, log } = ctx;
  const { service, kind, ym } = job.payload || {};
  const sh = ctx.shared;
  if (!sh) throw new JobError("공용 코드(shared)를 찾지 못했습니다. update.ps1 을 다시 실행해 주세요", { retryable: true });
  const plan = sh.specs.BACKFILL?.[service];
  if (!plan) throw new JobError(`모르는 서비스: ${service}`);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(ym))) throw new JobError(`잘못된 달: ${ym}`);
  const key = g2bKey(ctx);
  if (!key) {
    ctx.warnOnce("g2b-key", "조달청 인증키(G2B_SERVICE_KEY)가 없어 백필을 건너뜁니다. /admin/keys 에 넣어 주세요.");
    return { result: { not_enabled: true, reason: "G2B_SERVICE_KEY 없음" } };
  }
  const { from, to } = sh.specs.monthRange(ym);
  const now = new Date();
  const nowKst = kstNow(now);
  const hosts = sh.urls?.allowedHosts ? sh.urls.allowedHosts(ctx.settings.agency_sources || [], (ctx.settings.attach_hosts_extra || []).join(",")) : ["www.g2b.go.kr"];
  const mirror = await ctx.mirror();
  const meter = makeMeter(api);
  const counts = {};
  let windows = 0, splits = 0;
  const notEnabled = [];

  for (const fam of plan) {
    const kinds = sh.specs.familyKinds ? sh.specs.familyKinds(service, fam.family) : [kind];
    if (!kinds.includes(kind) && !kinds.includes(null)) continue;
    try {
      const r = await sh.client.fetchFamily({
        service, family: fam.family, kind, from, to, key, fetchImpl: ctx.fetchImpl, meter, log: sharedLog(log, "backfill"),
        onWindow: async (items, a) => {
          if (ctx.signal?.aborted) throw new JobError("취소됨");
          for (const t of fam.targets) {
            const fn = normArgs(sh.normalize, t.norm, kind, { hosts, now, nowKst });
            if (!fn) continue;
            let rows = items.map((it) => { try { return fn(it); } catch { return null; } }).filter((r) => r && (r.id || r.no));
            if (t.onlyOpen) rows = rows.filter((r) => r.clse_dt && String(r.clse_dt).slice(0, 16) > nowKst.slice(0, 16));
            rows = rows.map(sh.normalize.dropDiag || ((x) => x));
            if (!rows.length) continue;
            await api.rows(job.id, t.table, rows);
            counts[t.table] = (counts[t.table] || 0) + rows.length;
            if (mirror) {
              try {
                if (t.table === "notices") mirror.putNotices(rows);
                if (t.table === "awards") mirror.putAwards(rows);
              } catch (e) { log.warn("backfill", `로컬 사본 쓰기 실패: ${e.message}`); }
            }
          }
          ctx.progress(`${service}.${fam.family} ${kind} ${ym}: ${a.toISOString().slice(0, 10)} 까지`);
        },
      });
      windows += r?.windows || 0;
      splits += r?.splits?.length || 0;
    } catch (e) {
      if (isNotEnabled(e)) { notEnabled.push(fam.family); continue; }
      if (isQuota(e)) throw new JobError(`오늘 호출 한도에 닿아 멈췄습니다 (${service}). 내일 이어서 합니다.`, { retryable: true, code: "quota" });
      if (e instanceof JobError) throw e;
      throw new JobError(`조달청 호출 실패: ${String(e.message || e).slice(0, 200)}`, { retryable: e.retryable !== false });
    }
  }
  if (notEnabled.length) {
    ctx.warnOnce(`ne:${service}`, `조달청 ${service} 서비스가 활용신청되지 않았습니다 (${notEnabled.join(", ")}). 공공데이터포털에서 신청하면 자동으로 수집합니다.`);
    if (notEnabled.length === plan.length) return { result: { not_enabled: true, service } };
  }
  if (mirror) { try { mirror.markMonth(`${service}:${kind}`, ym); } catch {} }
  return { result: { service, kind, ym, rows: counts, windows, splits, not_enabled: notEnabled } };
}
