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
