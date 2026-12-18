// [출시 3] 정정공고 전후 비교. src/collect 만 import 한다.
// 정정(변경)공고는 같은 공고번호(no)에 새 차수(ord)의 행으로 들어온다. 직전 차수 행과 값을 비교해 '무엇이 바뀌었는지'를 만든다.
//   diffBid(prev, next)        순수 함수 → [{ k, label, before, after, n? }]  (bids 행 두 개. 추가 API 호출 없음)
//   summary(items)             메일용 한 줄 (120자 이내). 바뀐 것이 없으면 ""
//   packChange / unpackChange  bid_events.detail 에 넣는 JSON (1000자 이내) 과 그 읽기
//   recordChanges(env, ids)    이번에 수집한 공고 중 차수가 '000' 이 아닌 것의 change 사건을 한 번만 남긴다 (PK bid_id+type)
//   backfillChanges(env)       예전에 들어온 정정공고를 200건씩 채운다 (/admin 의 버튼)
// 지키는 원칙 (틀린 알림을 내지 않는 쪽):
//   - 양쪽에 값이 모두 있을 때만 '바뀜'으로 본다. 한쪽이 비어 있으면(수집 전·보관 기간 정리) 그 항목은 비교하지 않는다.
//     예외: 참가 지역·면허는 이전 차수에 등록이 없고 새 차수에 있으면 알린다. 반대(있다가 없어짐)는 자식 행이 아직 안 들어온 것일 수 있어 알리지 않는다.
//   - 첨부는 파일 이름만 비교한다. 같은 이름으로 바꾼 파일은 잡지 못한다 (화면·메일에 그렇게 적는다).
//   - 발주기관이 차수를 올리지 않고 본문만 고친 경우는 잡지 못한다.
import { upsert } from "./tables.js";

export const DIFF_LABEL = Object.freeze({
  clse_dt: "입찰 마감", openg_dt: "개찰 일시", qlfct_dt: "입찰참가자격 등록 마감", presmpt: "추정가격", budget: "배정예산", name: "공고명",
  regions: "참가 가능 지역", licenses: "업종(면허) 제한", lwlt_rate: "낙찰하한율", award_method: "낙찰방법", attach: "첨부 파일 (파일 이름 기준)",
});
// 메일 한 줄에 쓰는 짧은 이름
const SHORT = { clse_dt: "마감", openg_dt: "개찰", qlfct_dt: "자격등록 마감", presmpt: "추정가격", budget: "배정예산", name: "공고명", regions: "참가 지역", licenses: "면허 제한", lwlt_rate: "낙찰하한율", award_method: "낙찰방법", attach: "첨부" };
export const CHANGE_NOTE = "정정 내용은 나라장터 공고 목록에 등록된 값을 이전 차수와 비교한 참고용입니다. 첨부는 파일 이름만 비교하므로 같은 이름으로 바뀐 파일은 표시되지 않습니다. 기존 투찰에 미치는 효력은 공고문과 발주기관에 확인하세요.";
export const CHANGE_NONE = "비교한 항목(마감·개찰 일시, 금액, 지역, 면허, 낙찰방법, 첨부 파일 이름)에서는 바뀐 것을 찾지 못했습니다. 공고문에서 정정 내용을 확인하세요.";
export const CHANGE_NOPREV = "이전 차수 자료가 없어 비교하지 못했습니다. 공고문에서 정정 내용을 확인하세요.";
export const DETAIL_MAX = 1000;

const str = (v) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const cut = (s, n) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s);
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const money = (n) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const minute = (v) => str(v).slice(0, 16);
const parse = (v, def) => { if (v && typeof v === "object") return v; if (v == null || v === "") return def; try { return JSON.parse(v) ?? def; } catch { return def; } };
const setOf = (v, sep) => [...new Set(str(v).split(sep).map((x) => x.trim()).filter(Boolean))].sort();
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const names = (v) => { const l = parse(v, []); return [...new Set((Array.isArray(l) ? l : []).map((a) => str(a?.n)).filter(Boolean))]; };
const listed = (l) => `${l.slice(0, 3).map((x) => cut(x, 40)).join(", ")}${l.length > 3 ? ` 외 ${l.length - 3}개` : ""}`;

