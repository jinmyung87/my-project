// [기초금액] 기초금액·예비가격 범위·공사 A값 응답을 읽는 순수 함수와, bids 에 채우는 SQL. src/collect 만 import 한다. 수집 순서는 src/hourly2.js.
// 응답 모양은 명세에서 옮긴 것이고 실제 응답으로 확인하지 못했다. 그래서
//  - 있어야 할 칸(이름)이 없는 응답은 통째로 버린다 (오퍼레이션 이름이 틀려도 200 으로 공고 목록이 오는 일이 있다). 온 칸의 '이름'만 운영자에게 남긴다
//  - 값이 말이 안 되면 그 값만 비운다. 짐작해서 채우지 않는다
import { str, normDt, bidId } from "./normalize.js";

// 이 칸들이 보여야 그 오퍼레이션의 응답으로 본다 (앞 묶음은 모두, 뒤 묶음은 하나 이상)
const FEES = ["npnInsrprm", "mrfnHealthInsrprm", "rtrfundNon", "odsnLngtrmrcprInsrprm", "sftyMngcst", "sftyChckMngcst"];
const SHAPES = {
  basis: [["bidNtceNo", "bssamt"], ["bssamtOpenDt", "rsrvtnPrceRngBgnRate", "rsrvtnPrceRngEndRate"]],
  aval: [["bidNtceNo", "bidPrceCalclAYn"], [...FEES, "qltyMngcst"]],
};
/** 이 묶음(basis | aval)의 응답이 맞는지: 행 가운데 하나라도 필요한 칸을 갖췄으면 참 */
export function shapeOk(family, items) {
  const [all, any] = SHAPES[family];
  return (items || []).some((it) => it && all.every((k) => k in it) && any.some((k) => k in it));
}

/** 금액 글자 → 원(정수). 소수는 올린다: 기초금액·A값을 낮춰 적으면 하한가가 실제보다 낮게 나온다. 읽을 수 없거나 음수·너무 큰 값이면 null */
export function wonUp(v) {
  const m = /^(\d{1,14})(?:\.(\d+))?$/.exec(String(v ?? "").replace(/[,\s원]/g, ""));
  if (!m) return null;
  const n = Number(m[1]) + (m[2] && /[1-9]/.test(m[2]) ? 1 : 0);
  return n <= 1e13 ? n : null;
}

/** 예비가격 범위 → { lo, hi } (기초금액 대비 %, 예: -3, 3) 또는 null.
 *  "-3"/"+3" 과 "97"/"103" 두 가지 적는 법을 받는다. 0 을 사이에 두지 않거나 ±10 을 넘으면 뜻을 알 수 없으므로 null.
 *  계산 단위(0.01%)보다 잘면 바깥쪽으로 넓힌다 */
export function rangeOf(bgn, end) {
  const p = (v) => { const s = String(v ?? "").replace(/[\s,%]/g, "").replace(/[−–]/g, "-"); return /^[+-]?\d{1,3}(\.\d{1,8})?$/.test(s) ? Number(s) : null; };
  let a = p(bgn), b = p(end);
  if (a == null || b == null) return null;
  if (a >= 90 && a <= 110 && b >= 90 && b <= 110) { a -= 100; b -= 100; }
  const lo = Math.min(a, b), hi = Math.max(a, b);
  if (!(lo >= -10 && lo <= 0 && hi >= 0 && hi <= 10 && lo < hi)) return null;
  const r6 = (x) => Math.round(x * 1e6) / 1e4; // 0.01% 단위 (부동소수 찌꺼기를 먼저 없앤다)
  return { lo: Math.floor(r6(lo)) / 100 || 0, hi: Math.ceil(r6(hi)) / 100 || 0 };
}

// 범위 글자는 몇 가지뿐이라 한 번 읽은 것은 기억한다 (크론 한 번의 CPU 몫이 작다). 이상한 값이 쏟아져도 커지지 않게 200개까지만
const ranges = new Map();
function rangeMemo(a, b) {
  const k = `${String(a ?? "").slice(0, 20)}|${String(b ?? "").slice(0, 20)}`;
  if (!ranges.has(k)) { if (ranges.size >= 200) ranges.clear(); ranges.set(k, rangeOf(a, b)); }
  return ranges.get(k);
}
const keyOf = (it) => { const no = str(it?.bidNtceNo, 40); return /^[A-Za-z0-9-]{5,40}$/.test(no) ? bidId(no, it?.bidNtceOrd) : ""; };
const clsOf = (it) => str(it?.bidClsfcNo, 10) || "0";

