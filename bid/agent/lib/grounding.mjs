// 근거 확인 (LLM 없음). AI 공고 요약이 쓴다.
// - 인용(q)이 원문에 글자 그대로 있는지: 공백, 따옴표, 표의 | , 전각·반각 차이는 무시하고 찾은 뒤 "원문의 그 부분"을 돌려준다.
// - 화면에 보일 인용(showQuote): 낱말·문장 중간에서 끊긴 인용은 문장(표는 칸) 끝까지 늘리고, 바로 뒤의 '단,'·'다만' 도 함께 싣는다.
// - 문장(t)의 숫자·날짜·시각·금액·요일이 그렇게 보일 인용 안에 같은 단위로 있는지.
//   "3억원" = "300,000,000원", "2026년 12월 31일" = "2026. 12. 31.", "오후 6시" = "18:00", "1,000분의 1.25" = "0.125%".
// 뜻이 맞는지는 문장 끝의 부정(않습니다·없습니다·불가)만 본다. 나머지는 보지 못하므로 화면에 인용을 함께 보여 준다.

export const MIN_QUOTE = 6;   // 공백을 뺀 글자 수. 이보다 짧은 인용은 어디에나 있어 근거가 되지 않는다 (표 한 줄 "기술능력 90" 은 된다)

// ------------------------------------------------------------------ 글자 맞추기

const CH = new Map();
for (const c of "\u3000\u00a0\t\r\n") CH.set(c, " ");
for (const c of "“”„‟«»「」『』") CH.set(c, '"');
for (const c of "‘’‚‛`´′") CH.set(c, "'");
for (const c of "–—―−‐‑‒") CH.set(c, "-");
for (const c of "∼〜˜") CH.set(c, "~");
for (const c of "ㆍ・‧•∙･") CH.set(c, "·");
const normCh = (c) => {
  const x = c.charCodeAt(0);
  if (x >= 0xff01 && x <= 0xff5e) c = String.fromCharCode(x - 0xfee0); // 전각 → 반각
  return CH.get(c) ?? c.toLowerCase();
};
/** 길이를 바꾸지 않고 글자만 맞춘다 (위치가 그대로 유지된다) */
const flat = (s) => { let o = ""; for (let i = 0; i < s.length; i++) { const n = normCh(s[i]); o += n.length === 1 ? n : s[i]; } return o; };

