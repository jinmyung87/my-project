// [출시 4] 투찰 하한가 범위 계산기 (참고용) 와 낙찰방법별 한 줄 규칙
//   /tools/bid-calc            누구나, 색인 가능. ?bid=<공고 id> 면 그 공고에 적힌 낙찰하한율·낙찰방법을 채운다
//   공고 상세(/bid/<id>)의 calcBox(b)  같은 폼. 화면 스크립트(/calc.js)가 서버 호출 없이 계산하고, 스크립트가 없으면 위 주소로 GET 한다
// 계산식 (ops 조사 기준):
//   예정가격 범위 = 기초금액 × (1 + 예비가격 범위 시작) ~ 기초금액 × (1 + 예비가격 범위 끝)
//   하한가        = 예정가격 × 낙찰하한율                       (원 미만 올림: 하한 '이상'이어야 하므로)
//   A값을 넣으면  = (예정가격 − A값) × 낙찰하한율 + A값          (원 미만 올림)
// 확인된 것: 예비가격 범위 ±2%(국가계약 공사) / ±3%(지방계약법 적용 공사) — 조달청 시설공사 계약업무 처리규정 제9조.
// 확인하지 못한 것: 물품·용역의 예비가격 범위, A값 식이 모든 공고문의 식과 같은지(제19조의3 문구에서 옮긴 형태).
//   → 범위에 기본값을 두지 않고 쓰는 사람이 고르게 하며, A값은 선택 입력이고 넣지 않은 값도 함께 보여 준다.
// 입력값은 DB 에 쓰지 않는다. 사정률·낙찰가를 짐작하는 기능이 아니다.
// [기초금액] 공고 행에 나라장터의 기초금액(bssamt)이 있으면 기초금액·범위·하한율·A값을 채우고 결과까지 서버가 그려 보낸다 (고칠 수 있다).
//   A값은 '적용(Y)'으로 등록된 공고에서만 채운다. 하나라도 모르면 그 칸은 비워 두고 예전처럼 묻는다. 추정가격은 기초금액으로 쓰지 않는다.
//   사정률 표: 예정가격이 범위 안의 어느 자리에 정해지면 그때 낙찰하한율로 계산한 가장 낮은 금액이 얼마인지. 어디로 정해질지는 추첨이라 말하지 않는다.
// 계산식은 calc-core.js 에 있다 (메일·서류함·브라우저가 같은 식을 쓴다).
import { esc, awardGroup, AWARD_LABEL, AWARD_SLUG } from "../util.js";
import { floorRange, calcRead, calcView, rateTable, rateOf, amount, basisOfBid, basisRaw, netCostApplies, NET_COST_NOTE } from "./calc-core.js";
import { html } from "../http.js";
import { page, head } from "../feature-pages.js";
export { floorRange, calcRead, calcView, rateTable };

export const CALC_NOTE = "참고용입니다. 실제 하한은 개찰 때 정해지는 예정가격 기준이며 공고문이 우선합니다. 넣은 값은 저장하지 않습니다.";
const RANGE_NOTE = "±2%와 ±3%는 공사 기준입니다(조달청 시설공사 계약업무 처리규정 제9조: 국가계약 ±2%, 지방계약법 적용 공사 ±3%). 물품·용역은 기관마다 다를 수 있어 확인하지 못했습니다. 공고문이나 나라장터의 기초금액 화면에 적힌 범위를 고르세요.";
const A_NOTE = "공고문이 A값(국민연금·건강보험·퇴직공제부금비·노인장기요양보험·산업안전보건관리비·안전관리비·품질관리비)을 빼고 비교한다고 적은 공사에서만 넣으세요. 넣으면 (예정가격 − A값) × 낙찰하한율 + A값으로 계산합니다. 이 식은 조달청 시설공사 계약업무 처리규정 제19조의3(2026-01-30 시행) 문구를 옮긴 것이므로 공고문의 식과 같은지 확인하세요.";