/** 기초금액 한 행 → { id, cls, amt, open, lo, hi } 또는 null (번호나 금액이 없거나 이상함) */
export function basisOf(it) {
  const id = keyOf(it), amt = wonUp(it?.bssamt);
  if (!id || !amt) return null;
  const r = rangeMemo(it?.rsrvtnPrceRngBgnRate, it?.rsrvtnPrceRngEndRate);
  return { id, cls: clsOf(it), amt, open: normDt(it?.bssamtOpenDt) || null, lo: r ? r.lo : null, hi: r ? r.hi : null };
}

/** 입찰가격산식 A 한 행 → { id, cls, yn, a } 또는 null. a 는 원 단위 합계: 적용(Y)인데 금액을 하나라도 읽지 못했거나 합이 0 이면 null (모른다) */
export function avalOf(it) {
  const id = keyOf(it), yn = String(it?.bidPrceCalclAYn ?? "").trim().toUpperCase();
  if (!id || (yn !== "Y" && yn !== "N")) return null;
  if (yn === "N") return { id, cls: clsOf(it), yn, a: null };
  let sum = 0;
  const add = (v) => { const s = String(v ?? "").trim(); if (!s) return; const n = wonUp(s); if (n == null) sum = NaN; else sum += n; };
  for (const k of FEES) add(it[k]);
  // 품질관리비는 A값 대상으로 표시된 때만 더한다. 금액은 있는데 표시가 없으면 넣어야 할지 알 수 없다
  const q = String(it.qltyMngcstAObjYn ?? "").trim().toUpperCase();
  if (q === "Y") add(it.qltyMngcst);
  else if (q !== "N" && wonUp(it.qltyMngcst) !== 0 && String(it.qltyMngcst ?? "").trim() !== "") sum = NaN;
  return { id, cls: clsOf(it), yn, a: sum > 0 && sum <= 1e13 ? sum : null };
}

// 공고 하나에 분류(bidClsfcNo)가 여럿이면 분류마다 금액이 다를 수 있다. 같은 분류가 두 번 오면 나중 것만 남긴다
function byBid(rows, later) {
  const out = new Map();
  for (const r of rows) {
    if (!r) continue;
    if (!out.has(r.id)) out.set(r.id, new Map());
    const m = out.get(r.id), old = m.get(r.cls);
    if (!old || later(r, old)) m.set(r.cls, r);
  }
  return out;
}
/** 기초금액 행들 → [[id, 금액, 공개일시, lo, hi, 분류]] 공고마다 하나. 분류마다 금액이 다르면 금액·범위를 비운다 (하나를 골라 적으면 틀린 값이 된다).
 *  분류: 한 분류만 왔으면 그 번호, 여럿이면 "*" */
export function mergeBasis(rows) {
  return [...byBid(rows, (a, b) => (a.open || "") >= (b.open || ""))].map(([id, m]) => {
    const l = [...m.values()], open = l.map((x) => x.open || "").sort().pop() || null;
    if (l.some((x) => x.amt !== l[0].amt)) return [id, null, open, null, null, "*"];
    const same = l.every((x) => x.lo === l[0].lo && x.hi === l[0].hi);
    return [id, l[0].amt, open, same ? l[0].lo : null, same ? l[0].hi : null, l.length > 1 ? "*" : l[0].cls];
  });
}
/** 공고 행이 아직 없어 남겨 둔 것(old)과 이번에 온 것(x)을 합친다. 같은 분류면 새것, 다른 분류면 위와 같은 규칙 (금액이 다르면 비움) */
export function mixBasis(old, x) {
  if (old[5] == null || x[5] == null || old[5] === x[5]) return x;
  const open = [old[2] || "", x[2] || ""].sort().pop() || null;
  if (old[1] !== x[1]) return [x[0], null, open, null, null, "*"];
  const same = old[3] === x[3] && old[4] === x[4];
  return [x[0], x[1], open, same ? x[3] : null, same ? x[4] : null, "*"];
}
/** A값 행들 → [[id, yn, 금액]]. 분류마다 다르면 '적용하지만 금액을 모름'(Y, null) */
export function mergeAval(rows) {
  return [...byBid(rows, () => true)].map(([id, m]) => {
    const l = [...m.values()];
    return l.every((x) => x.yn === l[0].yn && x.a === l[0].a) ? [id, l[0].yn, l[0].a] : [id, "Y", null];
  });
}

