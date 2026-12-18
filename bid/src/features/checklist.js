// [출시 7] 준비서류·확인사항 목록 ('이 공고에서 챙길 것').
// 재료는 세 가지뿐이다: 첨부 파일의 '이름', 공고에 등록된 항목(qual·raw), 공고에 적힌 낙찰방법 이름.
// 첨부 파일의 내용은 읽지 않는다. 그래서
//   - 이름으로 알아본 것만 '있음'으로 적는다. 목록에 없다고 '그 서류가 없다'고 말하지 않는다.
//   - 이름으로 알 수 없는 첨부는 '분류하지 못한 첨부 N개'로 그대로 보여 준다.
//   - 낙찰방법별 항목은 일반 안내 수준으로만 둔다 (점수·기한 같은 수치를 적지 않는다).
// 항목마다 근거(basis)를 붙인다. 체크 표시는 서류함(saved_bids.checks)에 항목 키 목록(JSON)으로 저장한다.
// classifyAttach · checklistOf · cleanChecks 는 DB·화면을 모르는 순수 함수다.
import { esc, awardGroup, AWARD_LABEL } from "../util.js";

export const BASIS = { attach: "첨부 파일 이름", notice: "공고 등록 항목", method: "낙찰방법 일반" };
export const CHECK_NOTE = "파일 이름과 공고 등록 항목으로 만든 목록이며 공고문이 우선합니다. 참고용입니다. 첨부 파일의 내용은 읽지 않았으므로, 여기에 없는 서류도 공고문에서 요구할 수 있습니다.";

// 첨부 파일 이름 → 종류. 위에서부터 먼저 맞는 것이 그 파일의 대표 종류(꼬리표)다. 띄어쓰기·밑줄은 빼고 본다.
//   [키, 꼬리표, 정규식, 챙길 것]
// 이름에 그 낱말이 있어도 그 서류가 아닌 경우는 뺀다: '사전규격'(공개 의견서 등), '설계변경'(사유서), '공고번호…'·'…공고 사유'.
// 걸러진 이름은 '분류하지 못한 첨부'로 간다 (틀린 꼬리표보다 꼬리표 없음이 낫다)
const KINDS = [
  ["rfp", "제안요청서", /제안요청|제안안내|RFP/i, "제안요청서 읽기 (제안서 작성 기준과 평가 항목)"],
  ["task", "과업지시서", /과업/, "과업지시서(과업내용서) 읽기 (일의 범위와 기간)"],
  ["spec", "규격서·시방서", /(?<!사전)규격|시방|사양서|구매요구/, "규격서·시방서 읽기 (납품·시공 조건)"],
  ["cost", "내역서", /내역|산출|원가계산|단가표/, "내역서(산출내역) 확인. 내역서를 내야 하는 입찰인지는 공고문에서 확인"],
  ["design", "설계서·도면", /설계(?!변경)|도면/, "설계서·도면 확인"],
  ["site", "현장설명 자료", /현장설명|현설/, "현장설명 자료 확인. 참석이 필수인지는 공고문에서 확인"],
  ["jv", "공동수급 서식", /협정|공동수급|공동도급|공동계약/, "공동수급(공동도급) 협정서 서식 확인. 공동으로 참가할 때의 제출 기한은 공고문에서 확인"],
  ["cond", "입찰유의서·계약조건", /유의서|특수조건|일반조건|계약조건|특기사항/, "입찰유의서·계약조건 읽기 (무효 사유, 계약 조건)"],
  ["form", "제출 서식", /서식|양식|별지|서약서|확약서|각서|신청서|견적서|입찰서|위임장/, "제출 서식 확인. 공고가 준 서식 그대로 작성"],
  ["notice", "공고문", /공고(?!번호|사유)/, "공고문 읽기 (참가 자격, 제출 서류, 일정)"],
];
const KIND_LABEL = Object.fromEntries(KINDS.map(([k, label]) => [k, label]));
const squash = (name) => String(name ?? "").normalize("NFC").replace(/[\s_]+/g, "");

