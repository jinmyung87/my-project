// [AI 공고 요약] 내 PC 에서 모든 상태의 화면을 보려고 넣는 가짜 자료. GET /__mock/summaries (src/mock.js 가 내 PC 인지 확인한 뒤에만 부른다)
// 구독 세 개(체험 중 · 한도를 다 씀 · 이용 기간 끝남)와 상태마다 공고 하나를 만들고, 볼 수 있는 주소를 늘어놓는다. 여러 번 열어도 같은 자료로 되돌린다.
import { esc, kstNowStr } from "./util.js";
import { WHY, SECTIONS, kstMonth } from "./summaries.js";
import { SUMMARY_CAP } from "./summary-gate.js";
import { refreshHas } from "./has.js";

export const MOCK_SUBS = { live: "5a".repeat(16), full: "5b".repeat(16), expired: "5c".repeat(16) };
const XSS = "<img src=x onerror=alert(1)>";
const DATA = {
  overview: "청사 시설물을 12개월 동안 청소하는 일입니다. 사업비는 129,834,000원이고 투찰은 나라장터에서 합니다.",
  sections: Object.keys(SECTIONS).map((key, i) => ({ key, items: [
    { t: `시험용 항목입니다. ${SECTIONS[key]}에 해당하는 내용이 이 자리에 나옵니다.`, q: "입찰참가자격: 건물위생관리업을 등록한 업체로서 본점 소재지가 서울특별시인 업체", f: "입찰공고문.hwpx" },
    ...(i === 0 ? [{ t: `위험한 글자가 든 항목 ${XSS}`, q: `${XSS} 원문에 이런 글자가 있어도 그대로 글로만 보여야 합니다`, f: `${XSS}과업지시서.pdf` }] : []),
  ] })),
  check: ["현장 설명회에 꼭 가야 하는지 공고문에 분명히 적혀 있지 않습니다. 발주기관에 확인하세요."],
};
const FILES = [{ n: "입찰공고문.hwpx", used: true, why: "전체를 읽었습니다" }, { n: `${XSS}과업지시서.pdf`, used: true, why: "길어서 중요한 부분만 읽었습니다" }, { n: "설계도면.zip", used: false, why: "글을 뽑지 못했습니다 (스캔한 그림이거나 암호가 걸린 파일일 수 있습니다)" }];