// ---------------------------------------------------------------- 저장 (있는 공고 행만 고친다)
// - 공고를 새로 만들지 않고 first_seen·updated_at 을 건드리지 않는다 → 새 공고 알림이 다시 나가지 않는다
// - 값이 그대로인 행은 쓰지 않는다 (D1 하루 쓰기 한도)
// - bss_at 은 처음 본 시각이라 한 번만 적는다. 분류마다 금액이 다르다고 적힌 공고(bss_at 있음, bssamt NULL)는 뒤에 한 분류만 와도 채우지 않는다
// - bss_cls 는 적어 둔 금액이 어느 분류의 것인지다. 분류마다 다른 시각에 등록되면 따로 들어오므로, 다른 분류의 다른 금액이 오면 바꿔 적지 않고
//   '분류마다 다름'(금액 NULL)으로 둔다 → '기초금액 변경' 메일이 잘못 나가지 않는다. 금액이 같으면 "*"(여러 분류)로 적는다. 예전 행의 NULL 은 '모름'이라 같은 분류로 본다
const PICK = (cols) => `(SELECT ${cols.map((c, i) => `json_extract(value, '$[${i}]') AS ${c}`).join(", ")} FROM json_each(?1)) AS j`;
const OTHER = "(bids.bssamt IS NOT NULL AND bids.bss_cls IS NOT NULL AND j.cls IS NOT NULL AND bids.bss_cls <> j.cls)"; // 적어 둔 것과 다른 분류
const SAME = "(bids.bssamt IS j.amt AND bids.rng_lo IS j.lo AND bids.rng_hi IS j.hi)";
const NEXT = {
  bssamt: `CASE WHEN ${OTHER} AND bids.bssamt IS NOT j.amt THEN NULL ELSE j.amt END`,
  bss_open_dt: `CASE WHEN ${OTHER} AND COALESCE(bids.bss_open_dt, '') > COALESCE(j.open, '') THEN bids.bss_open_dt ELSE j.open END`,
  rng_lo: `CASE WHEN ${OTHER} AND NOT ${SAME} THEN NULL ELSE j.lo END`,
  rng_hi: `CASE WHEN ${OTHER} AND NOT ${SAME} THEN NULL ELSE j.hi END`,
  bss_cls: `CASE WHEN ${OTHER} THEN '*' ELSE COALESCE(j.cls, bids.bss_cls) END`,
};
/** ?1 = JSON [[id, 금액, 공개일시, lo, hi, 분류]], ?2 = 지금(ISO) */
export const BASIS_SQL = `UPDATE bids SET ${Object.entries(NEXT).map(([c, x]) => `${c} = ${x}`).join(", ")}, bss_at = COALESCE(bids.bss_at, ?2)
  FROM ${PICK(["id", "amt", "open", "lo", "hi", "cls"])}
  WHERE bids.id = j.id AND (bids.bss_at IS NULL OR (bids.bssamt IS NOT NULL
    AND (${Object.entries(NEXT).map(([c, x]) => `bids.${c} IS NOT (${x})`).join(" OR ")})))`;
/** ?1 = JSON [[id, yn, 금액]] */
export const AVAL_SQL = `UPDATE bids SET a_yn = j.yn, a_amt = j.a FROM ${PICK(["id", "yn", "a"])}
  WHERE bids.id = j.id AND (bids.a_yn IS NOT j.yn OR bids.a_amt IS NOT j.a)`;
/** ?1 = BASIS_SQL 과 같은 JSON → 아직 공고 행이 없는 id */
export const MISSING_SQL = `SELECT j.id FROM ${PICK(["id"])} WHERE NOT EXISTS (SELECT 1 FROM bids b WHERE b.id = j.id)`;
