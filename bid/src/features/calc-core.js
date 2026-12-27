// [출시 4 · 기초금액] 투찰 하한가 계산의 순수 함수 모음. 화면(bidcalc.js), 메일(alerts.js), 서류함(saved.js), 브라우저(/calc.js)가 같은 식을 쓴다.
// 아무것도 import 하지 않는다 (alerts.js 가 화면 모듈을 거치지 않고 쓸 수 있게).
// floorRange · calcRead · calcView · rateTable 은 /calc.js 에 글자 그대로 실린다(src/client/calc-js.js).
//   그래서 네 함수는 바깥 이름을 쓰지 않고, 서로도 부르지 않으며, 안에서 이름 붙은 함수를 만들지 않는다.

/** 순수 계산. base·a 는 원(정수), lo·hi·rate 는 %(예: -2, 2, 89.745). 잘못된 값이면 null.
 *  소수 오차가 없도록 정수(BigInt)로만 계산한다: 범위는 0.01% 단위, 하한율은 0.001% 단위 */
export function floorRange(o) {
  const base = Number(o && o.base), lo = Number(o && o.lo), hi = Number(o && o.hi), rate = Number(o && o.rate), a = Number((o && o.a) || 0);
  if (!Number.isSafeInteger(base) || base < 1 || base > 1e13) return null;
  if (!Number.isSafeInteger(a) || a < 0) return null;
  if (!(lo >= -10 && hi <= 10 && lo <= hi)) return null;
  if (!(rate > 0 && rate <= 100)) return null;
  const B = BigInt;
  const rm = B(Math.round(rate * 1000));
  if (rm < 1n) return null;
  const den = 1000000000n; // 10000(범위) × 100000(하한율)
  const n0 = B(base) * B(10000 + Math.round(lo * 100));
  const n1 = B(base) * B(10000 + Math.round(hi * 100));
  const a4 = B(a) * 10000n;
  if (a > 0 && n0 <= a4) return null; // A값이 예정가격 최저값 이상이면 계산할 수 없다
  return {
    a,
    priceLo: Number(n0 / 10000n),
    priceHi: Number((n1 + 9999n) / 10000n),
    floorLo: Number(((n0 - a4) * rm + den - 1n) / den) + a,
    floorHi: Number(((n1 - a4) * rm + den - 1n) / den) + a,
    plainLo: Number((n0 * rm + den - 1n) / den),
    plainHi: Number((n1 * rm + den - 1n) / den),
  };
}

/** 폼 글자 값 → { ok:true, args:{base,lo,hi,rate,a}, pm } 또는 { ok:false, err } */
export function calcRead(raw) {
  const s = {};
  for (const k of ["base", "range", "rng", "rate", "a"]) s[k] = String((raw && raw[k]) == null ? "" : raw[k]).trim().slice(0, 40);
  const baseT = s.base.replace(/[,\s원]/g, ""), aT = s.a.replace(/[,\s원]/g, "");
  if (!baseT) return { ok: false, err: "기초금액을 넣어 주세요." };
  if (!/^[0-9]{1,14}$/.test(baseT) || Number(baseT) < 1 || Number(baseT) > 1e13) return { ok: false, err: "기초금액은 원 단위 숫자로 넣어 주세요. 예: 55,000,000" };
  let pm = 0, lo = null, hi = null;
  if (s.range === "2" || s.range === "3") pm = Number(s.range);
  else if (s.range.slice(0, 2) === "n:") {
    // 공고에 등록된 범위 "n:-3:3" (낮은 쪽과 높은 쪽이 다를 수 있다)
    const m = /^n:(-?[0-9]{1,2}(?:\.[0-9]{1,2})?):([0-9]{1,2}(?:\.[0-9]{1,2})?)$/.exec(s.range);
    lo = m ? Number(m[1]) : 1; hi = m ? Number(m[2]) : 0;
    if (!(lo <= 0 && lo >= -10 && hi >= 0 && hi <= 10)) return { ok: false, err: "예비가격 범위를 다시 골라 주세요." };
    pm = -lo === hi ? hi : null;
  } else if (s.range === "c") {
    if (!/^[0-9]{1,2}(\.[0-9]{1,2})?$/.test(s.rng) || Number(s.rng) > 5) return { ok: false, err: "예비가격 범위는 0에서 5 사이 숫자로 넣어 주세요. 예: 2.5" };
    pm = Number(s.rng);
  } else return { ok: false, err: "예비가격 범위를 골라 주세요. 공고문이나 나라장터의 기초금액 화면에 적혀 있습니다." };
  if (!s.rate) return { ok: false, err: "낙찰하한율을 넣어 주세요. 공고문에 적힌 값입니다." };
  if (!/^[0-9]{1,3}(\.[0-9]{1,3})?$/.test(s.rate) || !(Number(s.rate) > 0 && Number(s.rate) <= 100)) return { ok: false, err: "낙찰하한율은 0보다 크고 100 이하인 숫자로 넣어 주세요. 예: 89.745" };
  if (aT && !/^[0-9]{1,14}$/.test(aT)) return { ok: false, err: "A값은 원 단위 숫자로 넣어 주세요." };
  if (lo == null) { lo = -pm; hi = pm; }
  const a = aT ? Number(aT) : 0;
  if (a > 0 && a * 100 >= Number(baseT) * (100 + lo)) return { ok: false, err: "A값이 예정가격보다 크거나 같습니다. 금액을 다시 확인해 주세요." };
  return { ok: true, pm, args: { base: Number(baseT), lo, hi, rate: Number(s.rate), a } };
}

