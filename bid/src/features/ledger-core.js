// [투찰 장부] 화면(ledger.js)과 메일(alerts.js)이 같이 쓰는 부품: 장부 한 줄의 비교 계산, 나라장터 개찰 결과 읽기, 메일의 '개찰 결과' 구역.
// alerts.js 가 바로 불러오므로 화면·플랫폼 모듈은 import 하지 않는다 (서로 물고 도는 import 를 피한다).
//
// 개찰 결과는 HIST.awards(낙찰정보서비스)에서 온다. 그 서비스의 활용신청이 승인되기 전에는 행이 없어 아무 일도 하지 않고, 행이 들어오면 저절로 동작한다.
// 질의 수(메일 발송 한 번에, 구독 수와 상관없이): 후보 읽기는 서류함 질의와 한 batch, 결과 읽기 1(HIST), 장부 채우기 + 비공개 업체 확인 1(batch).
import { esc, kstNowStr, isPractice, latestOf } from "../util.js";
import { amount, amtOfRate, floorRange, realFloor, realRate } from "./calc-core.js";

export const RESULTS = { win: "낙찰", lose: "패찰", under: "하한 미달", fail: "유찰", cancel: "취소" };
export const RESULT_KEYS = Object.keys(RESULTS);
export const HIDDEN_CORP = "(비공개 업체)"; // 공개를 거부한 업체 (발주기관 분석 화면과 같은 말)

// ---------------------------------------------------------------- 장부 한 줄의 계산
const int = (v) => { const n = Number(v); return v != null && v !== "" && Number.isSafeInteger(n) && n > 0 ? n : 0; };
/** 계산에 쓸 A값 → { a, missing }. missing: A값을 적용하는 공고인데 금액을 모름 (빼고 계산하면 하한이 낮게 나오므로 계산하지 않는다) */
export const aOf = (r) => (r?.a_amt != null && r.a_amt !== "" ? { a: Number(r.a_amt) || 0, missing: false } : { a: 0, missing: r?.a_yn === "Y" });
const pct4 = (n) => `${Math.round(Number(n) * 10000) / 10000}%`;
/** 부호를 붙인 %p 글자 (소수 넷째 자리까지) */
export const pp = (n) => { const x = Math.round(Number(n) * 10000) / 10000; return `${x > 0 ? "+" : ""}${x}%p`; };
export const pctText = pct4;
/** 부호를 붙인 원 글자 */
export const signed = (n) => `${n > 0 ? "+" : ""}${amount(n)}`;

/** 공사인데 A값 적용 여부도 금액도 모르는 줄. A값 없이 계산한 하한은 실제보다 낮을 수 있으므로 '하한 이상'이라고 말하지 않는다 ('미달'은 A값이 있어도 그대로 미달이다) */
export const aUnsure = (r) => r?.kind === "공사" && r.a_yn !== "Y" && r.a_yn !== "N" && (r.a_amt == null || r.a_amt === "");
export const A_UNSURE = "A값을 확인하지 못해 넣지 않고 계산";
/** 개찰 뒤 비교. 적은 값이 모자라 계산하지 못한 것은 null
 *  → { s 실제 사정률, diff 내 사정률 − 실제 사정률(%p), floor 실제 하한, under 하한 미달, over 예정가격 초과, gap 내 금액 − 낙찰금액(원), gapPct(%p), gapBase 무엇에 대한 %p 인지 } */
export function compare(r) {
  const base = int(r?.base), plan = int(r?.plan_price), win = int(r?.win_amt), my = int(r?.my_amt), { a, missing } = aOf(r);
  const s = plan && base ? realRate(plan, base) : null;
  const floor = plan && r.rate > 0 && !missing ? realFloor(plan, Number(r.rate), a) : null;
  const den = plan || base, gap = my && win ? my - win : null;
  return {
    s, diff: s != null && r.my_s > 0 ? Math.round(Number(r.my_s) * 10000 - s * 10000) / 10000 : null,
    floor, under: floor != null && my ? my < floor : null, over: plan && my ? my > plan : null,
    gap, gapPct: gap != null && den ? Math.round((gap / den) * 1e6) / 1e4 : null, gapBase: plan ? "예정가격 대비" : base ? "기초금액 대비" : "",
  };
}

