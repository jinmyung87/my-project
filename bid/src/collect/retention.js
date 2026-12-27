// [WS1] 보관 기간 정리 (명세 1.5). 매시 크론에서 표마다 최대 LIMIT 행씩 지운다 (CPU·시간 한도에 걸리지 않게).
// 단계마다 따로 try/catch: 하나가 실패해도 나머지는 계속한다. 바인딩이 없는 DB 는 건너뛴다.
// - 매시: 운영 DB (bids 와 자식 행, prespecs, orderplans, sessions, jobs, api_usage, proposals)
//   마감 공고 보관 기간은 설정 retain_days (기본 180일, /admin/settings). 사전규격 등 다른 표의 기간은 그대로다
// - 하루 한 번(daily:true, 크론이 20시 UTC 에 부른다): HIST(5년)·HISTB(3년), 주인 없는 자식 행 쓸기
// D1 은 DELETE … LIMIT 을 지원하지 않으므로 하위 질의로 대상을 고른다.
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const ago = (now, days) => new Date(now.getTime() - days * 864e5);
const ym = (d) => kst(d).slice(0, 7);

// 자식 행 → 공고 순서로 지운다. 같은 대상(마감 오래된 순 LIMIT)을 고르는 하위 질의를 함께 쓴다
// [출시 5] 서류함(saved_bids)에 담긴 공고는 보관 기간이 지나도 남긴다. 다만 마감 후 SAVED_KEEP_DAYS 일이 지나면 담겨 있어도 지운다 (?3)
export const SAVED_KEEP_DAYS = 365;
const OLD_BIDS = "SELECT id FROM bids WHERE clse_dt <> '' AND clse_dt < ?1 AND (clse_dt < ?3 OR no NOT IN (SELECT bid_no FROM saved_bids)) ORDER BY clse_dt, id LIMIT ?2";
const CHILDREN = ["bid_licenses", "bid_regions", "bid_events", "attachments", "bid_summaries", "summary_reqs"];

// 마감된 공고를 지우기까지의 날수 (설정 retain_days). 원문(raw)을 30일에 비우므로 그보다 짧게는 두지 않는다
export const RETAIN_DEFAULT = 180, RETAIN_MIN = 30, RETAIN_MAX = 365;
/** 설정값 → 날수. 비었거나 범위를 벗어나면 기본값(180) */
export function retainDaysOf(v) {
  const s = String(v ?? "").trim(), n = Number(s);
  return s && Number.isInteger(n) && n >= RETAIN_MIN && n <= RETAIN_MAX ? n : RETAIN_DEFAULT;
}