/** 계산 결과를 화면 글자로 → { price, floor, plain, basis, over }. plain 은 A값을 넣었을 때만 채운다.
 *  over: 하한가 범위의 높은 쪽이 예정가격 범위의 낮은 쪽보다 클 때의 경고 글 (아니면 "") */
export function calcView(q, r) {
  if (!q || !q.ok || !r) return null;
  const w = [r.priceLo, r.priceHi, r.floorLo, r.floorHi, r.plainLo, r.plainHi, q.args.base, r.a];
  for (let i = 0; i < w.length; i++) w[i] = Number(w[i]).toLocaleString("ko-KR") + "원";
  const same = q.pm === 0;
  return {
    price: same ? w[0] : w[0] + " ~ " + w[1],
    floor: same ? w[2] : w[2] + " ~ " + w[3],
    plain: r.a > 0 ? (same ? w[4] : w[4] + " ~ " + w[5]) : "",
    basis: "계산에 쓴 값: 기초금액 " + w[6] + " · 예비가격 범위 " + (q.pm == null ? q.args.lo + "% ~ +" + q.args.hi : "±" + q.pm) + "% · 낙찰하한율 " + q.args.rate + "%" + (r.a > 0 ? " · A값 " + w[7] : ""),
    over: r.floorHi > r.priceLo ? "하한가 범위의 높은 쪽(" + w[3] + ")이 예정가격 범위의 낮은 쪽(" + w[0] + ")보다 큽니다. 예정가격을 넘는 금액은 낙찰되지 않으므로, 높은 쪽 금액에 맞춰 내면 예정가격이 낮게 정해졌을 때 예정가격 초과가 될 수 있습니다." : "",
  };
}

/** 사정률(예정가격 ÷ 기초금액)별 최저 투찰 금액 = ceil((기초금액 × 사정률 − A) × 하한율 + A). 예정가격이 '그 자리에 정해졌을 때'의 값이다.
 *  q = calcRead 결과, own = 직접 넣은 사정률 글자(%, 소수 넷째 자리까지, 선택)
 *  → { rows: [{ s, price, bid, own }] (모두 화면 글자), err: 직접 넣은 값을 쓰지 못한 까닭 } 또는 null */
export function rateTable(q, own) {
  if (!q || !q.ok) return null;
  const B = BigInt, g = q.args;
  // 사정률은 0.0001% 단위 정수로 센다 (100% = 1000000)
  const lo = 1000000 + Math.round(g.lo * 100) * 100, hi = 1000000 + Math.round(g.hi * 100) * 100, step = hi - lo > 100000 ? 10000 : 5000;
  const at = new Set([lo, hi, 1000000]);
  for (let x = Math.ceil(lo / step) * step; x <= hi; x += step) at.add(x);
  const t = String(own == null ? "" : own).replace(/[\s%]/g, "").slice(0, 20);
  let mine = 0, err = "";
  if (t) {
    mine = /^[0-9]{1,3}(\.[0-9]{1,4})?$/.test(t) ? Math.round(Number(t) * 10000) : 0;
    if (!(mine >= lo && mine <= hi)) { mine = 0; err = "사정률은 " + lo / 10000 + "에서 " + hi / 10000 + " 사이 숫자로 넣어 주세요 (소수 넷째 자리까지). 예: 99.8765"; }
    else at.add(mine);
  }
  const rm = B(Math.round(g.rate * 1000)), a = B(g.a), den = 100000000000n, rows = [];
  for (const x of [...at].sort((m, n) => m - n)) {
    const p = B(g.base) * B(x), net = p - a * 1000000n; // 예정가격 × 1000000
    if (net <= 0n || rm < 1n) continue;
    rows.push({ s: x / 10000 + "%", price: Number(p / 1000000n).toLocaleString("ko-KR") + "원", bid: (Number((net * rm + den - 1n) / den) + g.a).toLocaleString("ko-KR") + "원", own: x === mine });
  }
  return { rows, err };
}

