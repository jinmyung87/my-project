// Anthropic 으로 보내기 전 개인정보 지우기 (명세 3.6 step 3).
// - "홍길동 팀장" 처럼 직함이 붙은 2~4자 한글 이름
// - 전화번호, 이메일
// 지운 개수만 기록한다 (지운 값은 기록하지 않는다).

const TITLES = ["대표이사", "대표", "이사", "상무", "전무", "팀장", "부장", "차장", "과장", "대리", "주임", "사원", "실장", "본부장", "국장",
  "소장", "책임", "선임", "수석", "연구원", "담당자", "담당", "주무관", "사무관", "서기관", "계장", "PM", "PL"];
// 이름이 아니라 업무명인 경우 (예: "유지관리 담당", "보안 책임") — 이 끝말이면 지우지 않는다
const NOT_NAME_END = ["관리", "사업", "운영", "기술", "개발", "보안", "업무", "지원", "총괄", "분야", "부문", "품질", "설계", "구축", "점검", "교육",
  "기획", "영업", "회계", "인사", "전산", "정보", "통신", "시설", "장애", "계약", "본부", "센터", "부서", "사업단", "위원", "감리", "분석",
  "시험", "현장", "상주", "비상주", "예비", "기관", "발주", "인력", "자료", "문서", "제안", "평가", "공정", "일정", "위험", "변경", "구성", "서버",
  "네트워크", "데이터", "응용", "시스템", "프로젝트", "사업관리", "투입", "해당", "각", "별도", "전담", "총", "공동", "부", "정", "주", "부서장", "이사장", "원장", "회장", "사장", "위원장", "단장", "실장", "국장", "청장", "총장"];

const titleAlt = TITLES.sort((a, b) => b.length - a.length).join("|");
const NAME_RE = new RegExp(`(^|[^가-힣])([가-힣]{2,4})(\\s?)(${titleAlt})(?=(?:님)?(?:께서|에게|께|이|가|은|는|을|를|의|와|과|도|만|으로|로)?(?![가-힣]))`, "g");
const PHONE_RE = /(?<![\d-])(?:\(?0\d{1,2}\)?[-.\s]?\d{3,4}[-.\s]?\d{4}|01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}|1[5-9]\d{2}-\d{4})(?![\d-])/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** → { text, count, counts:{name,phone,email} } */
export function redact(input) {
  let text = String(input ?? "");
  const counts = { name: 0, phone: 0, email: 0 };
  text = text.replace(EMAIL_RE, () => { counts.email++; return "[이메일 삭제]"; });
  text = text.replace(PHONE_RE, () => { counts.phone++; return "[전화번호 삭제]"; });
  text = text.replace(NAME_RE, (m, pre, name, sp, title) => {
    if (NOT_NAME_END.some((w) => name.endsWith(w)) || NOT_NAME_END.includes(name)) return m;
    counts.name++;
    return `${pre}[성명]${sp}${title}`;
  });
  return { text, count: counts.name + counts.phone + counts.email, counts };
}

// ------------------------------------------------------------------ 공고 첨부용 (AI 공고 요약)
// 요약은 모든 사용자가 함께 보므로 redact() 보다 넓게 지운다. ai_proposal 은 이 함수를 쓰지 않는다 (동작을 바꾸지 않는다).
//   - "담당자: 홍길동", "문의처: 총무과 홍 길 동", "| 담당자 | 홍길동 |", "주무관 홍길동", "홍길동(☎ …)"
//   - 02)123-4567, 044 – 200 – 1234~5, ０２－…, +82-2-…, 0505-…, 내선 1234, hong(at)test.go.kr
// 이름은 성씨 목록 + 세 글자(복성은 네 글자)로 고른다. 부서 이름은 남긴다. 애매하면 지우는 쪽을 고른다.
const SURNAME = "김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용";
const NOT_NAME = new Set(["연락처", "문의처", "접수처", "제출처", "공무원", "주무관", "이메일", "전문가", "임직원", "신분증", "신고서", "위임장", "주소지", "인적사", "이력서", "서약서", "심사표", "선임계", "안내문",
  "공고문", "공고명", "공고일", "공사명", "지정서", "배정표", "배치표", "현황표", "명단표", "유선상", "변경시", "방문시", "선정시", "제안서", "제안사", "제안자", "구매자", "주관사", "신청인", "신청자", "신청서", "기술자", "기술인", "기술사",
  "설계자", "설계사", "시공자", "시공사", "공급자", "공급사", "이용자", "조사자", "인솔자", "지휘자", "전담자", "연구원", "연구소", "변호사", "변리사", "노무사", "건축사", "지도사", "안내원", "경비원", "조리원", "미화원", "소방서", "경찰서", "우체국",
  "조달청", "나라장", "전화번", "원본대", "사업자", "이행자", "기관명", "부서명", "성명란", "서명란", "소속과", "직급명", "지급일", "지정일", "기준일", "이상인", "이내로", "이하로", "정규직", "전산직", "현장명", "여권번", "주민번", "인증서", "증명서", "계약서", "견적서", "확약서"]);