export async function runRetention(env, now = new Date(), { limit = 5000, daily = false, retainDays = RETAIN_DEFAULT, extra = [] } = {}) {
  const out = {};
  const step = async (name, fn) => {
    try { out[name] = await fn(); } catch (e) { out[name] = `error: ${String(e?.message || e).slice(0, 120)}`; }
  };
  const run = async (d, sql, ...args) => Number((await d.prepare(sql).bind(...args).run())?.meta?.changes || 0);
  const DB = env.DB;

  // 매시 정리는 한 번의 batch 로 보낸다 (무료 요금제의 실행당 질의 수를 아낀다). 표가 없어 batch 가 실패하면 하나씩 다시 한다
  const cut180 = kst(ago(now, retainDaysOf(retainDays))); // 이름은 예전 그대로 (기본 180일)
  const cutSaved = kst(ago(now, Math.max(SAVED_KEEP_DAYS, retainDaysOf(retainDays))));
  const HOURLY = [
    ["bids_raw", "UPDATE bids SET raw=NULL WHERE id IN (SELECT id FROM bids WHERE raw IS NOT NULL AND clse_dt <> '' AND clse_dt < ?1 ORDER BY clse_dt, id LIMIT ?2)", [kst(ago(now, 30)), limit]],
    ...CHILDREN.map((t) => [`bids_${t}`, `DELETE FROM ${t} WHERE bid_id IN (${OLD_BIDS})`, [cut180, limit, cutSaved]]),
    ["bids", `DELETE FROM bids WHERE id IN (${OLD_BIDS})`, [cut180, limit, cutSaved]],
    ["prespecs", "DELETE FROM prespecs WHERE id IN (SELECT id FROM prespecs WHERE rcpt_dt <> '' AND rcpt_dt < ?1 LIMIT ?2)", [kst(ago(now, 180)), limit]],
    ["orderplans", "DELETE FROM orderplans WHERE id IN (SELECT id FROM orderplans WHERE order_ym <> '' AND order_ym < ?1 LIMIT ?2)", [ym(ago(now, 366)), limit]],
    ["sessions", "DELETE FROM sessions WHERE id_hash IN (SELECT id_hash FROM sessions WHERE expires_at < ?1 LIMIT ?2)", [now.toISOString(), limit]],
    ["jobs", "DELETE FROM jobs WHERE id IN (SELECT id FROM jobs WHERE (status='done' AND finished_at < CASE WHEN type IN ('ai_proposal','ai_summary') THEN ?2 ELSE ?1 END) OR (status IN ('failed','canceled') AND COALESCE(finished_at, created_at) < ?2) LIMIT ?3)",
      [ago(now, 30).toISOString(), ago(now, 90).toISOString(), limit]],
    // [AI 공고 요약] 48시간 넘게 기다렸거나 마감된 요청을 끝내고 이용 횟수를 돌려준다 (같은 batch 라 질의 수는 그대로)
    // 문장은 부르는 쪽(cron.js)이 준다: 이 폴더는 PC 에이전트와 함께 쓰므로 밖의 모듈을 불러오지 않는다
    ...extra,
    ["api_usage", "DELETE FROM api_usage WHERE day IN (SELECT DISTINCT day FROM api_usage WHERE day < ?1 LIMIT 20)", [kst(ago(now, 400)).slice(0, 10)]],
    ["proposals", "DELETE FROM proposals WHERE id IN (SELECT id FROM proposals WHERE created_at < ?1 LIMIT ?2)", [ago(now, 365).toISOString(), Math.min(limit, 500)]],
  ];
  try {
    const res = await DB.batch(HOURLY.map(([, sql, args]) => DB.prepare(sql).bind(...args)));
    HOURLY.forEach(([name], i) => { out[name] = Number(res[i]?.meta?.changes || 0); });
  } catch {
    for (const [name, sql, args] of HOURLY) await step(name, () => run(DB, sql, ...args));
  }

  if (!daily) return out;
  // 하루 한 번: 다른 정리(예전 cleanup 등)로 공고만 지워져 남은 자식 행
  // 표가 늘어도 질의 수가 늘지 않게 한 번의 batch 로 보낸다. 표가 없어 실패하면 하나씩 다시 한다
  const orphan = (t) => `DELETE FROM ${t} WHERE bid_id IN (SELECT c.bid_id FROM ${t} c LEFT JOIN bids b ON b.id = c.bid_id WHERE b.id IS NULL LIMIT ?1)`;
  try {
    const res = await DB.batch(CHILDREN.map((t) => DB.prepare(orphan(t)).bind(limit)));
    CHILDREN.forEach((t, i) => { out[`orphan_${t}`] = Number(res[i]?.meta?.changes || 0); });
  } catch {
    for (const t of CHILDREN) await step(`orphan_${t}`, () => run(DB, orphan(t), limit));
  }
  const H = env.HIST && typeof env.HIST.prepare === "function" ? env.HIST : null;
  if (H) {
    const y5 = ago(now, 5 * 365 + 1);
    await step("notices", () => run(H, "DELETE FROM notices WHERE id IN (SELECT id FROM notices WHERE ntce_dt <> '' AND ntce_dt < ?1 ORDER BY ntce_dt LIMIT ?2)", kst(y5), limit));
    await step("awards", () => run(H, "DELETE FROM awards WHERE id IN (SELECT id FROM awards WHERE openg_dt <> '' AND openg_dt < ?1 ORDER BY openg_dt LIMIT ?2)", kst(y5), limit));
    // 기관-업체 집중도: 가장 최근 계산(run)보다 오래된 행 (PC 가 새로 계산하면 예전 쌍이 남는다)
    await step("concentration", () => run(H, "DELETE FROM concentration WHERE (org_cd, bizno, kind) IN (SELECT org_cd, bizno, kind FROM concentration WHERE run < (SELECT MAX(run) FROM concentration) LIMIT ?1)", limit));
    // 발주기관 분석: 에이전트가 빠진 기관을 awards=0 으로 보낸 줄
    await step("org_profile", () => run(H, "DELETE FROM org_profile WHERE (org_cd, kind) IN (SELECT org_cd, kind FROM org_profile WHERE awards <= 0 LIMIT ?1)", limit));
    await step("contracts", () => run(H, "DELETE FROM contracts WHERE id IN (SELECT id FROM contracts WHERE cncls_dt <> '' AND cncls_dt < ?1 ORDER BY cncls_dt LIMIT ?2)", kst(y5).slice(0, 10), limit));
  }
  const B = env.HISTB && typeof env.HISTB.prepare === "function" ? env.HISTB : null;
  if (B) {
    const y3 = ago(now, 3 * 365 + 1).toISOString();
    await step("bidders", async () => {
      const res = await B.batch([
        B.prepare("DELETE FROM bidders WHERE (no, ord) IN (SELECT no, ord FROM bidder_coverage WHERE at < ?1 ORDER BY at LIMIT ?2)").bind(y3, Math.min(limit, 500)),
        B.prepare("DELETE FROM bidder_coverage WHERE (no, ord) IN (SELECT no, ord FROM bidder_coverage WHERE at < ?1 ORDER BY at LIMIT ?2)").bind(y3, Math.min(limit, 500)),
      ]);
      return Number(res[0]?.meta?.changes || 0);
    });
  }
  return out;
}