const RULES = {
  quote: "예정가격 이하이면서 낙찰하한율 이상으로 낸 견적 가운데 가장 낮은 금액을 낸 곳이 계약 상대자가 됩니다. 예정가격은 개찰 때 정해집니다.",
  low: "예정가격 이하이면서 낙찰하한율 이상으로 낸 곳 가운데 가장 낮은 금액을 낸 곳이 낙찰됩니다. 예정가격은 개찰 때 정해집니다.",
  qual: "예정가격 이하로 낮게 낸 순서대로 심사해 통과 점수를 넘는 곳이 낙찰됩니다. 낙찰하한율은 가격 말고 다른 항목이 만점일 때의 기준이라, 다른 항목 점수가 깎이면 하한율보다 높게 내야 통과할 수 있습니다.",
  nego: "기술 평가 점수와 가격 평가 점수를 합쳐 협상 순서를 정합니다. 보통 낙찰하한율을 두지 않으며, 가격 점수 계산법은 제안요청서에 있습니다.",
  sidam: "발주기관이 견적을 받아 가격을 협의(시담)해 정합니다. 보통 낙찰하한율을 두지 않습니다.",
  etc: "낙찰자를 정하는 기준은 공고문을 확인하세요.",
};
const pctOf = (v) => { const x = Number(String(v ?? "").trim()); return String(v ?? "").trim() !== "" && x >= 0 && x <= 100 ? String(Math.round(x * 100) / 100) : ""; };

/** 낙찰방법 묶음(awardGroup)별 한 줄 규칙 (글자 그대로, 화면에 넣을 때 esc() 한다). raw 는 공고 원문 일부(기술·가격 비율) */
export function ruleText(group, raw = {}) {
  const g = RULES[group] ? group : "etc";
  let t = `${g === "etc" ? "" : `${AWARD_LABEL[g]}: `}${RULES[g]}`;
  if (g === "nego") {
    const tech = pctOf(raw?.techAbltEvlRt), price = pctOf(raw?.bidPrceEvlRt);
    if (tech && price && Number(tech) + Number(price) > 0) t += ` 이 공고에 적힌 비율은 기술 ${tech} : 가격 ${price}입니다.`;
  }
  return t;
}
/** 하한가 계산이 뜻이 있는 공고인가: 하한율이 적혀 있거나, 하한율을 쓰는 낙찰방법일 때 */
export const calcApplies = (b) => !!rateOf(b) || ["quote", "low", "qual"].includes(awardGroup(b?.award_method));

export const CALC_CSS = `
.calc .ranges{display:grid;gap:0}
.calc .ranges .ck{margin:0}
.calc .ranges input[type=text]{width:5em;display:inline-block;min-height:36px;padding:4px 8px}
.calc-out{margin:16px 0 0}
.calc-out table.kv th{width:38%}
.calc-out td{font-variant-numeric:tabular-nums;font-weight:700}
.calc-rule{margin:0 0 4px}
.calc-out .disclaimer{font-size:14px;color:var(--ink-3);margin:12px 0 0}
.calc-out h3{margin:20px 0 4px;font-size:17px}
.calc-sj{width:100%;border-collapse:collapse;margin:8px 0 0}
.calc-out .scroll{overflow-x:auto}
.calc-sj th,.calc-out .calc-sj td{padding:6px 8px;border-bottom:1px solid var(--rule);text-align:right;font-variant-numeric:tabular-nums}
.calc-sj thead th{font-size:14px;color:var(--ink-3)}
.calc-sj th:first-child{text-align:left}
.calc-out .calc-sj td{font-weight:400}.calc-out .calc-sj td:last-child,.calc-sj tr.own th{font-weight:700}
`;