export async function seedSummaries(env, now = new Date()) {
  const D = env.DB, t = now.toISOString(), day = (n) => new Date(now.getTime() + n * 864e5), min = (n) => new Date(now.getTime() - n * 60e3).toISOString();
  const attach = JSON.stringify([{ n: "입찰공고문.hwpx", u: "https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?bidPbancNo=MOCK&fileSeq=1", k: "std" }, { n: `${XSS}과업지시서.pdf`, u: "https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?bidPbancNo=MOCK&fileSeq=2" }]);
  // [이름, 설명, 공고 바꿀 것, 요약 줄(없으면 요청 전)]
  const done = { status: "done", data: JSON.stringify(DATA), files: JSON.stringify(FILES), model: "claude-haiku-5-5", engine: "mock", data_at: min(30), done_at: min(30), requested_at: min(40) };
  const CASES = [
    ["ask", "요청 전", {}, null],
    ["wait", "내가 요청해 기다리는 중", {}, { status: "queued", requested_at: min(3) }],
    ["waitlong", "다른 분이 요청했고 오래 기다리는 중", {}, { status: "queued", requested_at: min(300) }],
    ["done", "완성 (일부만 읽음)", {}, { ...done, truncated: 1 }],
    ["fixed", "만든 뒤 정정된 공고", { ord: "001" }, { ...done, old: true }],
    ["notext", "글자를 읽지 못함", {}, { status: "no_text", requested_at: min(60), done_at: min(50), files: JSON.stringify(FILES.map((f) => ({ ...f, used: false, why: FILES[2].why }))) }],
    ["fail", "실패 (다시 요청 가능)", {}, { status: "failed", requested_at: min(60), done_at: min(50), error: WHY.download }],
    ["fail3", "여러 번 실패", {}, { status: "failed", requested_at: min(60), done_at: min(50), tries: 3, error: `AI 호출 실패: ${XSS}` }],
    ["nofile", "첨부가 없는 공고", { attach: "[]" }, null],
    ["closed", "마감된 공고", { clse_dt: kstNowStr(day(-1)) }, null],
    ["cancel", "취소된 공고", { ntce_kind: "취소공고" }, null],
  ];
  const ins = (table, o) => { const k = Object.keys(o); return D.prepare(`INSERT OR REPLACE INTO ${table} (${k.join(",")}) VALUES (${k.map((_, i) => `?${i + 1}`).join(",")})`).bind(...k.map((x) => o[x])); };
  const st = [
    ...["feat_summary", "ai_enabled"].map((k) => ins("settings", { k, v: "1", updated_at: t })), ins("settings", { k: "ai_engine", v: "mock", updated_at: t }),
    ins("agents", { id: "mock-pc", host: "MOCK-PC", version: "mock", caps: JSON.stringify(["extract", SUMMARY_CAP]), last_seen: t }),
    ...Object.entries(MOCK_SUBS).map(([k, id]) => ins("subs", { id, email: `mock-${k}@example.com`, keywords: "청소", confirmed: 1, paid_until: day(k === "expired" ? -1 : 5).toISOString(), created_at: day(-2).toISOString() })),
    D.prepare("DELETE FROM summary_reqs WHERE bid_no LIKE 'MOCKSUM%'"), D.prepare("DELETE FROM bid_summaries WHERE bid_no LIKE 'MOCKSUM%'"), D.prepare("DELETE FROM bids WHERE no LIKE 'MOCKSUM%'"),
  ];
  for (const [i, [key, label, bid, sum]] of CASES.entries()) {
    const no = `MOCKSUM${i + 1}`, ord = bid.ord || "000";
    st.push(ins("bids", { id: `${no}-${ord}`, no, ord, kind: "용역", name: `[${key}] 시험용 청사 청소용역 (${label})`, org: "조달청", dminstt: "서울특별시 강남구", ntce_kind: "등록공고", presmpt: 129834000, category: "건물청소서비스",
      ntce_dt: kstNowStr(day(-3)), clse_dt: kstNowStr(day(7)), openg_dt: kstNowStr(day(7)), url: "https://www.g2b.go.kr/link/PNPE027_01/single/?bidPbancNo=MOCK", attach, src: "g2b", first_seen: kstNowStr(now), updated_at: t, ...bid }));
    if (!sum) continue;
    const { old, ...row } = sum, id = `${no}-000`;
    st.push(ins("bid_summaries", { bid_no: no, bid_id: id, job_id: "", tries: 1, ...row, ...(row.data ? { data_id: id } : {}) }));
    if (key !== "waitlong") st.push(ins("summary_reqs", { sub_id: MOCK_SUBS.live, bid_id: id, bid_no: no, at: row.requested_at, ym: kstMonth(now), used: row.status === "done" || row.status === "queued" ? 1 : 0 }));
  }
  // 한도를 다 쓴 구독: 체험 기본 한도(5번)만큼 쓴 기록
  for (let i = 0; i < 5; i++) st.push(ins("summary_reqs", { sub_id: MOCK_SUBS.full, bid_id: `MOCKSUMU${i}-000`, bid_no: `MOCKSUMU${i}`, at: t, ym: kstMonth(now), used: 1 }));
  await D.batch(st);
  await refreshHas(env, now);
  const link = (sub, i) => `/manage/${sub}/summary?bid=MOCKSUM${i + 1}`;
  const li = (href, text) => `<li><a href="${esc(href)}">${esc(text)}</a></li>`;
  return `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><title>AI 공고 요약 시험 자료</title><h1>AI 공고 요약 시험 자료</h1><p>내 PC 에서만 열립니다. 이 주소를 다시 열면 자료가 처음 상태로 돌아갑니다.</p>
<ul>${CASES.map((c, i) => li(link(MOCK_SUBS.live, i), c[1])).join("")}${li(link(MOCK_SUBS.full, 0), "이용 횟수를 다 씀")}${li(link(MOCK_SUBS.expired, 3), "이용 기간이 끝남")}${li(`/manage/${MOCK_SUBS.live}/summary`, "요청한 요약 목록")}${li("/bid/MOCKSUM4-000", "공고 화면의 버튼")}${li("/summary?bid=MOCKSUM4", "버튼이 여는 주소")}${li("/alerts", "판매 페이지")}</ul></html>`;
}