// ---------------------------------------------------------------- 공고 행(bids)의 기초금액 쓰기 (서버에서만)
const intOf = (v) => { const n = Number(v); return v != null && Number.isSafeInteger(n) && n > 0 && n <= 1e13 ? n : 0; };
export const amount = (n) => `${Number(n).toLocaleString("ko-KR")}원`;
// 공사에는 낙찰하한율 말고도 가격 기준이 하나 더 있다: 예정가격 100억원 미만 공사는 순공사원가의 98% 보다 낮게 내면 낙찰자가 될 수 없다.
// 순공사원가는 우리가 받는 공고 자료에 없어 계산하지 못한다 → 계산기·메일·서류함·장부에서 '계산하지 않았다'고 밝힌다
export const NET_COST_NOTE = "예정가격 100억원 미만 공사에는 낙찰하한율 말고도 순공사원가(재료비·노무비·경비와 그 부가가치세)의 98% 기준이 있습니다. 이 기준이 더 높으면 하한율로 계산한 금액으로는 낙찰되지 않습니다. 순공사원가는 공고 자료에 없어 계산하지 않았으니 공고문에서 확인하세요.";
/** 위 기준을 알려야 하는 공고인가: 공사이고, 예정가격(아직 모르면 기초금액 범위의 낮은 쪽)이 100억원 미만이거나 금액을 모를 때 */
export const netCostApplies = (kind, price) => kind === "공사" && !(Number(price) >= 1e10);
/** 공고에 적힌 낙찰하한율 글자 ("89.745") 또는 "" */
export const rateOf = (b) => { const r = Number(b?.lwlt_rate); return r > 0 && r <= 100 ? String(Math.round(r * 1000) / 1000) : ""; };
/** 공고 행 → { amt, multi, open, range, a, aYn, aMissing }. 기초금액 자료가 없으면 null
 *  multi: 분류마다 금액이 달라 하나로 적지 않은 공고. range: calcRead 가 읽는 "n:-3:3" 또는 "" . aMissing: A값을 적용한다고 되어 있으나 금액을 모름 */
export function basisOfBid(b) {
  const amt = intOf(b?.bssamt);
  if (!amt) return b?.bss_at ? { amt: 0, multi: true, open: String(b.bss_open_dt || "").slice(0, 16), range: "", rangeText: "", a: 0, aYn: "", aMissing: false } : null;
  const lo = Number(b.rng_lo), hi = Number(b.rng_hi), ok = b.rng_lo != null && b.rng_hi != null && lo >= -10 && lo <= 0 && hi >= 0 && hi <= 10 && lo < hi;
  const aYn = b.a_yn === "Y" || b.a_yn === "N" ? b.a_yn : "", a = aYn === "Y" ? intOf(b.a_amt) : 0;
  return { amt, multi: false, open: String(b.bss_open_dt || "").slice(0, 16), range: ok ? `n:${lo}:${hi}` : "", rangeText: ok ? (-lo === hi ? `±${hi}%` : `${lo}% ~ +${hi}%`) : "", a, aYn, aMissing: aYn === "Y" && !a };
}
/** 폼에 채울 글자 값 (기초금액이 있을 때). 모르는 칸은 비워 둔다: 쓰는 사람이 채운다 */
export function basisRaw(b) {
  const x = basisOfBid(b);
  if (!x || !x.amt) return null;
  return { base: x.amt.toLocaleString("ko-KR"), range: x.range, rate: rateOf(b), a: x.a ? x.a.toLocaleString("ko-KR") : "" };
}
/** 등록된 값만으로 하한가 범위까지 계산할 수 있으면 { q, r }, 하나라도 모르면 null (A값을 적용하는데 금액을 모르는 공고도 null: 빼고 계산하면 하한이 낮게 나온다) */
export function basisCalc(b) {
  const x = basisOfBid(b), raw = basisRaw(b);
  if (!raw || !raw.range || !raw.rate || x.aMissing) return null;
  const q = calcRead(raw), r = q.ok ? floorRange(q.args) : null;
  return r ? { q, r } : null;
}
/** 기초금액 뒤에 붙는 괄호 속 글: 하한가 범위(참고용) 또는 계산하지 않은 까닭. 쓸 말이 없으면 "" */
export function basisExtra(b) {
  const x = basisOfBid(b), c = basisCalc(b);
  if (!x) return "";
  if (!c) return x.aMissing ? "A값을 적용하는 공고인데 금액을 읽지 못해 하한가는 계산하지 않음" : "";
  return `하한가 범위 ${calcView(c.q, c.r).floor}${x.a ? `, A값 ${amount(x.a)} 반영` : b.kind === "공사" && !x.aYn ? ", A값은 확인하지 못해 넣지 않음" : ""}${netCostApplies(b.kind, c.r.priceLo) ? ", 순공사원가 98% 기준은 계산하지 않음" : ""}, 참고용`;
}
/** 서류함 알림이 지금 알려야 할 기초금액인가: 금액이 있고 마지막으로 알린 금액(bss_for)과 다를 때 */
export const basisIsNews = (b, prev) => { const x = basisOfBid(b); return !!(x && x.amt) && String(x.amt) !== String(prev || ""); };
/** 메일의 한 줄. prev: 지난번에 알린 금액(글자). 비어 있으면 '공개', 다르면 '변경'. 기초금액이 없으면 "" */
export function basisLine(b, prev = "") {
  const x = basisOfBid(b);
  if (!x || !x.amt) return "";
  const old = intOf(prev), extra = basisExtra(b);
  return `${old && old !== x.amt ? `기초금액이 변경되었습니다: ${amount(old)} → ${amount(x.amt)}` : `기초금액이 공개되었습니다: ${amount(x.amt)}`}${extra ? ` (${extra})` : ""}`;
}