const DEPT_END = /(?:과|팀|실|처|청|망|센터|본부|부서)$/;
const isPerson = (n) => !NOT_NAME.has(n) && !DEPT_END.test(n) && ((n.length === 3 && SURNAME.includes(n[0])) || (n.length === 4 && /^(?:남궁|황보|제갈|선우|독고|사공|서문|동방)/.test(n)));
const DG = "[0-9０-９]", DASH = "[-–—－.·]";
const PHONE_WIDE_RE = new RegExp(`(?<![0-9０-９\\-,.])(?:[+＋]?(?:82|８２)\\s?${DASH}?\\s?)?[(（]?[0０]${DG}{1,3}[)）]?\\s{0,2}${DASH}?\\s{0,2}${DG}{3,4}\\s{0,2}${DASH}\\s{0,2}${DG}{4}(?!${DG})|(?<![0-9０-９\\-,.])[+＋](?:82|８２)\\s?${DASH}?\\s?${DG}{1,3}\\s?${DASH}\\s?${DG}{3,4}\\s?${DASH}\\s?${DG}{4}(?!${DG})`, "g");
const EXT_RE = /(내선|교환)\s*(?:번호)?\s*[:：]?\s*\d{2,5}(?!\d)/g;
const EMAIL_WIDE_RE = /[A-Za-z0-9._%+-]{1,64}\s?(?:@|＠|\(at\)|\[at\])\s?[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,4}/gi;
const DEPT = "(?:[가-힣A-Za-z0-9]{1,12}(?:과|팀|실|부|국|소|원|센터|단|계|처|청)\\s{1,3}){0,2}";
const LABEL = "담당자|담당\\s?공무원|담당|문의처|문의|연락처|감독관|감독자|검사관|검수자|책임자|작성자|대표자|성\\s{0,4}명|계약관|재무관|지출원|주무관|사무관|서기관|주사보?|서기보?|팀장|과장|계장|실장|국장|부장|차장|대리|주임|연구사|소장";
const LABEL_RE = new RegExp(`((?:${LABEL})(?:\\s?[(（][^)）\\n]{0,14}[)）])?\\s{0,3}[:：|]?\\s{0,3}${DEPT})([가-힣]{3,4})(?![가-힣])`, "g");
const SPACED_RE = new RegExp(`((?:${LABEL})\\s{0,3}[:：|]\\s{0,3}${DEPT})([가-힣] [가-힣] [가-힣])(?![가-힣])`, "g");
const CONTACT_RE = /(?<![가-힣])([가-힣]{3,4})(?=\s?(?:님)?(?:[\s(（,:：/|☎☏]|전화|연락처|직통|휴대폰|휴대전화|이메일|tel\.?|e-?mail){0,6}\[(?:전화번호|이메일) 삭제\])/gi;

/** 공고 첨부 글에서 담당자 이름·전화·이메일을 지운다. → { text, count, counts } */
export function redactNotice(input) {
  let text = String(input ?? "");
  const counts = { name: 0, phone: 0, email: 0 };
  text = text.replace(EMAIL_WIDE_RE, () => { counts.email++; return "[이메일 삭제]"; });
  text = text.replace(PHONE_WIDE_RE, () => { counts.phone++; return "[전화번호 삭제]"; });
  text = text.replace(EXT_RE, () => { counts.phone++; return "[전화번호 삭제]"; });
  const base = redact(text); // 직함이 뒤에 붙은 이름 등
  for (const k of Object.keys(counts)) counts[k] += base.counts[k];
  text = base.text.replace(/(\[전화번호 삭제\])(?:\s?[~∼/]\s?\d{1,4}(?![\d%년월일]|[.,]\d))+/g, "$1");
  const cut = (m, pre, name) => { if (!isPerson(name.replace(/ /g, ""))) return m; counts.name++; return `${pre}[성명]`; };
  text = text.replace(LABEL_RE, cut).replace(SPACED_RE, cut);
  text = text.replace(CONTACT_RE, (m, name) => cut(m, "", name));
  return { text, count: counts.name + counts.phone + counts.email, counts };
}

/** 객체 안의 문자열을 모두 지운다 (프로필 JSON 용). → { value, count } */
export function redactDeep(obj) {
  let count = 0;
  const walk = (v) => {
    if (typeof v === "string") { const r = redact(v); count += r.count; return r.text; }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return { value: walk(obj), count };
}