const SKIP = /[\s|\\"'\u200b-\u200f\ufeff]/;
/** 찾기용 글 묶음: { src, c: 공백 등을 뺀 글, map: c 의 각 글자 → src 위치 } */
export function indexText(src) {
  const f = flat(String(src ?? ""));
  let c = "";
  const map = [];
  for (let i = 0; i < f.length; i++) if (!SKIP.test(f[i])) { c += f[i]; map.push(i); }
  return { src: String(src ?? ""), c, map };
}

/** 인용이 원문에 있는 자리들 [{start,end}] (원문 위치, 최대 20곳). 너무 짧거나 없으면 [] */
export function locateQuote(idx, quote) {
  const n = indexText(quote).c;
  if (n.length < MIN_QUOTE) return [];
  const out = [];
  for (let i = idx.c.indexOf(n); i >= 0 && out.length < 20; i = idx.c.indexOf(n, i + 1)) out.push({ start: idx.map[i], end: idx.map[i + n.length - 1] + 1 });
  return out;
}

/** 원문의 그 부분을 한 줄로 (공백만 정리한다) */
const oneLine = (src, a, b) => src.slice(a, b).replace(/\s+/g, " ").trim();

// ------------------------------------------------------------------ 숫자·날짜 읽기

const BIG = { 만: 1e4, 억: 1e8, 조: 1e12 };
const SMALL = { 십: 10, 백: 100, 천: 1000 };
const HAN = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const canon = (v) => String(Number(Number(v).toFixed(6)));
const num = (s) => Number(String(s).replace(/,/g, ""));

/** "2천 5백만", "1억 2,000만", "삼억이천만" → 값 */
export function koreanAmount(s) {
  let total = 0, sec = 0, cur = null;
  for (const m of String(s).matchAll(/\d[\d,]*(?:\.\d+)?|[일이삼사오육칠팔구십백천만억조]/g)) {
    const k = m[0];
    if (SMALL[k]) { sec += (cur ?? 1) * SMALL[k]; cur = null; }
    else if (BIG[k]) { sec += cur ?? 0; total += (sec || 1) * BIG[k]; sec = 0; cur = null; }
    else cur = HAN[k] ?? num(k);
  }
  return total + sec + (cur ?? 0);
}

const UNIT = {
  퍼센트: "%", "%": "%", 원: "원", 개월: "개월", 개년: "년", 년도: "년", 년: "년", 월: "월", 영업일: "영업일", 근무일: "영업일", 주일: "주", 일: "일", 주: "주",
  시간: "시간", 분: "분", 초: "초", 명: "명", 인: "명", 점: "점", 회: "회", 건: "건", 부: "부", 매: "매", 쪽: "쪽", 페이지: "쪽",
  개사: "개", 개소: "개", 개: "개", 대: "대", 식: "식", 급: "급", 배: "배", 종: "종", 세: "세", 층: "층", "㎡": "㎡", 평: "평", 톤: "톤", km: "km", kg: "kg", m: "m",
};
// 단위처럼 보이지만 다른 낱말의 첫 글자인 경우 ("2부터", "5대상", "12월일반" …). 이때는 단위 없는 숫자로 본다
const NOT_UNIT = {
  부: "터분문서속록칙착담", 대: "상표비금가행학해", 일: "반부정괄체용", 주: "관요민체택차소식", 인: "증력원터가정건하상수계감", 분: "의야류담할석기", 회: "사의계원신수",
  건: "물설축강조의", 명: "시령의칭세", 점: "검수유", 개: "인발선찰정시요별최통", 원: "가본칙도격인천", 식: "별당품", 월: "간별액", 급: "여식", 세: "부금대무트칙",
  종: "류료합사목", 초: "과기", 배: "점정치", 매: "각년입월출", 층: "간", 평: "가균", m: "abcdefghijklmnopqrstuvwxyz",
};
const UNIT_RE = Object.keys(UNIT).sort((a, b) => b.length - a.length).map((u) => (NOT_UNIT[u] ? `${u}(?![${NOT_UNIT[u]}])` : u)).join("|");
const N = "\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?";
const WORDNUM = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
const WORDUNIT = { 번: "회", 차례: "회", 회: "회", 곳: "개", 군데: "개", 가지: "개", 개: "개", 부: "부", 달: "개월", 배: "배", 건: "건", 명: "명" };
const CMP = /^\s*(?:원|정)?\s*(?:\([^)]{0,20}\)\s*)?(이상|이하|초과|미만|이내)/;
const okMd = (m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31;

/**
 * 글 속의 숫자 사실들 → [{ v, u, c, i, raw }]
 * v: 맞춘 값, u: 단위 종류("" = 단위 없음), c: 이상·이하·초과·미만·이내, i: 위치, raw: 글에 적힌 그대로
 */
export function parseFacts(input) {
  const base = flat(String(input ?? ""));
  let t = base;
  const out = [];
  const push = (v, u, i, raw, end) => out.push({ v: typeof v === "number" ? canon(v) : v, u, c: (CMP.exec(base.slice(end, end + 40))?.[1] || "").replace("이하", "이내"), i, raw: raw.trim() });
  // 읽은 자리는 빈칸으로 바꿔 두 번 읽지 않는다 (길이는 그대로)
  const take = (re, fn) => { t = t.replace(re, (...a) => { const at = a.findIndex((x) => typeof x === "number"); return fn(a, a[at], a[at] + a[0].length) === false ? a[0] : " ".repeat(a[0].length); }); };

  // 줄머리의 항목 번호 (1. 2) (3)) 는 사실이 아니다
  take(/(?<=^|\n|\|)\s*\(?\d{1,2}[.)](?=\s*[^\d\s])/g, () => {});
  if (/^\s*\(?\d{1,2}[.)]\s*[^\d\s]/.test(base)) take(/^\s*\(?\d{1,2}[.)]/, () => {});
  take(/제\s*(\d+)\s*(조|항|호|장|절|차|회|편|관)/g, (a, i, e) => push(num(a[1]), `제${a[2]}`, i, a[0], e));
  take(/(?<!\d)(?:(\d{4})|'?(\d{2}))\s*(?:년|[.\-/])\s*(\d{1,2})\s*(?:월|[.\-/])\s*(\d{1,2})(?![\d,])\s*일?/g, (a, i, e) => {
    const y = a[1] ? num(a[1]) : 2000 + num(a[2]), m = num(a[3]), d = num(a[4]);
    if (!okMd(m, d) || y < 1950 || y > 2099) return false;
    push(y, "년", i, a[0], e); push(m, "월", i, a[0], e); push(d, "일", i, a[0], e);
  });
  take(/(?<!\d)(\d{4})\s*[.\-/]\s*(\d{1,2})(?![\d,])\.?/g, (a, i, e) => {
    if (!okMd(num(a[2]), 1) || num(a[1]) < 1950 || num(a[1]) > 2099) return false;
    push(num(a[1]), "년", i, a[0], e); push(num(a[2]), "월", i, a[0], e);
  });
  take(/(?<![\d.])(\d{1,2})\s?[./]\s?(\d{1,2})(?:\.(?!\d)|(?=\s*\([월화수목금토일]\)))/g, (a, i, e) => {
    if (!okMd(num(a[1]), num(a[2]))) return false;
    push(num(a[1]), "월", i, a[0], e); push(num(a[2]), "일", i, a[0], e);
  });
  take(new RegExp(`(${N})\\s*분의\\s*(${N})`, "g"), (a, i, e) => { if (!num(a[1])) return false; push((num(a[2]) / num(a[1])) * 100, "%", i, a[0], e); });
  take(/(?<![\d.])(\d+(?:\.\d+)?)\s*\/\s*(100|1,?000|10,?000)(?![\d,])/g, (a, i, e) => push((num(a[1]) / num(a[2])) * 100, "%", i, a[0], e));
  take(/(오전|오후)?\s*(?<!\d)(\d{1,2})\s*(?::\s*(\d{2})(?!\d)|시(?![간행설스공험장청군])(?:\s*(\d{1,2})\s*분)?)/g, (a, i, e) => {
    let h = num(a[2]);
    if (h > 24) return false;
    if (a[1] === "오후" && h < 12) h += 12;
    if (a[1] === "오전" && h === 12) h = 0;
    push(h, "시", i, a[0], e);
    const mm = num(a[3] ?? a[4] ?? 0);
    if (mm) push(mm, "분", i, a[0], e);
  });
  // 금액·큰 수: 3억원, 1억 2,000만원, 2천 5백만 원, 5천명, 금삼억원
  take(new RegExp(`((?:(?:${N})\\s*(?:조|억|만|천|백|십)+(?![족료큼기])\\s*)+(?:\\d[\\d,]*(?=\\s*원))?)(\\s*(?:${UNIT_RE}))?`, "g"), (a, i, e) => push(koreanAmount(a[1]), UNIT[(a[2] || "").trim()] || "", i, a[0], e));
  take(/(?<![가-힣])금?\s?([일이삼사오육칠팔구][일이삼사오육칠팔구십백천만억]*[만억][일이삼사오육칠팔구십백천만]*)\s*원/g, (a, i, e) => push(koreanAmount(a[1]), "원", i, a[0], e));
  take(new RegExp(`(${N})(?:\\s*(${UNIT_RE}))?`, "g"), (a, i, e) => push(num(a[1]), UNIT[a[2]] || "", i, a[0], e));
  // 말로 쓴 수와 때
  take(/단일\s?건/g, (a, i, e) => push(1, "건", i, a[0], e)); // "단일 건 1억원" = 한 건
  take(/(?<![가-힣])(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s?(번|차례|회|곳|군데|가지|개|부|달|배|건|명)(?![분])/g, (a, i, e) => push(WORDNUM[a[1]], WORDUNIT[a[2]], i, a[0], e));
  take(/절반|이틀|사흘|나흘|열흘|보름|일주일|반년|정오|자정/g, (a, i, e) => push(a[0], "말", i, a[0], e));
  take(/\(([월화수목금토일])(?:요일)?\)|([월화수목금토일])요일/g, (a, i, e) => push(`${a[1] || a[2]}요일`, "말", i, a[0], e));
  return out;
}

/** 문장의 사실 f 가 원문의 사실 s 로 뒷받침되는지. bareOk: 단위 없는 원문 숫자(표 칸 등)도 인정할지 */
const same = (f, s, bareOk) => f.v === s.v && (f.u === s.u || f.u === "" || (s.u === "" && bareOk));

/** 문장 사실들 중 원문 사실에 없는 것. bareOk(s): 단위 없는 원문 숫자를 인정할지 */
export function missingFacts(facts, src, bareOk = () => true) {
  return facts.filter((f) => {
    const hit = src.filter((s) => same(f, s, bareOk(s)));
    if (!hit.length) return true;
    // "5억원 이하" 를 "5억원 미만" 으로 바꿔 쓴 경우: 원문의 같은 수가 모두 다른 말을 달고 있으면 틀린 것
    return !!f.c && !hit.some((s) => !s.c || s.c === f.c);
  });
}

// ------------------------------------------------------------------ 화면에 보일 인용

const inWord = (src, i) => /[0-9A-Za-z가-힣]/.test(src[i - 1] || "") && /[0-9A-Za-z가-힣]/.test(src[i] || ""); // i 가 낱말 중간인지
const lineStart = (src, i) => src.lastIndexOf("\n", i - 1) + 1;
const lineEnd = (src, i) => { const n = src.indexOf("\n", i); return n < 0 ? src.length : n; };
// 문장 끝의 점: 한글 두 자(또는 닫는 괄호) 뒤. "가." "12." 처럼 번호·날짜에 붙은 점은 아니다
const isStop = (src, i) => /[.!?。]/.test(src[i] || "") && /[가-힣)\]]{2}$/.test(src.slice(Math.max(0, i - 2), i));
// 다음 줄이 새 항목·제목·표·빈 줄이면 앞 줄에서 문장이 끝난 것이다
const NEW_ITEM = /^\s*(?:$|[|#※○●◦□■◆◇▶▷▪•·*\-–—(<[【「]|\d{1,2}(?:[-.]\d{1,2})*\s*[.)]|[가-하]\s*[.)]|제\s*\d+\s*[장절조관항]|[①-⑳]|[가-힣 ]{2,14}\s*:)/;
const WRAP_MIN = 30; // PDF 는 문장 중간에서 줄을 바꾼다. 이보다 짧은 줄은 줄바꿈이 아니라 끝난 줄로 본다

/** end 에서 끝나는 인용이 든 문장(표는 칸)의 끝 */
function sentenceEnd(src, end) {
  if (isStop(src, end - 1)) return end;
  if (/^\s*\|/.test(src.slice(lineStart(src, end), end + 1))) { const eol = lineEnd(src, end), bar = src.indexOf("|", end); return bar < 0 || bar > eol ? eol : bar; }
  for (let i = end, hop = 0; ; hop++) {
    const eol = lineEnd(src, i), line = src.slice(lineStart(src, i), eol).trimEnd();
    for (; i < eol; i++) if (isStop(src, i)) return i + 1;
    if (eol >= src.length || hop >= 3 || line.length < WRAP_MIN || /(?:[다요음함임됨것]|[^가-힣,])$/.test(line) || NEW_ITEM.test(src.slice(eol + 1, lineEnd(src, eol + 1)))) return eol;
    i = eol + 1;
  }
}
// 바로 뒤에 붙은 예외: "단, …", "다만 …" (앞에 ※ 나 괄호가 있어도)
const EXCEPT = /^[\s|)\]"”」]*(?:[※*○●·\-–]\s*)?\(?\s*(?:단\s*[,，]|다만)/;
// 잘려서 보이지 않는 뒷부분이 뜻을 바꾸는지: 바로 이어지는 부정, 문장 끝의 부정, 예외
const NEG = /않|없|불가|금지|아니|못[하한할]|제외/;
const hides = (h) => NEG.test(h.slice(0, 40)) || NEG_END.test(h) || /단\s*[,，]|다만/.test(h);
const NEG_END = /(?:않|없|불가|금지|아니|못[하한할]|제외\s*[한함합됨된됩])[^.!?。]{0,12}[.!?。)\s]*$/; // 문장을 뒤집는 끝말. "(부가세 제외)" 는 아니다
const FREE_END = /(?:제한|금지)[^.!?。]{0,8}(?:않|없|아니)[^.!?。]{0,8}[.!?。)\s]*$/;       // "지역 제한 없음" 은 허용한다는 뜻이다
const NEG_OWN = /않|없|불가|금지|아니|못|제외|최대|한도|넘|안\s?[되됨된]|만\s|해야|하여야/;           // 문장 t 가 스스로 부정·제한을 말하는지
const PERMIT = /할\s*수\s*있|허용|가능/;
const CLAUSE = /(?:며|고(?!\s*있)|으나|지만)[,\s]|[,，]/; // 여기서 마디가 바뀐다: 뒤 마디의 부정은 앞 마디를 뒤집지 않는다
/** 인용(main)의 끝말이 뒤집는 뜻인데 문장 t 가 그것을 말하지 않는지. said: 모델이 옮긴 만큼, more: 그 뒤로 늘린 만큼 */
function flipped(t, main, said, more) {
  if (FREE_END.test(main)) return /제한|금지/.test(t) && !/않|없|아니/.test(t);
  if (!NEG_END.test(main) || NEG_OWN.test(`${t} `) || (/제한/.test(t) && !/제한/.test(main))) return false;
  if (!NEG_END.test(said)) return NEG.test(more.split(CLAUSE)[0]);
  const one = ![...main.trimEnd().slice(0, -1)].some((_, i) => isStop(main, i)); // 문장 하나짜리 인용
  return one && PERMIT.test(t);
}