/** 직전 차수(prev)와 새 차수(next)의 bids 행을 비교한다. 바뀐 항목만, 화면에 보일 글자로 돌려준다 (이스케이프는 쓰는 쪽에서) */
export function diffBid(prev, next) {
  const out = [];
  if (!prev || !next) return out;
  const add = (k, before, after, extra = {}) => out.push({ k, label: DIFF_LABEL[k], before, after, ...extra });
  // 일시: 분 단위까지 비교
  for (const k of ["clse_dt", "openg_dt"]) {
    const a = minute(prev[k]), b = minute(next[k]);
    if (a && b && a !== b) add(k, a, b);
  }
  const qa = minute(parse(prev.qual, {})?.qlfctDt), qb = minute(parse(next.qual, {})?.qlfctDt);
  if (qa && qb && qa !== qb) add("qlfct_dt", qa, qb);
  for (const k of ["presmpt", "budget"]) {
    const a = num(prev[k]), b = num(next[k]);
    if (a && b && Math.round(a) !== Math.round(b)) add(k, money(a), money(b));
  }
  const na = str(prev.name), nb = str(next.name);
  if (na && nb && na !== nb) add("name", na, nb);
  // 지역·면허: 순서만 바뀐 것은 변경이 아니다
  for (const [k, sep] of [["regions", ","], ["licenses", " / "]]) {
    const a = setOf(prev[k], sep), b = setOf(next[k], sep);
    if (b.length && !same(a, b)) add(k, a.length ? a.join(", ") : "등록된 제한 없음", b.join(", "));
  }
  const ra = num(prev.lwlt_rate), rb = num(next.lwlt_rate);
  if (ra && rb && ra !== rb) add("lwlt_rate", `${ra}%`, `${rb}%`);
  const ma = str(prev.award_method), mb = str(next.award_method);
  if (ma && mb && ma.replace(/\s/g, "") !== mb.replace(/\s/g, "")) add("award_method", ma, mb);
  // 첨부: 파일 이름 집합. 양쪽 모두 목록이 있을 때만
  const fa = names(prev.attach), fb = names(next.attach);
  if (fa.length && fb.length) {
    const gone = fa.filter((x) => !fb.includes(x)), come = fb.filter((x) => !fa.includes(x));
    if (gone.length || come.length) add("attach", gone.length ? `빠진 파일 ${gone.length}개: ${listed(gone)}` : "빠진 파일 없음", come.length ? `새 파일 ${come.length}개: ${listed(come)}` : "새 파일 없음", { n: gone.length + come.length });
  }
  return out;
}

/** 메일용 한 줄. 예: "마감 12-22 18:00 → 12-26 18:00, 추정가격 변경, 첨부 2개 바뀜" */
export function summary(items, max = 120) {
  const parts = (Array.isArray(items) ? items : []).filter((i) => i && SHORT[i.k]).map((i) => {
    if (i.k === "clse_dt" || i.k === "openg_dt" || i.k === "qlfct_dt") return `${SHORT[i.k]} ${str(i.before).slice(5, 16)} → ${str(i.after).slice(5, 16)}`;
    if (i.k === "lwlt_rate") return `${SHORT[i.k]} ${str(i.before)} → ${str(i.after)}`;
    if (i.k === "attach") return Number(i.n) > 0 ? `첨부 ${Number(i.n)}개 바뀜` : "첨부 바뀜";
    return `${SHORT[i.k]} 변경`;
  });
  if (!parts.length) return "";
  for (let keep = parts.length; keep >= 1; keep--) {
    const s = parts.slice(0, keep).join(", ") + (keep < parts.length ? ` 외 ${parts.length - keep}항목` : "");
    if (s.length <= max) return s;
  }
  return cut(parts[0], max);
}

/** bid_events.detail 에 넣을 JSON (DETAIL_MAX 자 이내: 넘으면 값부터 줄이고, 그래도 넘으면 사유를 뺀다) */
export function packChange(items, { from = "", rsn = "", noPrev = false } = {}) {
  const build = (cap, withRsn) => JSON.stringify({
    v: 1, from: str(from).slice(0, 60), ...(noPrev ? { np: 1 } : {}), ...(withRsn && str(rsn) ? { rsn: cut(str(rsn), 150) } : {}),
    d: (items || []).filter((i) => i && DIFF_LABEL[i.k]).map((i) => ({ k: i.k, b: cut(str(i.before), cap), a: cut(str(i.after), cap), ...(i.n ? { n: Number(i.n) } : {}) })),
  });
  for (const cap of [160, 80, 40, 20]) { const s = build(cap, true); if (s.length <= DETAIL_MAX) return s; }
  for (const cap of [20, 10]) { const s = build(cap, false); if (s.length <= DETAIL_MAX) return s; }
  return JSON.stringify({ v: 1, from: str(from).slice(0, 60), d: [] });
}

/** detail → { from, rsn, noPrev, items:[{k,label,before,after,n}] }. 읽지 못하면 null */
export function unpackChange(detail) {
  const o = parse(detail, null);
  if (!o || typeof o !== "object" || !Array.isArray(o.d)) return null;
  return {
    from: str(o.from).slice(0, 60), rsn: str(o.rsn).slice(0, 160), noPrev: o.np === 1,
    items: o.d.filter((i) => i && Object.hasOwn(DIFF_LABEL, i.k)).slice(0, 20).map((i) => ({ k: i.k, label: DIFF_LABEL[i.k], before: str(i.b).slice(0, 200), after: str(i.a).slice(0, 200), n: Number(i.n) || 0 })),
  };
}
/** 메일·화면의 한 줄 요약 (바뀐 것이 없거나 이전 차수가 없을 때의 고정 문구 포함) */
export const changeLine = (c) => (!c ? "" : summary(c.items) || (c.noPrev ? CHANGE_NOPREV : CHANGE_NONE));