/** 파일 이름 하나가 해당하는 종류 전부 (표 순서). 이름으로 알 수 없으면 [] */
export function attachKinds(name) {
  const s = squash(name);
  return s ? KINDS.filter(([, , re]) => re.test(s)).map(([k]) => k) : [];
}
/** 파일 이름 하나의 대표 종류 → { k, label } | null (이름으로 알 수 없을 때) */
export function classifyAttach(name) {
  const k = attachKinds(name)[0];
  return k ? { k, label: KIND_LABEL[k] } : null;
}

// 낙찰방법별 일반 준비물 (공고에 적힌 낙찰방법 이름으로 고른 묶음. src/util.js awardGroup). 수치는 적지 않는다
const METHOD = {
  quote: [["quote1", "투찰(견적) 금액의 부가가치세 포함 여부와 금액 단위 확인"], ["quote2", "계약 때 내는 서류(예: 중소기업확인서)와 기한을 공고문에서 확인"]],
  low: [["low1", "투찰 금액의 부가가치세 포함 여부와 금액 단위 확인"], ["low2", "투찰 금액이 낙찰하한율 아래로 내려가지 않는지 확인"]],
  qual: [["qual1", "투찰 금액의 부가가치세 포함 여부와 금액 단위 확인"], ["qual2", "적격심사 서류와 제출 기한 확인 (개찰 뒤 심사 대상이 되면 기한 안에 내야 합니다)"], ["qual3", "실적·경영상태 등 심사에 쓰는 자료를 미리 준비"]],
  nego: [["nego1", "제안서와 가격제안서의 제출 방법·기한 확인"], ["nego2", "제안 발표(평가) 일정이 있는지 공고문에서 확인"]],
  sidam: [["sidam1", "시담(가격 협의) 일정과 방식을 공고문에서 확인"]],
  etc: [],
};
// 공고 등록 항목(qual 의 예/아니오 값) → 챙길 것. 값이 '예'일 때만 나온다
const QUAL = [
  ["ind", "ind", "업종(면허) 제한이 있는 공고. 나라장터에 해당 업종이 등록되어 있는지 확인"],
  ["prdct", "prdct", "물품분류 제한이 있는 공고. 해당 물품분류번호가 등록되어 있는지 확인"],
  ["mnfct", "mnfct", "제조 조건이 등록된 공고. 제조 등록·직접생산 관련 조건을 공고문에서 확인"],
  ["prtcpt", "prtcpt", "입찰참가 제한이 등록된 공고. 제한 내용을 공고문에서 확인"],
  ["dsgnt", "dsgnt", "지명경쟁으로 등록된 공고. 지명 대상인지 확인"],
  ["arslt", "arslt", "실적 제한이 있는 공고. 실적 기준과 실적증명서 확인"],
  ["pq", "pq", "입찰참가자격 사전심사(PQ) 대상. 신청 서류와 기한 확인"],
  ["tp", "tp", "기술평가(TP) 대상. 신청 서류와 기한 확인"],
  ["jvCorpRgn", "jvcorp", "공동수급체 구성원에 지역 제한이 있는 공고. 구성원 소재지 확인"],
];
// 공고 원문(raw)에 날짜가 등록된 서류 일정. 날짜는 '입찰 일정' 카드에도 나온다
const DATES = [
  ["cmmnSpldmdAgrmntClseDt", "jvdt", "공동수급협정서 제출 마감이 등록된 공고"],
  ["bidWgrnteeRcptClseDt", "grnt", "입찰보증서 접수 마감이 등록된 공고. 보증서 준비"],
  ["dcmtgOprtnDt", "brief", "현장설명회 일정이 등록된 공고. 참석이 필수인지 공고문에서 확인"],
];

const obj = (v) => {
  if (v && typeof v === "object" && !Array.isArray(v)) return v;
  try { const o = JSON.parse(v || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; }
};
const arr = (v) => {
  if (Array.isArray(v)) return v;
  try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
};
const dt = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || "")) ? String(v).slice(5, 16) : "");