// ---------------------------------------------------------------- [투찰 장부] 사정률 ↔ 투찰금액, 개찰 뒤 비교 (서버에서만)
// 사정률은 0.0001% 단위 정수로 센다 (100% = 1000000). 식과 올림은 위의 rateTable · floorRange 와 같다.
// (rateTable 은 /calc.js 에 글자 그대로 실려 바깥 함수를 부를 수 없다. 두 식이 같은 값을 내는지는 test/unit/ledger.test.mjs 가 확인한다)
const okCalc = (base, rate, a) => Number.isSafeInteger(base) && base >= 1 && base <= 1e13 && rate > 0 && rate <= 100 && Math.round(rate * 1000) >= 1 && Number.isSafeInteger(a) && a >= 0;
/** 사정률 s(%)로 정한 투찰금액 = ceil((기초금액 × s − A) × 하한율 + A). 계산할 수 없으면 null */
export function amtOfRate({ base, s, rate, a = 0 }) {
  if (!okCalc(base, rate, a) || !(s > 0 && s <= 1000)) return null;
  const B = BigInt, net = B(base) * B(Math.round(s * 10000)) - B(a) * 1000000n, den = 100000000000n;
  return net > 0n ? Number((net * B(Math.round(rate * 1000)) + den - 1n) / den) + a : null;
}
/** 거꾸로: 투찰금액이 하한 이상이 되는 가장 높은 사정률(%, 넷째 자리까지 내림). 예정가격이 이 사정률보다 높게 정해지면 하한 미달이다. 계산할 수 없으면 null */
export function rateOfAmt({ base, amt, rate, a = 0 }) {
  if (!okCalc(base, rate, a) || !Number.isSafeInteger(amt) || amt < 1) return null;
  const B = BigInt, rm = B(Math.round(rate * 1000)), top = (B(amt) - B(a)) * 100000n + B(a) * rm;
  const x = top > 0n ? (top * 1000000n) / (B(base) * rm) : 0n;
  return x > 0n && x <= 10000000n ? Number(x) / 10000 : null;
}
/** 실제 사정률(%) = 예정가격 ÷ 기초금액, 소수 넷째 자리까지 반올림 */
export function realRate(plan, base) {
  if (!Number.isSafeInteger(plan) || plan < 1 || !Number.isSafeInteger(base) || base < 1) return null;
  const B = BigInt;
  return Number((B(plan) * 2000000n + B(base)) / (B(base) * 2n)) / 10000;
}
/** 실제 하한 금액 = ceil((예정가격 − A) × 하한율 + A). floorRange 를 범위 0 으로 쓴다 */
export const realFloor = (plan, rate, a = 0) => floorRange({ base: plan, lo: 0, hi: 0, rate, a })?.floorLo ?? null;