/** 투찰 전 확인 글 (경고만 한다. 어떤 값도 권하지 않는다). 등록된 범위를 모르면 범위에 대한 말은 하지 않는다 */
export function warningsOf(r) {
  const out = [], base = int(r?.base), my = int(r?.my_amt), { a, missing } = aOf(r);
  const has = r?.rng_lo != null && r?.rng_hi != null, lo = Number(r?.rng_lo), hi = Number(r?.rng_hi);
  if (missing) out.push("A값을 적용하는 공고인데 A값이 비어 있어 사정률과 하한은 계산하지 않았습니다. 공고문에서 A값을 찾아 넣어 주세요.");
  if (base && has) {
    const top = floorRange({ base, lo, hi, rate: 100, a: 0 })?.priceHi;
    if (top && my > top) out.push(`투찰금액 ${amount(my)}이 이 공고에서 예정가격이 될 수 있는 가장 높은 금액 ${amount(top)}보다 큽니다. 예정가격을 넘는 금액은 낙찰되지 않습니다.`);
    const u = Math.round(Number(r.my_s) * 10000), uLo = 1000000 + Math.round(lo * 10000), uHi = 1000000 + Math.round(hi * 10000);
    if (r.my_s > 0 && (u < uLo || u > uHi)) {
      const low = r.rate > 0 && !missing ? amtOfRate({ base, s: uLo / 10000, rate: Number(r.rate), a }) : null;
      out.push(`내 사정률 ${pct4(r.my_s)}가 공고의 예비가격 범위(${pct4(uLo / 10000)} ~ ${pct4(uHi / 10000)}) 밖입니다.${low && my && my < low ? " 예정가격이 범위 안 어디로 정해져도 하한보다 낮은 금액입니다." : ""}`);
    }
  }
  return out;
}

/** 내 기록만으로 낸 성적. 사정률 차이의 평균은 비교할 수 있는 기록이 3건 이상일 때만 (n 을 함께 적는다) */
export const DIFF_MIN = 3;
export function summaryOf(rows) {
  const cnt = (k) => rows.filter((r) => r.result === k).length;
  const diffs = rows.map((r) => compare(r).diff).filter((d) => d != null);
  const avg = (l) => Math.round((l.reduce((x, y) => x + y, 0) / l.length) * 10000) / 10000;
  return {
    total: rows.length, win: cnt("win"), lose: cnt("lose"), under: cnt("under"), fail: cnt("fail"), cancel: cnt("cancel"), none: cnt(""),
    winSum: rows.filter((r) => r.result === "win").reduce((x, r) => x + (int(r.win_amt) || int(r.my_amt)), 0),
    n: diffs.length, diff: diffs.length >= DIFF_MIN ? avg(diffs) : null, abs: diffs.length >= DIFF_MIN ? avg(diffs.map(Math.abs)) : null,
  };
}

// ---------------------------------------------------------------- 나라장터 개찰 결과 (HIST.awards)
/** 개찰 뒤 이 날수 안의 공고만 결과를 찾는다. 적격심사가 있으면 낙찰자는 개찰 며칠~몇 주 뒤에 등록된다 */
export const RESULT_DAYS = 90;
const CAND_MAX = 2000, FINAL = ["awarded", "nobid", "canceled"], AWARDS_MAX = 8000;
// awards 에는 공고번호 색인이 없다. id 가 "<공고번호>-<차수>-…" 이므로 기본키의 범위로 찾는다 ('.' 는 '-' 바로 다음 글자).
// 끝나지 않은 행(개찰완료·재입찰 진행)도 읽는다: 그것이 더 새 차수나 재입찰이면 앞의 유찰은 아직 최종 결과가 아니다 (pickAward)
export const AWARDS_SQL = `SELECT a.id, a.no, a.ord, a.status, a.amt, a.rate, a.prtcpt_n, a.winner_bizno, a.winner_nm, a.openg_dt
  FROM json_each(?1) AS j CROSS JOIN awards a ON a.id >= j.value || '-' AND a.id < j.value || '.'
  WHERE a.no = j.value LIMIT ${AWARDS_MAX}`;