/** 첨부 목록(이름) 요약 → { total, kinds:Set, unknown:[이름…] } */
export function attachSummary(attach) {
  const list = arr(attach).filter((a) => a && typeof a === "object").slice(0, 30);
  const kinds = new Set(), unknown = [];
  for (const a of list) {
    const ks = a.k === "std" ? ["notice"] : attachKinds(a.n);
    if (ks.length) ks.forEach((k) => kinds.add(k)); else unknown.push(String(a.n || "첨부 파일").slice(0, 200));
  }
  return { total: list.length, kinds, unknown };
}

/**
 * 공고 한 건의 '챙길 것' 목록.
 *   bid : bids 행 (attach, qual, raw, award_method, regions 를 본다). 문자열(JSON)·객체 모두 받는다
 *   qual: 따로 읽은 qual 이 있으면 그것을 쓴다 (없으면 bid.qual)
 * → [{ k, label, basis }]   k 는 체크 표시를 저장할 때 쓰는 고정 키 (a_ 첨부, q_ 공고 등록 항목, m_ 낙찰방법)
 */
export function checklistOf(bid, qual = null) {
  const out = [];
  const q = obj(qual ?? bid?.qual), raw = obj(bid?.raw);
  const { kinds } = attachSummary(bid?.attach);
  for (const [k, , , label] of KINDS) if (kinds.has(k)) out.push({ k: `a_${k}`, label, basis: BASIS.attach });

  for (const [field, k, label] of QUAL) if (Number(q[field]) === 1) out.push({ k: `q_${k}`, label, basis: BASIS.notice });
  const jvRgn = (Array.isArray(q.jvRgn) ? q.jvRgn : []).map((x) => String(x).slice(0, 40)).filter(Boolean);
  const jvRt = Number(q.jvRt) > 0 && Number(q.jvRt) <= 100 ? Number(q.jvRt) : 0;
  if (jvRgn.length || jvRt || String(raw.rgnDutyJntcontrctYn || "").toUpperCase() === "Y") {
    const tail = [jvRgn.length ? `지역 ${jvRgn.join(", ")}` : "", jvRt ? `의무 비율 ${jvRt}%` : ""].filter(Boolean).join(", ");
    out.push({ k: "q_jvduty", label: `지역의무 공동도급이 등록된 공고${tail ? ` (${tail})` : ""}. 공동수급체 구성과 협정서 제출 기한을 공고문에서 확인`, basis: BASIS.notice });
  }
  const regions = String(bid?.regions || "").trim();
  if (regions && !regions.includes("전국")) out.push({ k: "q_region", label: `참가 가능 지역이 등록된 공고 (${regions.slice(0, 60)}). 소재지 요건 확인`, basis: BASIS.notice });
  for (const [key, k, label] of DATES) {
    const at = dt(raw[key]);
    if (at) out.push({ k: `q_${k}`, label: `${label} (${at})`, basis: BASIS.notice });
  }

  const method = String(bid?.award_method || "").trim();
  if (method) {
    const g = awardGroup(method);
    for (const [k, label] of METHOD[g] || []) out.push({ k: `m_${k}`, label: `${label}`, basis: BASIS.method, group: AWARD_LABEL[g] });
  }
  return out;
}

// 저장할 수 있는 키 전부 (고정). 서류함의 체크 표시는 이 안에서만 받는다
export const CHECK_KEYS = new Set([
  ...KINDS.map(([k]) => `a_${k}`), ...QUAL.map(([, k]) => `q_${k}`), "q_jvduty", "q_region", ...DATES.map(([, k]) => `q_${k}`),
  ...Object.values(METHOD).flat().map(([k]) => `m_${k}`),
]);
/** 받은 체크 값(배열 또는 JSON 문자열) → 알려진 키만, 중복 없이, 정렬해서 */
export function cleanChecks(v) {
  const list = typeof v === "string" ? arr(v) : Array.isArray(v) ? v : [];
  return [...new Set(list.slice(0, 200).map((x) => String(x)).filter((x) => CHECK_KEYS.has(x)))].sort();
}

