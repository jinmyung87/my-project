// [바로 알림] 매시 25분 크론(src/hourly2.js)이 기초금액을 받은 다음 부르는 발송. 휴대폰·PC 바로 알림을 켠 구독에게 지난번 뒤의 소식을 한 번에 하나씩 보낸다.
// - 고르는 기준은 메일과 같다: matches()(조건), eligFilter()('참가 어려움' 빼기), 정정·취소 사건. 서류함 공고는 새 차수·취소·기초금액 공개도 알린다
// - 메일과 서로 건드리지 않는다: 여기서는 subs.push_mark(마지막으로 바로 알림을 마친 시각)만 적는다. last_sent·day_sent·closing_upto·서류함 표시는 그대로다
//   push_mark 는 기기 한 대라도 받아 주었거나 보낼 것이 없었을 때만 옮긴다. 모두 실패하면 다음 시각에 다시 보낸다 (최대 3일 전 것까지)
// - 밤 9시~아침 7시(한국 시각)에는 아무 일도 하지 않는다. push_mark 가 그대로라 아침 7시 25분 실행이 밤사이 소식을 한 번에 보낸다.
//   푸시 서비스에 맡기는 시간(TTL)도 그날 밤 9시까지로 두어, 꺼져 있던 기기가 밤중에 켜져도 울리지 않는다 (그 소식은 다음 날 아침 메일에 있다)
// - 알림 내용에 관리 주소를 적지 않는다: 공고 한 건이면 /bid/<id>, 여러 건이면 쿠키로 구독을 찾는 /manage · /saved
import { matches, digestEvents, DIGEST_COLS, LATEST } from "./alerts.js";
import { kstNowStr, latestOf, isPractice, kwHas } from "./util.js";
import { hasEncKey } from "./crypto.js";
import { vapidKeys } from "./webpush.js";
import { warnOncePerDay } from "./platform.js";
import { deliver, resultStmts, FAIL_MAX } from "./features/push.js";

// 한 실행의 몫. 무료 요금제의 한도는 실행당 외부 호출 50·D1 질의 50(batch 는 1번)·CPU 10ms 이고, 같은 실행에서 기초금액 수집이 먼저 돈다
//   외부 호출: 수집 10(BASIS_CALLS) + 바로 알림 20 = 30
//   D1 질의: 운영 키 1 + 수집 9 안팎 + 여기 고정 몫 7(구독·기기 1, VAPID 키 1, 공고·서류함 1, 정정·취소 1, 기능 스위치 1, 결과 적기 1, 경고 1~2) + 참가자격 판별 24 = 42 안팎
//   CPU: 기기 한 대의 암호화가 내 PC 에서 약 0.4ms 라 20대로 묶었다. 조건 맞추기는 (구독 × 새 공고) 수로 묶는다:
//        matches() 는 한 쌍에 약 6µs 라, 키워드의 첫 단어가 없는 공고를 먼저 빼고(mayMatch) 남은 것만 맞춘다
// 몫이 모자라 못 본 구독은 push_mark 가 그대로이고, 다음 실행이 그 구독부터 본다 (meta 의 push_cursor. 낮 발송의 day_cursor 와 같은 방식)
export const PUSH_CALLS = 20, PUSH_JUDGE = 24, PUSH_SUBS = 200, PUSH_PAIRS = 10000;
// 참가자격은 최근 공고 이만큼까지만 판별한다. 더 있으면 건수를 '이상'으로 적는다 (한 구독이 몫을 다 쓰거나 영영 밀리지 않게)
export const PUSH_FRESH = 200;
const BACK = 3 * 864e5; // 오래 못 보낸 구독도 3일 전까지만 본다 (메일의 후보 기간과 같다)
const PARALLEL = 5;

const kstHour = (now) => (now.getUTCHours() + 9) % 24;
export const quietHours = (now) => kstHour(now) >= 21 || kstHour(now) < 7;
/** 그날 밤 9시(한국 시각)까지 남은 초 */
export const ttlUntilNight = (now) => Math.max(60, (21 - kstHour(now)) * 3600 - now.getUTCMinutes() * 60 - now.getUTCSeconds());

/** matches() 가 참일 수 있는 공고만 남기는 거르개 (키워드 항목마다 '모두 포함'이므로 첫 단어가 없으면 맞을 수 없다). hayOf(b) 는 matches() 가 보는 글과 같다 */
export const hayOf = (b) => `${b.name} ${b.category} ${b.dminstt}`.toLowerCase();
export function mayMatch(sub) {
  const heads = String(sub.keywords || "").split(",").map((k) => k.trim().toLowerCase().split(/\s+/)[0]).filter(Boolean);
  return (hay) => !heads.length || heads.some((w) => kwHas(hay, w));
}