/**
 * 문장 t 의 근거로 화면에 보일 인용을 정한다. places: locateQuote 결과 (여러 곳이면 한 곳이라도 맞으면 된다)
 * - 낱말 중간에서 시작하면 앞으로, 문장 중간에서 끝나면 문장 끝까지 늘린다. max 를 넘으면 낱말 사이에서 자르고 … 를 붙이되, 잘린 뒤에 부정·예외가 있으면 쓰지 않는다.
 * - t 의 숫자·날짜·금액은 모두 보이는 인용 안에 있어야 한다. 인용에 같은 단위의 다른 값이 있으면 틀린 것이고, 아예 없을 때만 같은 줄(표의 줄)까지 넓혀 찾는다.
 * - 바로 뒤의 '단,'·'다만' 은 함께 싣는다. 길어서 못 실으면 extra 로 돌려준다.
 * stop: 인용에 넣으면 안 되는 자리(개인정보를 지운 자리)의 정규식. 늘리다 만나면 그 앞에서 멈춘다
 * → { ok:true, text, extra } | { ok:false, missing: ["30일", …], why }
 */
export function showQuote(t, idx, places, max, stop = /(?!)/) {
  let best = null;
  for (const p of places) {
    const r = showAt(t, idx.src, p, max, stop);
    if (r.ok) return r;
    if (!best || r.missing.length < best.missing.length) best = r;
  }
  return best || { ok: false, missing: [], why: "인용이 원문에 없습니다" };
}
// 문장의 사실 중 글에 없는 것. 단위 없는 원문 숫자(표 칸 "90")는 같은 단위의 값이 따로 없을 때만 인정한다
const lacking = (facts, text) => { const s = parseFacts(text); return facts.filter((f) => missingFacts([f], s, () => !s.some((x) => f.u && x.u === f.u)).length); };