// 사정률 표 아래위의 고정 글. 예정가격이 어디로 정해질지는 추첨이라고 말로 밝힌다
const SJ_NOTE = "사정률은 예정가격 ÷ 기초금액입니다. 아래 표는 예정가격이 그 자리에 정해졌을 때 낙찰하한율로 계산한 가장 낮은 금액입니다. 예정가격이 어디로 정해지는지는 개찰 때 예비가격을 추첨해 정하므로 미리 알 수 없고, 이 표도 어느 줄이 맞을지 알려 주지 않습니다.";
/** 계산 결과. 서버와 /calc.js 가 같은 칸(data-o)을 채운다 */
// net: 공사에만 있는 순공사원가 98% 기준의 안내를 함께 보일지 (공고를 모르면 보인다: 글이 '공사에는'이라고 밝힌다)
const outHtml = (v, err, t = null, net = true) => `<div class="calc-out" id="calc-out" aria-live="polite">
    <p class="notice err" data-o="err"${err ? "" : " hidden"}>${esc(err || "")}</p>
    <div data-o="res"${v ? "" : " hidden"}>
      <table class="kv">
        <tr><th scope="row">예정가격이 정해질 수 있는 범위</th><td data-o="price">${esc(v?.price || "")}</td></tr>
        <tr><th scope="row">투찰 하한가 범위</th><td data-o="floor">${esc(v?.floor || "")}</td></tr>
        <tr data-o="plainrow"${v?.plain ? "" : " hidden"}><th scope="row">A값을 빼지 않고 계산하면</th><td data-o="plain">${esc(v?.plain || "")}</td></tr>
      </table>
      <p class="notice warnbox" data-o="over"${v?.over ? "" : " hidden"}>${esc(v?.over || "")}</p>
      <p class="muted" data-o="basis" style="margin:8px 0 0">${esc(v?.basis || "")}</p>
      <p class="muted" style="margin:4px 0 0">원 미만은 올렸습니다. 예정가격이 범위 안에서 높게 정해질수록 하한가도 높아집니다. 범위의 높은 쪽 금액보다 낮게 내면 예정가격에 따라 하한 미달이 될 수 있습니다. 투찰 금액은 예정가격 이하여야 합니다.</p>
      ${net ? `<p class="notice" id="calc-net">${esc(NET_COST_NOTE)}</p>` : ""}
      <h3>사정률별 하한 금액</h3>
      <p class="muted" style="margin:0">${esc(SJ_NOTE)}</p>
      <p class="notice warnbox" data-o="serr"${t?.err ? "" : " hidden"}>${esc(t?.err || "")}</p>
      <div class="scroll"><table class="calc-sj"><thead><tr><th scope="col">사정률</th><th scope="col">예정가격이 이 금액이면</th><th scope="col">하한 금액</th></tr></thead>
        <tbody data-o="rows">${(t?.rows || []).map((x) => `<tr${x.own ? ' class="own"' : ""}><th scope="row">${esc(x.s)}${x.own ? " (직접 넣은 값)" : ""}</th><td>${esc(x.price)}</td><td>${esc(x.bid)}</td></tr>`).join("")}</tbody></table></div>
      <p class="muted" style="margin:4px 0 0">예정가격은 원 미만을 버리고, 하한 금액은 원 미만을 올렸습니다.</p>
    </div>
    <p class="disclaimer">${esc(CALC_NOTE)}</p>
  </div>`;

/** 글자 값 → { v, t, err }: 서버에서 계산한 결과. 폼의 GET 과 공고 값 자동 채움이 함께 쓴다 */
export function calcRun(raw) {
  const q = calcRead(raw), v = calcView(q, q.ok ? floorRange(q.args) : null);
  return { v, t: v ? rateTable(q, raw.s) : null, err: v ? "" : q.ok ? "계산할 수 없는 값입니다. 금액을 다시 확인해 주세요." : q.err };
}

/** 나라장터에 등록된 기초금액 한 줄 (없으면 ""). 자료가 없을 때는 아무 말도 하지 않는다 */
export function basisFact(b) {
  const x = basisOfBid(b);
  if (!x) return "";
  if (x.multi) return `<p class="notice" id="basis-fact">나라장터에 기초금액이 등록되어 있지만 분류마다 금액이 달라 채우지 않았습니다. 나라장터 원문에서 해당 분류의 기초금액을 확인하세요.</p>`;
  const a = x.a ? ` · A값 ${amount(x.a)}` : x.aYn === "N" ? " · A값 적용하지 않음" : "";
  return `<p class="notice" id="basis-fact">나라장터에 등록된 기초금액 <b>${esc(amount(x.amt))}</b>${x.open ? ` · 공개일시 ${esc(x.open)}` : ""}${x.rangeText ? ` · 예비가격 범위 ${esc(x.rangeText)}` : ""}${esc(a)}. 자동으로 옮긴 값이므로 공고문과 다르면 공고문이 우선합니다.${
    x.aMissing ? "<br><b>이 공고는 A값을 적용한다고 등록되어 있지만 금액을 읽지 못했습니다.</b> 공고문에서 A값을 찾아 넣고 계산하세요. 빼고 계산하면 하한가가 실제보다 낮게 나옵니다."
    : b.kind === "공사" && !x.aYn ? "<br>이 공고가 A값을 적용하는지는 아직 확인하지 못했습니다. 공고문이 A값을 적었다면 꼭 넣으세요. 빼고 계산하면 하한가가 실제보다 낮게 나옵니다." : ""}</p>`;
}