const num = (s) => Number(/\d+/.exec(String(s ?? ""))?.[0] || 0);
/** 한 공고의 결과 행들 → 하나. 차수가 가장 높은 것, 그 안에서 분류마다 재입찰 번호가 가장 높은 것.
 *  고른 행 가운데 하나라도 아직 끝나지 않았거나(재입찰 진행 중), 공고에 더 새 차수(latestOrd: 취소되지 않은 가장 높은 차수)가 있으면 null: 지난 유찰을 최종 결과로 알리지 않는다.
 *  분류가 여럿이고 결과가 서로 다르면 multi: 금액 하나를 골라 적으면 틀린 값이 되므로 금액을 비운다.
 *  key: 어느 개찰의 결과인지 "open|done:<차수>:<재입찰 번호의 합>". open = 유찰·취소가 들어 있어 재입찰·재공고로 다시 나올 수 있는 결과 */
export function pickAward(rows, latestOrd = "") {
  if (!rows?.length) return null;
  const ord = Math.max(...rows.map((r) => num(r.ord))), byCls = new Map();
  if (num(latestOrd) > ord) return null;
  for (const r of rows) {
    if (num(r.ord) !== ord) continue;
    const m = /-([^-]*)-([^-]*)$/.exec(String(r.id || "")), cls = String(m?.[1] ?? "").replace(/^0+(?=.)/, ""), rb = num(m?.[2]), old = byCls.get(cls);
    if (!old || rb > old.rb) byCls.set(cls, { rb, r });
  }
  const top = [...byCls.values()], l = top.map((x) => x.r), r = l[0];
  if (l.some((x) => !FINAL.includes(x.status))) return null;
  return { ...oneAward(l, r), key: `${l.every((x) => x.status === "awarded") ? "done" : "open"}:${ord}:${top.reduce((s, x) => s + x.rb, 0)}` };
}
/** 이 결과(key)가 앞서 알린 유찰·취소(old)보다 뒤의 것인가: 차수나 재입찰 번호가 올라갔거나, 같은 개찰이 낙찰로 바뀜 */
export function laterAward(key, old) {
  const [s, o, r] = String(key || "").split(":"), [s0, o0, r0] = String(old || "").split(":");
  return s0 === "open" && (num(o) > num(o0) || (num(o) === num(o0) && (num(r) > num(r0) || (num(r) === num(r0) && s === "done"))));
}
function oneAward(l, r) {
  const same = l.every((x) => x.status === r.status && x.amt === r.amt && x.winner_bizno === r.winner_bizno);
  if (!same) return { status: l.every((x) => x.status === r.status) ? r.status : "", multi: l.length, amt: null, rate: null, n: null, bizno: "", nm: "" };
  const won = r.status === "awarded";
  return { status: r.status, multi: 0, amt: won ? int(r.amt) || null : null, rate: won && int(r.amt) && r.rate > 0 ? Number(r.rate) : null, n: r.prtcpt_n != null && Number(r.prtcpt_n) >= 0 ? Number(r.prtcpt_n) : null, bizno: won ? String(r.winner_bizno || "") : "", nm: won ? String(r.winner_nm || "") : "" };
}

/** 이 결과로 장부의 빈 '결과' 칸을 채울 값. 낙찰·패찰은 계정에 적은 우리 회사 사업자번호로 확실할 때만 적고, 모르면 비워 둔다 (쓰는 사람이 고른다) */
export function resultFor(aw, cand) {
  if (aw.status === "nobid") return "fail";
  if (aw.status === "canceled") return "cancel";
  if (aw.status !== "awarded" || aw.multi || !/^\d{10}$/.test(cand.bizno || "") || !aw.bizno) return "";
  if (aw.bizno === cand.bizno) return "win";
  // 공동수급의 구성원이면 대표 업체 번호로 적힌다: 금액까지 다를 때만 패찰로 적는다
  return int(cand.my_amt) && aw.amt && int(cand.my_amt) !== aw.amt ? "lose" : "";
}