// ---------------------------------------------------------------- 화면 부품 (값은 모두 esc() 를 거친다)
export const CHECK_CSS = `
.ck-list{list-style:none;margin:8px 0;padding:0}
.ck-list li{padding:6px 0;border-bottom:1px solid var(--rule)}.ck-list li:last-child{border-bottom:0}
.ck-list label{display:flex;gap:8px;align-items:flex-start;font-weight:400;margin:0}
.ck-list input[type=checkbox]{width:auto;min-height:0;margin:5px 0 0;flex:none}
.ck-b{color:var(--ink-3);font-size:14px;white-space:nowrap}
.sv-ck{margin:8px 0 0}.sv-ck summary{cursor:pointer}`;
const basisTag = (i) => `<span class="ck-b">${esc(i.basis)}${i.group ? ` · ${esc(i.group)}` : ""}</span>`;
function unknownLine(bid) {
  const s = attachSummary(bid?.attach);
  if (!s.total) return (!bid?.src || bid.src === "g2b") ? `<p class="muted">이 공고는 첨부 파일 목록이 등록되어 있지 않아, 공고 등록 항목과 낙찰방법으로만 만든 목록입니다. 첨부는 원문 공고에서 확인하세요.</p>` : "";
  if (!s.unknown.length) return "";
  return `<p class="muted" data-unknown="${s.unknown.length}">분류하지 못한 첨부 ${s.unknown.length}개: ${esc(s.unknown.slice(0, 5).map((n) => n.slice(0, 60)).join(", "))}${s.unknown.length > 5 ? " 등" : ""}. 파일 이름만으로는 어떤 서류인지 알 수 없어 그대로 적었습니다. 직접 열어 확인하세요.</p>`;
}

/** 공고 상세의 '이 공고에서 챙길 것' 카드. save: saved.savedState() 의 결과 또는 null. DB 를 읽지 않는다 */
export function checklistBox(bid, { qual = null, open = true, canceled = false, save = null } = {}) {
  if (canceled || bid?.src === "bizinfo") return "";
  const items = checklistOf(bid, qual), extra = unknownLine(bid);
  if (!items.length && !attachSummary(bid?.attach).total) return "";
  const hint = !open ? ""
    : save?.saved ? `<p class="muted">담아 둔 공고입니다. <a href="/saved" rel="nofollow">서류함</a>에서 항목별로 체크할 수 있습니다.</p>`
    : `<p class="muted">서류함에 담으면 항목별로 체크해 둘 수 있습니다.</p>`;
  return `<section class="card" id="checklist"><h2>이 공고에서 챙길 것 <span class="muted">(참고용)</span></h2>
    ${items.length ? `<ul class="ck-list">${items.map((i) => `<li data-k="${esc(i.k)}">${esc(i.label)} ${basisTag(i)}</li>`).join("")}</ul>` : ""}
    ${extra}${hint}
    <p class="disclaimer">${esc(CHECK_NOTE)}</p></section>`;
}

/** 서류함 한 줄의 체크 목록. row: 서류함 행(공고 열 + checks). canEdit 가 아니면 읽기만 */
export function savedChecks(row, { action = "", canEdit = false, anchor = "" } = {}) {
  const items = checklistOf(row);
  if (!items.length) return "";
  const on = new Set(cleanChecks(row?.checks));
  const done = items.filter((i) => on.has(i.k)).length;
  const lis = items.map((i, n) => {
    const id = `ck-${esc(anchor)}-${n}`;
    return `<li><label for="${id}"><input type="checkbox" id="${id}" name="c" value="${esc(i.k)}"${on.has(i.k) ? " checked" : ""}${canEdit ? "" : " disabled"}><span>${esc(i.label)} ${basisTag(i)}</span></label></li>`;
  }).join("");
  const inner = canEdit
    ? `<form method="post" action="${esc(action)}"><input type="hidden" name="bid_no" value="${esc(row.bid_no)}"><ul class="ck-list">${lis}</ul><button class="btn ghost sm">체크 저장</button></form>`
    : `<ul class="ck-list">${lis}</ul>`;
  return `<details class="sv-ck"${done && done < items.length ? " open" : ""}><summary>준비서류·확인사항 <b>${done}/${items.length}</b></summary>
    ${inner}${unknownLine(row)}
    <p class="muted" style="margin:6px 0 0">${esc(CHECK_NOTE)}</p></details>`;
}