/** 계산 폼 + 결과 칸. b 가 있으면 그 공고의 하한율(과 등록된 범위)을 채운다. raw = 폼에 다시 채울 글자 값, v/t/err = 서버에서 계산한 결과 */
export function calcForm(b, { raw = {}, v = null, t = null, err = "" } = {}) {
  const fixed = rateOf(b), known = basisOfBid(b);
  const val = (k) => esc(String(raw[k] ?? "").slice(0, 40));
  const own = known?.range || "", rng = ["2", "3", "c"].includes(raw.range) || (own && raw.range === own) ? raw.range : "";
  return `<form class="calc" method="get" action="/tools/bid-calc" data-calc>
    ${b?.id ? `<input type="hidden" name="bid" value="${esc(b.id)}">` : ""}
    <div class="two">
      <div><label for="calc-base">기초금액 <span class="hint">${known?.amt ? "나라장터에 등록된 금액으로 채웠습니다. 공고문과 다르면 고치세요" : "나라장터 공고의 기초금액 화면에서 확인한 금액"}</span></label>
        <span class="unit"><input id="calc-base" name="base" type="text" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="55,000,000" value="${val("base")}" required><span aria-hidden="true">원</span></span></div>
      <div><label for="calc-rate">낙찰하한율 <span class="hint">${fixed ? "이 공고에 적힌 값입니다. 공고문과 다르면 고치세요" : "공고문에 적힌 값"}</span></label>
        <span class="unit"><input id="calc-rate" name="rate" type="text" inputmode="decimal" autocomplete="off" maxlength="7" placeholder="89.745" value="${raw.rate != null && raw.rate !== "" ? val("rate") : esc(fixed)}" required><span aria-hidden="true">%</span></span></div>
    </div>
    <p class="muted" style="margin:6px 0 0">추정가격은 부가세를 뺀 금액이라 기초금액과 다릅니다. 추정가격을 넣으면 실제 하한보다 낮게 나올 수 있습니다.</p>
    <fieldset class="chk"><legend>예비가격 범위 (꼭 고르세요)</legend><div class="ranges">${own ? `
      <label class="ck"><input type="radio" name="range" value="${esc(own)}" ${rng === own ? "checked" : ""} required> ${esc(known.rangeText)} <span class="muted">나라장터에 등록된 이 공고의 범위</span></label>` : ""}
      <label class="ck"><input type="radio" name="range" value="2" ${rng === "2" ? "checked" : ""} required> ±2% <span class="muted">국가계약 공사 기준</span></label>
      <label class="ck"><input type="radio" name="range" value="3" ${rng === "3" ? "checked" : ""}> ±3% <span class="muted">지방계약법 적용 공사 기준</span></label>
      <label class="ck"><input type="radio" name="range" value="c" ${rng === "c" ? "checked" : ""}> 직접 넣기 ± <input type="text" name="rng" inputmode="decimal" autocomplete="off" maxlength="5" aria-label="예비가격 범위 직접 넣기 (%)" placeholder="2.5" value="${val("rng")}"> %</label>
      </div><span class="hint">${esc(RANGE_NOTE)}</span></fieldset>
    <details class="more"${raw.a || known?.aYn === "Y" ? " open" : ""}><summary>공사 A값 넣기 (선택)</summary>
      <label for="calc-a">A값</label>
      <span class="unit"><input id="calc-a" name="a" type="text" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="0" value="${val("a")}"><span aria-hidden="true">원</span></span>
      <span class="hint">${esc(A_NOTE)}</span>
    </details>
    <details class="more"${raw.s ? " open" : ""}><summary>사정률 직접 넣어 보기 (선택)</summary>
      <label for="calc-s">사정률 <span class="hint">예정가격 ÷ 기초금액. 넣으면 아래 사정률 표에 그 줄이 더해집니다</span></label>
      <span class="unit"><input id="calc-s" name="s" type="text" inputmode="decimal" autocomplete="off" maxlength="8" placeholder="99.8765" value="${val("s")}"><span aria-hidden="true">%</span></span>
    </details>
    <p style="margin:16px 0 0"><button class="btn" type="submit">하한가 범위 계산</button></p>
  </form>
  ${outHtml(v, err, t, !b || netCostApplies(b.kind, known?.amt ? (known.amt * (100 + (Number(b.rng_lo) || 0))) / 100 : 0))}`;
}

