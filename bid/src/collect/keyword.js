// 키워드가 '들어 있다'의 뜻을 정하는 한 곳. JS(kwHas)와 SQL(kwCol)이 같은 결과를 내야 한다 (test/unit/keyword.test.mjs 가 맞춰 본다).
// 키워드 찾기는 글자 포함으로 하므로 뜻이 다른 긴 낱말에 걸릴 때가 있다: "청소"를 찾으면 "청소년수련관"이 나온다.
// 그런 낱말만 여기에 적는다. 적힌 낱말을 빈칸으로 바꾼 뒤에도 키워드가 남아 있어야 맞는 것으로 본다:
//   "청소년센터 청소 용역" 은 맞고, "청소년센터 프로그램 운영" 은 맞지 않는다. "청소년"을 키워드로 넣으면 그대로 맞는다.
// 검색, /k/<키워드>, 세어 둔 건수, 아침·낮 메일, 바로 알림, 제외 키워드, 관심 키워드가 모두 이 규칙을 쓴다. 여러 낱말이면 낱말마다 따로 본다.
// 이 폴더는 PC 에이전트와 함께 쓰므로 다른 모듈을 불러오지 않는다.
export const KW_EXCEPT = Object.freeze({ "청소": Object.freeze(["청소년"]) });

/** 이 키워드가 비켜 가야 하는 낱말들 (없으면 []). 띄어쓰기가 든 말("청사 청소")은 끝 낱말로 본다: 뒤에 글자가 더 붙을 수 있는 것은 끝 낱말뿐이다 */
export function kwExcept(word) {
  const s = String(word ?? "").toLowerCase(), last = s.slice(s.lastIndexOf(" ") + 1);
  return Object.hasOwn(KW_EXCEPT, last) ? KW_EXCEPT[last] : [];
}
/** hay(소문자로 바꾼 글)에 word(소문자)가 들어 있는지 */
export function kwHas(hay, word) {
  if (!hay.includes(word)) return false;
  const ex = kwExcept(word);
  return !ex.length || ex.reduce((h, x) => h.replaceAll(x, " "), hay).includes(word);
}
/** kwHas 와 같은 뜻의 SQL: `${kwCol("name", w)} LIKE '%w%'`. 표에 적힌 고정 글자만 들어가므로 바인딩이 늘지 않는다 (LIKE '%…%' 는 어차피 색인을 쓰지 않는다) */
export const kwCol = (col, word) => kwExcept(word).reduce((c, x) => `REPLACE(${c},'${x}',' ')`, col);