// 비어 있는 칸만 채운다. 쓰는 사람이 적은 값은 건드리지 않고, 채울 것이 없는 줄은 쓰지 않는다 (D1 하루 쓰기 한도).
// told·open: 같은 공고를 서류함에서 이미 메일로 알렸으면 그 시각(과 그때의 결과)을 옮겨 적어 두 번 알리지 않는다.
// 예외(REDO): 나라장터 자료로 채운 '유찰'·'취소'는 뒤의 재입찰·재공고 결과가 나오면 그 결과로 바꾼다. 직접 적은 줄(result_src = me)은 그대로 둔다
const REDO = "(ledger.result_src = 'g2b' AND ((ledger.result = 'fail' AND j.st <> 'nobid') OR (ledger.result = 'cancel' AND j.st = 'awarded')))";
export const FILL_SQL = `UPDATE ledger SET
    win_rate = CASE WHEN ${REDO} OR ledger.win_amt IS NULL THEN j.rate ELSE ledger.win_rate END,
    result_src = CASE WHEN ledger.win_amt IS NULL AND ledger.bidders IS NULL AND (j.amt IS NOT NULL OR j.n IS NOT NULL OR (ledger.result = '' AND j.res <> '')) THEN 'g2b' ELSE ledger.result_src END,
    win_amt = CASE WHEN ${REDO} THEN j.amt ELSE COALESCE(ledger.win_amt, j.amt) END, bidders = CASE WHEN ${REDO} THEN j.n ELSE COALESCE(ledger.bidders, j.n) END,
    result = CASE WHEN ${REDO} OR ledger.result = '' THEN j.res ELSE ledger.result END,
    notified = CASE WHEN ledger.notified = '' THEN j.told ELSE ledger.notified END,
    res_open = CASE WHEN ledger.notified = '' AND j.told <> '' THEN j.open ELSE ledger.res_open END,
    updated_at = CASE WHEN ${REDO} OR (ledger.win_amt IS NULL AND j.amt IS NOT NULL) OR (ledger.bidders IS NULL AND j.n IS NOT NULL) OR (ledger.result = '' AND j.res <> '') THEN ?2 ELSE ledger.updated_at END
  FROM (SELECT ${["sub", "no", "amt", "rate", "n", "res", "told", "open", "st"].map((c, i) => `json_extract(value, '$[${i}]') AS ${c}`).join(", ")} FROM json_each(?1)) AS j
  WHERE ledger.sub_id = j.sub AND ledger.bid_no = j.no
    AND (${REDO} OR (ledger.win_amt IS NULL AND j.amt IS NOT NULL) OR (ledger.bidders IS NULL AND j.n IS NOT NULL) OR (ledger.result = '' AND j.res <> '') OR (ledger.notified = '' AND j.told <> ''))`;

/** 결과를 찾아볼 공고 (이용 중인 구독 전체를 한 번에): 장부에 적은 것과, 서류함에서 '참가 예정'·'투찰 완료'로 둔 것. 개찰 시각이 지났고
 *  아직 알리지 않았거나, 유찰·취소로 알린 뒤라 재입찰·재공고의 결과가 더 나올 수 있는 것(res_open)만.
 *  told·open: 앞서 알린 시각과 그때의 결과 (장부에 없으면 서류함의 것). bid_ord: 취소되지 않은 가장 새 차수 */
export function resultStmts(env, now) {
  const iso = now.toISOString(), to = kstNowStr(now), back = new Date(now.getTime() - RESULT_DAYS * 864e5), from = kstNowStr(back);
  const ord = (no) => `(SELECT MAX(o.ord) FROM bids o WHERE o.no = ${no} AND COALESCE(o.ntce_kind, '') <> '취소공고') AS bid_ord`;
  const inDays = "(openg_dt BETWEEN ?2 AND ?3 OR (openg_dt = '' AND created_at >= ?4))"; // 두 묶음이 부분 색인을 하나씩 탄다 (idx_ledger_wait · idx_ledger_open)
  return [
    env.DB.prepare(`SELECT l.sub_id, l.bid_no, l.name, l.org, l.kind, l.openg_dt, l.my_amt, l.notified, COALESCE(NULLIF(l.notified, ''), v.res_at, '') AS told,
        COALESCE(CASE WHEN l.notified <> '' THEN l.res_open ELSE v.res_open END, '') AS open, COALESCE(p.bizno, '') AS bizno, ${ord("l.bid_no")},
        (SELECT b.id FROM bids b WHERE b.no = l.bid_no ORDER BY b.ord DESC LIMIT 1) AS bid_id
      FROM (SELECT * FROM ledger WHERE notified = '' AND ${inDays} UNION ALL SELECT * FROM ledger WHERE res_open <> '' AND notified <> '' AND ${inDays}) l JOIN subs s ON s.id = l.sub_id AND s.confirmed = 1 AND s.paid_until > ?1
        LEFT JOIN saved_bids v ON v.sub_id = l.sub_id AND v.bid_no = l.bid_no
        LEFT JOIN company_profiles p ON p.user_id = s.user_id
      ORDER BY l.openg_dt DESC LIMIT ${CAND_MAX}`).bind(iso, from, to, back.toISOString()),
    env.DB.prepare(`SELECT v.sub_id, v.bid_no, b.id AS bid_id, b.name, COALESCE(NULLIF(b.dminstt, ''), b.org) AS org, b.kind, b.openg_dt, v.res_at AS told, COALESCE(v.res_open, '') AS open, ${ord("v.bid_no")}
      FROM saved_bids v JOIN bids b ON b.no = v.bid_no AND ${latestOf("b")}
      WHERE (v.res_at = '' OR v.res_open <> '') AND v.status IN ('join','done') AND b.openg_dt BETWEEN ?2 AND ?3
        AND v.sub_id IN (SELECT id FROM subs WHERE confirmed = 1 AND paid_until > ?1)
        AND NOT EXISTS (SELECT 1 FROM ledger l WHERE l.sub_id = v.sub_id AND l.bid_no = v.bid_no AND l.notified <> '' AND COALESCE(l.res_open, '') = '') ORDER BY b.openg_dt DESC LIMIT ${CAND_MAX}`).bind(iso, from, to),
  ];
}