const uniq = (l) => [...new Map(l.map((x) => [x.id, x])).values()];
/** 이번에 알릴 것 → 알림 내용 { t, b, u }. it = { fresh, changed, canceled, basis } (모두 { id, name, saved: 서류함 공고인지 }), more: 새 공고가 더 있음, since: 지난번 시각(ms) */
export function messageOf(it, since, more = false) {
  const all = uniq([...it.fresh, ...it.changed, ...it.canceled, ...it.basis]);
  if (!all.length) return null;
  const part = (l, word, tail = "") => (l.length ? `${word} ${l.length}건${tail}` : "");
  const t = [part(it.fresh, "새 공고", more ? " 이상" : ""), part(it.changed, "정정 공고"), part(it.canceled, "취소 공고"), part(it.basis, "기초금액 공개")].filter(Boolean).join(" · ");
  const b = `${String(all[0].name || "이름 없는 공고").replace(/\s+/g, " ").slice(0, 80)}${all.length > 1 ? ` 외 ${all.length - 1}건${more ? " 이상" : ""}` : ""}`;
  const u = all.length === 1 ? `/bid/${encodeURIComponent(all[0].id)}`
    : all.every((x) => x.saved) ? "/saved" : it.fresh.length || it.changed.length ? `/manage?since=${Math.floor(since / 60e3)}` : "/manage";
  return { t, b, u };
}

const LIVE = "confirmed=1 AND paid_until > ?1 AND (paused_until IS NULL OR paused_until <= ?1)";
const PICK = `FROM subs WHERE ${LIVE} AND id IN (SELECT sub_id FROM push_subs WHERE fails < ${FAIL_MAX})
  ORDER BY (id <= COALESCE((SELECT v FROM meta WHERE k='push_cursor'),'')), id LIMIT ${PUSH_SUBS}`;
const SUB_COLS = "id,keywords,excludes,kinds,region,min_amt,max_amt,methods,lic,sigungu,lic_complete,elig,user_id,confirmed_at,created_at,push_mark";