// ---------------------------------------------------------------- DB
const COLS = "id,no,ord,name,ntce_kind,re_ntce,clse_dt,openg_dt,presmpt,budget,regions,licenses,lwlt_rate,award_method,qual,attach,raw,first_seen";
const CHUNK = 90; // D1 은 한 질의에 바인딩 100개까지
const isoOfKst = (s, fallback) => { const t = Date.parse(`${String(s || "").replace(" ", "T")}+09:00`); return Number.isFinite(t) ? new Date(t).toISOString() : fallback; };
const noOf = (id) => String(id).slice(0, String(id).lastIndexOf("-"));
// 정정으로 보는 행: 차수가 000 이 아니고, 취소공고·재공고가 아닌 것
const isChange = (r) => r && r.ord !== "000" && r.ntce_kind !== "취소공고" && !Number(r.re_ntce);

/**
 * ids(bids.id) 중 정정공고의 change 사건을 남긴다. 이미 있는 공고는 건너뛴다 (다시 비교하지 않는다).
 * opts: { now, max(한 번에 볼 최대 건수), backfill(true 면 사건 시각을 그 공고가 처음 들어온 때로) }
 * → { checked, written }   D1 호출: 건수/90 × 2 + 쓰기 1
 */
export async function recordChanges(env, ids, { now = new Date(), max = 270, backfill = false } = {}) {
  const d = env.DB;
  const cand = [...new Set((ids || []).filter((id) => typeof id === "string" && id.includes("-") && !id.endsWith("-000")))].slice(0, max);
  const out = { checked: cand.length, written: 0 };
  if (!cand.length) return out;
  const have = new Set();
  for (let i = 0; i < cand.length; i += CHUNK) {
    const part = cand.slice(i, i + CHUNK);
    const { results } = await d.prepare(`SELECT bid_id FROM bid_events WHERE type='change' AND bid_id IN (${part.map(() => "?").join(",")})`).bind(...part).all();
    for (const r of results || []) have.add(r.bid_id);
  }
  const todo = cand.filter((id) => !have.has(id));
  if (!todo.length) return out;
  const nos = [...new Set(todo.map(noOf))], byNo = new Map();
  for (let i = 0; i < nos.length; i += CHUNK) {
    const part = nos.slice(i, i + CHUNK);
    const { results } = await d.prepare(`SELECT ${COLS} FROM bids WHERE no IN (${part.map(() => "?").join(",")})`).bind(...part).all();
    for (const r of results || []) { if (!byNo.has(r.no)) byNo.set(r.no, []); byNo.get(r.no).push(r); }
  }
  const events = [];
  for (const id of todo) {
    const rows = byNo.get(noOf(id)) || [];
    const next = rows.find((r) => r.id === id);
    if (!isChange(next)) continue;
    // 직전 차수: 더 작은 차수 가운데 가장 큰 것 (취소공고 행은 비교 대상이 아니다)
    const prev = rows.filter((r) => r.ord < next.ord && r.ntce_kind !== "취소공고").sort((a, b) => (a.ord < b.ord ? 1 : -1))[0] || null;
    events.push({
      bid_id: id, type: "change", at: backfill ? isoOfKst(next.first_seen, now.toISOString()) : now.toISOString(), ref: prev?.id || "",
      detail: packChange(prev ? diffBid(prev, next) : [], { from: prev?.id || "", rsn: parse(next.raw, {})?.chgNtceRsn || "", noPrev: !prev }),
    });
  }
  if (events.length) out.written = (await upsert(env, "bid_events", events, { now })).written;
  return out;
}

export const BACKFILL_KEY = "change_backfill";
const PENDING = "ord <> '000' AND ntce_kind <> '취소공고' AND COALESCE(re_ntce, 0) = 0 AND NOT EXISTS (SELECT 1 FROM bid_events e WHERE e.bid_id = bids.id AND e.type = 'change')";
/** 예전에 들어온 정정공고 가운데 change 사건이 없는 것을 limit 건씩 채운다 → { written, left, done }. 진행 상태는 meta 'change_backfill' */
export async function backfillChanges(env, { limit = 200, now = new Date() } = {}) {
  const d = env.DB, n = Math.max(1, Math.min(270, Math.floor(Number(limit) || 200)));
  const { results } = await d.prepare(`SELECT id FROM bids WHERE ${PENDING} ORDER BY id LIMIT ?`).bind(n).all();
  const r = await recordChanges(env, (results || []).map((x) => x.id), { now, max: n, backfill: true });
  const left = Number((await d.prepare(`SELECT COUNT(*) AS n FROM bids WHERE ${PENDING}`).first())?.n || 0);
  const st = { at: now.toISOString(), written: r.written, left, done: left === 0 };
  await d.prepare("INSERT INTO meta (k,v) VALUES (?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2").bind(BACKFILL_KEY, JSON.stringify(st)).run();
  return st;
}
export function backfillStateOf(v) {
  const s = parse(v, null);
  if (!s || typeof s !== "object") return null;
  return { at: String(s.at || "").slice(0, 30), written: Number(s.written) || 0, left: Number(s.left) || 0, done: s.done === true };
}