/** 후보 → 결과가 나온 것만 장부에 채우고, 메일에 실을 목록을 돌려준다: Map(sub_id → [{ no, name, org, kind, bidId, openg, my, aw, who, again }]).
 *  again: 앞서 유찰·취소로 알린 공고의 새 결과. who: 낙찰 업체 이름 (공개를 거부한 업체는 HIDDEN_CORP). 실패하면 빈 값: 알림 표시를 하지 않으므로 다음 발송이 다시 찾는다 */
export async function digestResults(env, ledgerRows, savedRows, now) {
  const out = new Map(), cand = new Map();
  for (const r of ledgerRows || []) cand.set(`${r.sub_id} ${r.bid_no}`, { ...r, inLedger: true });
  for (const r of savedRows || []) if (!cand.has(`${r.sub_id} ${r.bid_no}`)) cand.set(`${r.sub_id} ${r.bid_no}`, { ...r, bizno: "" });
  if (!cand.size || typeof env.HIST?.prepare !== "function") return out;
  try {
    const nos = [...new Set([...cand.values()].map((r) => r.bid_no))];
    const { results } = await env.HIST.prepare(AWARDS_SQL).bind(JSON.stringify(nos)).all();
    if (!results?.length) return out;
    const byNo = new Map();
    for (const a of results) { if (!byNo.has(a.no)) byNo.set(a.no, []); byNo.get(a.no).push(a); }
    if (results.length >= AWARDS_MAX) byNo.delete(results[results.length - 1].no); // 줄 수 한도에서 잘린 공고는 다 읽지 못했으므로 이번에는 넘긴다
    // news: 이번에 알릴 것. 아직 알리지 않았거나, 유찰·취소로 알린 뒤에 재입찰·재공고의 결과가 나온 것
    const hits = [...cand.values()].map((c) => ({ c, aw: pickAward(byNo.get(c.bid_no), c.bid_ord) })).filter((x) => x.aw && !isPractice(x.c))
      .map((x) => ({ ...x, news: !x.c.told || laterAward(x.aw.key, x.c.open) })).filter((x) => x.news || (x.c.inLedger && !x.c.notified));
    if (!hits.length) return out;
    const fill = hits.filter((x) => x.c.inLedger).map(({ c, aw, news }) => [c.sub_id, c.bid_no, aw.amt, aw.rate, aw.n, resultFor(aw, c), news ? "" : c.told, news ? "" : c.open, aw.status]);
    const biz = [...new Set(hits.map((x) => x.aw.bizno).filter(Boolean))];
    const [hid] = await env.DB.batch([
      env.DB.prepare("SELECT bizno FROM company_optout WHERE bizno IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(biz)),
      ...(fill.length ? [env.DB.prepare(FILL_SQL).bind(JSON.stringify(fill), now.toISOString())] : []),
    ]);
    const hidden = new Set((hid.results || []).map((r) => String(r.bizno)));
    for (const { c, aw, news } of hits) {
      if (!news) continue;
      if (!out.has(c.sub_id)) out.set(c.sub_id, []);
      out.get(c.sub_id).push({ no: c.bid_no, name: c.name, org: c.org, kind: c.kind, bidId: c.bid_id || "", openg: String(c.openg_dt || "").slice(0, 16), my: int(c.my_amt), aw, who: aw.nm ? (hidden.has(aw.bizno) ? HIDDEN_CORP : aw.nm) : "", again: !!c.told });
    }
    for (const l of out.values()) l.sort((a, b) => (a.openg < b.openg ? 1 : -1));
  } catch { return new Map(); }
  return out;
}

/** 메일이 나간 뒤 '결과를 알렸다'는 표시 (장부와 서류함 양쪽. 한쪽에만 있으면 다른 쪽은 아무 행도 고치지 않는다).
 *  res_open: 유찰·취소로 알렸으면 어느 개찰의 것이었는지. 재입찰·재공고의 결과가 나오면 한 번 더 알린다 */
export function resultMarks(env, subId, list, nowIso) {
  if (!list.length) return [];
  const rows = JSON.stringify(list.map((x) => [x.no, String(x.aw.key || "").startsWith("open:") ? x.aw.key : ""]));
  return [["ledger", "notified"], ["saved_bids", "res_at"]].map(([t, col]) => env.DB.prepare(`UPDATE ${t} SET ${col}=?1, res_open=json_extract(j.value, '$[1]')
    FROM json_each(?3) AS j WHERE ${t}.sub_id=?2 AND ${t}.bid_no=json_extract(j.value, '$[0]')`).bind(nowIso, subId, rows));
}

// ---------------------------------------------------------------- 메일의 '개찰 결과' 구역
export const RESULT_MAX = 30;
export const RESULT_NOTE = "투찰 장부에 적었거나 서류함에서 '참가 예정'·'투찰 완료'로 둔 공고의 개찰 결과입니다. 결과마다 한 번만 알리고, 유찰된 뒤 같은 공고번호의 재입찰이나 재공고로 새 결과가 나오면 다시 알립니다. 나라장터에 등록된 값을 옮긴 참고용이며, 그 뒤의 변경은 나라장터에서 확인하세요.";
const STATUS_TEXT = { awarded: "낙찰자 결정", nobid: "유찰", canceled: "취소" };
/** 한 줄 글 (이스케이프 전) */
export function resultLine(x) {
  const { aw } = x, n = aw.n != null ? `참가 업체 ${aw.n.toLocaleString("ko-KR")}곳` : "";
  if (aw.multi) return `분류가 ${aw.multi}개로 나뉘어 결과가 서로 다릅니다. 하나로 적지 않았으니 나라장터에서 확인하세요`;
  if (aw.status !== "awarded") return [STATUS_TEXT[aw.status] || "", n].filter(Boolean).join(" · ");
  return [aw.amt ? `낙찰금액 ${amount(aw.amt)}` : "낙찰자 결정 (금액 없음)", aw.rate != null ? `낙찰률 ${pct4(aw.rate)}` : "", n, x.who ? `낙찰 업체 ${x.who}` : ""].filter(Boolean).join(" · ");
}
export function resultRowHtml(x, origin, tag = "") {
  const t = 'style="display:block;margin:2px 0 4px;font-size:15px;font-weight:700;color:#16324f;text-decoration:none"';
  const mine = x.my && x.aw.amt ? `내 투찰금액 ${amount(x.my)} · 낙찰금액과의 차이 ${signed(x.my - x.aw.amt)}` : "";
  return `<tr><td style="padding:12px 4px;border-bottom:1px solid #e5e9ef">
    <div style="font-size:12px;color:#56616e"><b${x.aw.status === "awarded" ? "" : ' style="color:#b3141f"'}>${esc(x.aw.multi ? "분류별 결과" : STATUS_TEXT[x.aw.status] || "")}</b> · ${esc(x.kind)} · ${esc(x.org)}${x.openg ? ` · 개찰 ${esc(x.openg)}` : ""}</div>
    ${x.bidId ? `<a href="${origin}/bid/${encodeURIComponent(x.bidId)}${tag}" ${t}>${esc(x.name)}</a>` : `<div ${t}>${esc(x.name)}</div>`}
    <div style="font-size:13px;color:#1a2430">${x.again ? "앞서 유찰이나 취소로 알려 드린 공고의 새 결과 · " : ""}${esc(resultLine(x))}</div>${mine ? `
    <div style="margin-top:2px;font-size:12px;color:#56616e">${esc(mine)}</div>` : ""}</td></tr>`;
}