/** opts = { now, pushFetch } (시험용) → { off | quiet } 또는 { subs, sent, devices, failed, gone, carried } */
export async function sendPushes(env, opts = {}) {
  const now = opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date();
  if (!hasEncKey(env)) return { off: "key" };
  if (quietHours(now)) return { quiet: true };
  const nowIso = now.toISOString(), nowKst = kstNowStr(now), D = env.DB;
  const [sr, dr] = await D.batch([
    D.prepare(`SELECT ${SUB_COLS} ${PICK}`).bind(nowIso),
    D.prepare(`SELECT id, sub_id, endpoint, p256dh, auth FROM push_subs WHERE fails < ${FAIL_MAX} AND sub_id IN (SELECT id ${PICK}) ORDER BY id`).bind(nowIso),
  ]);
  const subs = sr.results || [], out = { subs: subs.length, sent: 0, devices: 0, failed: 0, gone: 0, carried: 0 };
  if (!subs.length) return out;
  const site = String(env.SITE_URL || "").replace(/\/$/, ""), keys = site ? await vapidKeys(env) : null;
  if (!keys) {
    await warnOncePerDay(env, "push", "push", site ? "바로 알림을 보내지 못했습니다: 저장된 VAPID_KEYS 를 읽을 수 없습니다 (APP_ENC_KEY 가 바뀌었는지 확인하세요)" : "바로 알림을 보내지 못했습니다: SITE_URL 이 비어 있습니다");
    return { off: site ? "vapid" : "site" };
  }
  const devs = new Map();
  for (const d of dr.results || []) { if (!devs.has(d.sub_id)) devs.set(d.sub_id, []); devs.get(d.sub_id).push(d); }

  // 지난번 시각. 비어 있으면(있을 수 없지만) 지금부터로 본다
  const markOf = (s) => { const t = Date.parse(s.push_mark || ""); return Math.min(now.getTime(), Number.isFinite(t) ? Math.max(t, now.getTime() - BACK) : now.getTime()); };
  const least = Math.min(...subs.map(markOf)), leastIso = new Date(least).toISOString(), leastKst = kstNowStr(new Date(least)), ids = JSON.stringify(subs.map((s) => s.id));
  const [br, vr, cr] = await D.batch([
    D.prepare(`SELECT ${DIGEST_COLS} FROM bids WHERE first_seen > ? AND first_seen <= ? AND ${LATEST} ORDER BY first_seen DESC`).bind(leastKst, nowKst),
    // 서류함 공고의 새 차수와 기초금액 공개. 같은 금액이 앞 차수에 이미 있었으면 새 소식으로 보지 않는다
    D.prepare(`SELECT v.sub_id, v.created_at AS saved_at, b.id, b.no, b.name, b.first_seen, b.bssamt, b.bss_at,
        EXISTS (SELECT 1 FROM bids p WHERE p.no = b.no AND p.ord < b.ord AND p.bssamt = b.bssamt) AS same_amt
      FROM saved_bids v JOIN bids b ON b.no = v.bid_no AND ${latestOf("b")}
      WHERE v.sub_id IN (SELECT value FROM json_each(?1)) AND v.status NOT IN ('drop','done') AND COALESCE(b.ntce_kind, '') <> '취소공고'
        AND (COALESCE(b.clse_dt, '') = '' OR b.clse_dt >= ?2) AND (b.first_seen > ?3 OR (b.bssamt > 0 AND b.bss_at > ?4)) LIMIT 2000`).bind(ids, nowKst, leastKst, leastIso),
    // 담아 둔 공고가 취소됐는지 볼 때 쓰는 목록 (취소 사건이 있는 공고번호만)
    D.prepare(`SELECT sub_id, bid_no, created_at FROM saved_bids WHERE sub_id IN (SELECT value FROM json_each(?1))
      AND bid_no IN (SELECT b.no FROM bid_events e JOIN bids b ON b.id = e.bid_id WHERE e.type = 'cancel' AND e.at > ?2) LIMIT 2000`).bind(ids, leastIso),
  ]);
  const bids = (br.results || []).filter((b) => b.src !== "bizinfo" && !isPractice(b)), hays = bids.map(hayOf);
  const group = (rows) => { const m = new Map(); for (const r of rows || []) { if (!m.has(r.sub_id)) m.set(r.sub_id, []); m.get(r.sub_id).push(r); } return m; };
  const savedBy = group((vr.results || []).filter((r) => !isPractice(r))), cancelBy = group(cr.results);
  const ev = await digestEvents(env, leastIso);

  // 참가자격 판별은 '참가 어려움'을 빼기로 한 구독만 필요하다 (바로 알림에는 판별 결과를 적지 않는다)
  let digest = null, dctx = null;
  if (bids.length && subs.some((s) => s.elig)) {
    // 기능 모듈은 설정·플랫폼 모듈을 거쳐 alerts.js 를 다시 부르므로 메일과 같이 늦게 불러온다
    digest = await import("./features/digest-sections.js");
    dctx = await digest.lightCtx(env, now).catch(() => null);
  }

  const jobs = [], idle = [];
  let judged = 0, calls = 0, pairs = 0, cursor = "", seen = 0;
  for (const s of subs) {
    const from = markOf(s), fromIso = new Date(from).toISOString(), fromKst = kstNowStr(new Date(from)), my = devs.get(s.id) || [];
    // bids 는 새것부터라, 이 구독의 지난번 시각보다 오래된 것이 나오면 멈춘다
    let end = bids.findIndex((b) => b.first_seen <= fromKst);
    if (end < 0) end = bids.length;
    if (seen && pairs + end > PUSH_PAIRS) break;
    pairs += end;
    const may = mayMatch(s);
    let fresh = bids.filter((b, i) => i < end && may(hays[i]) && matches(s, b, nowKst)), more = false;
    if (dctx && s.elig && fresh.length && (s.user_id || digest.hasSubProfile(s))) {
      if (fresh.length > PUSH_FRESH) { fresh = fresh.slice(0, PUSH_FRESH); more = true; }
      const cost = 1 + Math.ceil(fresh.length / 50);
      if (seen && judged + cost > PUSH_JUDGE) break;
      judged += cost;
      const ef = await digest.eligFilter(dctx, s, fresh).catch(() => null);
      if (ef) fresh = fresh.filter(ef.keep);
    }
    // 메일과 같이 마감이 가까운 것부터 적는다
    fresh.sort((a, b) => (a.clse_dt > b.clse_dt ? 1 : -1));
    const afterSave = (t, saved) => !!saved && t > saved, saved = savedBy.get(s.id) || [];
    const again = new Set(saved.filter((r) => r.first_seen > fromKst && afterSave(r.first_seen, kstOf(r.saved_at))).map((r) => r.id));
    const changed = uniq([...fresh.filter((b) => ev.chg.has(b.id) || again.has(b.id)), ...saved.filter((r) => again.has(r.id))]);
    const isChanged = new Set(changed.map((b) => b.id));
    // 취소: 지난번 시각 뒤에 취소된 것 가운데, 서류함에 담아 둔 것이거나 (이미 올라와 있던 공고로서) 지금 조건에 맞던 것. 메일의 기준과 같다
    const t0 = Date.parse(s.confirmed_at || s.created_at || ""), startKst = Number.isFinite(t0) ? kstNowStr(new Date(t0 - BACK)) : "";
    const kept = new Map((cancelBy.get(s.id) || []).map((r) => [r.bid_no, r.created_at]));
    const canceled = ev.cancels.filter((x) => x.at > fromIso && x.at <= nowIso).map((x) => {
      const at = kept.get(x.ref.no) || kept.get(x.row.no) || "", mine = !!at && x.at > at;
      return mine || (x.ref.first_seen <= fromKst && x.ref.first_seen >= startKst && matches(s, x.ref, nowKst, { ignoreState: true })) ? { id: x.row.id, name: x.ref.name, saved: mine } : null;
    }).filter(Boolean);
    const basis = saved.filter((r) => r.bssamt > 0 && !r.same_amt && r.bss_at > fromIso && r.bss_at <= nowIso && r.bss_at > String(r.saved_at || ""));
    const inBox = new Set(saved.map((r) => r.id)), item = (b) => ({ id: b.id, name: b.name, saved: inBox.has(b.id) });
    const msg = messageOf({ fresh: fresh.filter((b) => !isChanged.has(b.id)).map(item), changed: changed.map(item), canceled, basis: basis.map(item) }, from, more);
    if (msg && my.length) {
      if (calls && calls + my.length > PUSH_CALLS) break;
      calls += my.length; jobs.push({ s, my, msg });
    } else idle.push(s.id);
    cursor = s.id; seen++;
  }
  out.carried = subs.length - seen;

  // 보내기: 한 번에 PARALLEL 대씩
  const queue = jobs.flatMap((j) => j.my.map((d) => ({ j, d }))), results = [], ttl = ttlUntilNight(now);
  for (let i = 0; i < queue.length; i += PARALLEL) {
    results.push(...await Promise.all(queue.slice(i, i + PARALLEL).map(async ({ j, d }) => {
      const r = await deliver(env, keys, d, j.msg, { site, ttl, now, fetchImpl: opts.pushFetch });
      if (r.ok) j.ok = true;
      return { id: d.id, r };
    })));
  }
  const done = [...idle, ...jobs.filter((j) => j.ok).map((j) => j.s.id)];
  out.sent = jobs.filter((j) => j.ok).length;
  out.devices = results.filter((x) => x.r.ok).length;
  out.gone = results.filter((x) => x.r.gone).length;
  out.failed = results.length - out.devices - out.gone;

  // 적기는 batch 한 번으로
  const st = [];
  if (done.length) st.push(D.prepare("UPDATE subs SET push_mark=?1 WHERE id IN (SELECT value FROM json_each(?2)) AND (push_mark IS NULL OR push_mark < ?1)").bind(nowIso, JSON.stringify(done)));
  st.push(...resultStmts(env, results, nowIso));
  if (out.carried || subs.length === PUSH_SUBS) st.push(D.prepare("INSERT INTO meta (k, v) VALUES ('push_cursor', ?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(cursor));
  if (results.length || out.carried) {
    const codes = [...new Set(results.filter((x) => !x.r.ok).map((x) => x.r.status))].slice(0, 5).join(",");
    st.push(D.prepare("INSERT INTO logs (at,level,area,msg) VALUES (?,?,?,?)").bind(nowIso, out.failed ? "warn" : "info", "push",
      `바로 알림: 구독 ${out.sent}건(기기 ${out.devices}대)에 보냄${out.failed ? ` · 실패 ${out.failed}대` : ""}${out.gone ? ` · 없어진 기기 ${out.gone}대 지움` : ""}${codes ? ` · 응답 ${codes}` : ""}${out.carried ? ` · 다음 시각으로 넘긴 구독 ${out.carried}건` : ""}`));
  }
  if (st.length) await D.batch(st);
  return out;
}
const kstOf = (iso) => (Number.isFinite(Date.parse(iso || "")) ? kstNowStr(new Date(iso)) : "");