function showAt(t, src, p, max, stop) {
  const no = (why, missing = []) => ({ ok: false, why, missing }), size = (a, b) => oneLine(src, a, b).length;
  let start = p.start, to, hidden = "";
  for (let k = 0; k < 40 && inWord(src, start); k++) start--;
  if (inWord(src, start)) return no("인용이 낱말 중간에서 시작합니다");
  const full = Math.max(p.end, sentenceEnd(src, p.end)), mask = stop.exec(src.slice(p.end, full));
  to = mask ? p.end + mask.index : full;
  if (size(start, to) > max - (to < full ? 1 : 0)) {
    let n = 0, b = start; // 공백을 하나로 세며 max-1 자까지
    for (; b < to && n < max - 1; b++) if (!/\s/.test(src[b]) || !/\s/.test(src[b - 1] || " ")) n++;
    while (b > start && inWord(src, b)) b--;
    if (b <= start) return no("인용한 문장이 너무 깁니다");
    to = b;
  }
  if (to < full) hidden = src.slice(to, full);
  if (hides(hidden)) return no("인용한 문장이 길어 뒤에 이어지는 부정·예외가 보이지 않습니다");
  const main = src.slice(start, to);
  if (!hidden && flipped(t, main, src.slice(p.start, p.end), src.slice(p.end, to))) return no("인용한 문장의 끝은 부정인데 항목은 그렇게 적지 않았습니다");

  const facts = parseFacts(t);
  let miss = lacking(facts, main);
  if (miss.length && !hidden) {
    const own = parseFacts(main), a = lineStart(src, start), b = Math.max(to, lineEnd(src, to));
    if (!miss.some((f) => f.u && own.some((s) => s.u === f.u)) && size(a, b) <= max && !stop.test(src.slice(a, b))) {
      const row = src.slice(a, b); // 표의 줄이면 양끝의 | 는 뺀다
      start = a + /^[\s|]*/.exec(row)[0].length; to = b - /[\s|]*$/.exec(row)[0].length; miss = lacking(facts, src.slice(start, to));
    }
  }
  if (miss.length) { const m = [...new Set(miss.map((f) => f.raw))]; return no(`인용에 없는 숫자·날짜: ${m.slice(0, 4).join(", ")}`, m); }

  let extra = "";
  const e = hidden ? null : EXCEPT.exec(src.slice(to, to + 80));
  if (e) {
    const from = to + e[0].search(/[^\s|)\]"”」]/), end = sentenceEnd(src, to + e[0].length);
    if (size(start, end) <= max && !stop.test(src.slice(from, end))) to = end;
    else extra = oneLine(src, from, end);
  }
  return { ok: true, text: `${oneLine(src, start, to)}${hidden ? "…" : ""}`, extra, missing: [] };
}