/** 공고에 등록된 값으로 채운 폼. 기초금액이 없으면 예전처럼 빈 폼, 다 알면 결과까지, 일부만 알면 아는 칸만 채운다 (모르는 칸은 오류로 적지 않고 비워 둔다) */
function autoForm(b) {
  const raw = basisRaw(b);
  if (!raw) return calcForm(b);
  const full = raw.range && raw.rate && !basisOfBid(b).aMissing;
  return calcForm(b, { raw, ...(full ? calcRun(raw) : {}) });
}

/** 공고 상세에 붙이는 카드: 낙찰방법 한 줄 규칙 + (하한율을 쓰는 공고면) 계산 폼. 낙찰방법도 하한율도 없으면 "" */
export function calcBox(b, { open = true } = {}) {
  const method = String(b?.award_method || "").trim();
  if (!method && !rateOf(b)) return "";
  let raw = {};
  try { raw = JSON.parse(b.raw || "{}") || {}; } catch {}
  const g = awardGroup(method);
  const rule = `<p class="calc-rule">${esc(ruleText(g, raw))}</p><p class="muted" style="margin:0">공고에 적힌 낙찰방법${method ? `(${esc(method.slice(0, 60))})` : ""}으로 고른 일반 설명입니다. 공고문이 우선합니다.</p>`;
  const applies = calcApplies(b);
  const link = `/tools/bid-calc?bid=${encodeURIComponent(b.id)}`;
  return `<section class="card" id="calc"><h2>${applies ? "투찰 하한가 범위 계산 (참고용)" : "낙찰자는 이렇게 정해집니다"}</h2>
    ${rule}
 ${applies ? basisFact(b) : ""}
    ${applies ? (open ? autoForm(b) : `<p class="links" style="margin:12px 0 0"><a href="${esc(link)}" rel="nofollow">하한가 범위 계산기 열기</a></p>`) : ""}
  </section>`;
}

const BID_ID = /^[A-Za-z0-9가-힣:_.-]{1,80}$/;

async function toolPage(env, c) {
  const sp = c.url.searchParams;
  const raw = {};
  for (const k of ["base", "range", "rng", "rate", "a", "s"]) { const v = sp.get(k); if (v != null && v !== "") raw[k] = v.slice(0, 40); }
  const tried = "base" in raw || "range" in raw;
  let b = null;
  const bid = sp.get("bid") || "";
  if (BID_ID.test(bid)) {
    try { b = await env.DB.prepare("SELECT id, name, kind, award_method, lwlt_rate, raw, bssamt, bss_open_dt, rng_lo, rng_hi, a_amt, a_yn, bss_at FROM bids WHERE id=?").bind(bid).first(); } catch {}
  }
  // 폼을 보낸 것이 아니라 공고에서 막 넘어온 주소(?bid=…)면 등록된 기초금액으로 채워 바로 계산해 둔다
  const res = tried ? calcRun({ ...raw, rate: raw.rate ?? (b ? rateOf(b) : "") }) : null;
  let bidRaw = {};
  try { bidRaw = JSON.parse(b?.raw || "{}") || {}; } catch {}
  const g = b ? awardGroup(b.award_method) : "";
  const forBid = b ? `<p class="notice"><a href="/bid/${encodeURIComponent(b.id)}">${esc(String(b.name || "").slice(0, 80))}</a> 공고의 값으로 채웠습니다.${rateOf(b) ? ` 공고에 적힌 낙찰하한율 ${esc(rateOf(b))}%.` : " 이 공고에는 낙찰하한율이 적혀 있지 않습니다."}${b.award_method ? ` ${esc(ruleText(g, bidRaw))}` : ""}</p>${basisFact(b)}` : "";
  const body = `${head("투찰 하한가 범위 계산기", "기초금액과 공고에 적힌 낙찰하한율을 넣으면, 예정가격이 정해질 수 있는 범위에서 투찰 하한가가 얼마부터 얼마까지인지 원 단위로 계산합니다. 로그인 없이 쓸 수 있고 참고용입니다.", '<a href="/">공고 검색</a> › <span>하한가 범위 계산기</span>')}
  <section class="card" id="calc"><h2>계산하기</h2>
    ${forBid}
    ${res ? calcForm(b, { raw, ...res }) : autoForm(b)}
  </section>
  <section class="card"><h2>어떻게 계산하나요</h2>
    <table class="kv">
      <tr><th scope="row">예정가격 범위</th><td>기초금액 × (1 − 예비가격 범위) ~ 기초금액 × (1 + 예비가격 범위)</td></tr>
      <tr><th scope="row">하한가</th><td>예정가격 × 낙찰하한율 (원 미만 올림)</td></tr>
      <tr><th scope="row">A값을 넣으면</th><td>(예정가격 − A값) × 낙찰하한율 + A값 (원 미만 올림)</td></tr>
      <tr><th scope="row">사정률별 하한 금액</th><td>예정가격 자리에 기초금액 × 사정률을 넣어 같은 식으로 계산</td></tr>
    </table>
    <p>예정가격은 개찰 때 여러 예비가격 가운데 뽑힌 값의 평균으로 정해지므로 미리 알 수 없습니다. 그래서 하한가를 한 금액이 아니라 범위로 보여 드립니다. 예정가격이 어디로 정해질지는 계산하지 않습니다.</p>
    <p class="muted">${esc(RANGE_NOTE)}</p>
    <p class="muted">A값: ${esc(A_NOTE)}</p>
    <p class="muted">낙찰하한율은 계약 종류·금액·공고 시기에 따라 다르고 최근 여러 번 바뀌었습니다. 이 계산기는 기준표를 쓰지 않고 넣은 값 그대로 계산하므로, 반드시 해당 공고문에 적힌 값을 넣으세요.</p>
  </section>
  <section class="card"><h2>낙찰방법별 한 줄 규칙</h2>
    <ul class="feed">${["quote", "low", "qual", "nego", "sidam"].map((k) => `<li><a href="/m/${encodeURIComponent(AWARD_SLUG[k])}">${esc(AWARD_LABEL[k])}</a> ${esc(RULES[k])}</li>`).join("")}</ul>
    <p class="disclaimer">공고에 적힌 낙찰방법 이름으로 나눈 일반 설명입니다. 낙찰자를 정하는 기준은 공고문이 우선합니다.</p>
  </section>`;
  const hasQuery = [...sp.keys()].length > 0;
  return html(page(env, {
    title: "투찰 하한가 범위 계산기 (기초금액 × 낙찰하한율)",
    desc: "기초금액, 예비가격 범위(±2%·±3%), 공고에 적힌 낙찰하한율로 투찰 하한가의 범위를 원 단위로 계산합니다. 공사 A값 식 포함. 로그인 없이 쓰는 참고용 계산기입니다.",
    body, canonical: hasQuery ? "" : "/tools/bid-calc", noindex: hasQuery, extraCss: CALC_CSS, scripts: ["/calc.js"],
  }), 200, tried ? { "cache-control": "no-store" } : {});
}

export async function handle(req, env, c) {
  if (c.p === "/tools/bid-calc" && c.m === "GET") return toolPage(env, c);
  return null;
}
