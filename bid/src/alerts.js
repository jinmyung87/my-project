// 구독 조건 매칭과 아침 이메일 발송 (+ '하루 3번'을 고른 구독의 낮 12시·16시 발송)
import { esc, won, dday, kstNowStr, shortRegion, sidosOf, latestOf, isPractice, bizInfo, replyTo, awardGroup, awardLine, cleanMethods, AWARD_LABEL, kwHas } from "./util.js";
import { unpackChange, changeLine, CHANGE_NOTE } from "./collect/diff.js";
import { remindersOf, remindKey, remindHave } from "./features/schedule.js";
import { basisLine, basisIsNews } from "./features/calc-core.js";
import { resultStmts, digestResults, resultMarks, resultRowHtml, resultLine, RESULT_MAX, RESULT_NOTE } from "./features/ledger-core.js";

const split = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 정정공고가 나오면 이전 차수는 숨긴다 (같은 공고번호에 더 큰 차수가 있으면 제외)
export const LATEST = latestOf("bids");

// opts.ignoreState: 취소·마감 여부를 보지 않는다 ([출시 3] 취소된 공고가 '이 구독의 조건에 맞던 공고'인지 다시 맞춰 볼 때)
export function matches(sub, bid, nowStr = kstNowStr(), opts = {}) {
  if (isPractice(bid)) return false; // 가상입찰(연습용) 공고는 어떤 조건에도 맞지 않는 것으로 본다
  if (!opts.ignoreState) {
    if (bid.ntce_kind === "취소공고") return false;
    if (bid.clse_dt && bid.clse_dt < nowStr) return false;
  }
  if (!split(sub.kinds || "물품,용역,공사").includes(bid.kind)) return false;
  // [출시 2] 낙찰방법 묶음: 고른 것이 있으면 그 묶음의 공고만 (빈 값 = 전체). 낙찰방법이 비어 있는 공고는 '그 밖의 방법'에 든다
  const methods = cleanMethods(sub.methods);
  if (methods.length && !methods.includes(awardGroup(bid.award_method))) return false;
  const hay = `${bid.name} ${bid.category} ${bid.dminstt}`.toLowerCase();
  // 키워드 한 항목 안의 띄어쓰기는 검색과 같이 '모두 포함'으로 본다 ("청사 청소" = 청사와 청소가 모두 들어간 공고)
  const kws = split(sub.keywords).map((k) => k.toLowerCase().split(/\s+/).filter(Boolean));
  if (kws.length && !kws.some((ws) => ws.every((w) => kwHas(hay, w)))) return false;
  if (split(sub.excludes).some((k) => kwHas(hay, k.toLowerCase()))) return false;
  const amt = bid.presmpt || bid.budget || 0;
  if (sub.min_amt && amt && amt < sub.min_amt) return false;
  if (sub.max_amt && amt && amt > sub.max_amt) return false;
  if (sub.region && bid.regions) {
    // 합쳐진 시·도(전남광주통합특별시) 전체가 대상이면 광주 업체와 전남 업체가 모두 맞는다 (sidosOf). 목록의 SQL 조건 regionWhere 와 같은 결과다
    const allowed = split(bid.regions).flatMap(sidosOf);
    if (!bid.regions.includes("전국") && !allowed.includes(shortRegion(sub.region))) return false;
  }
  return true;
}

// tag: 주소 뒤에 붙일 쿼리(HTML 이스케이프된 상태). 아침 메일에서 온 방문을 새 유입과 구분하는 데 쓴다
// note: 제목 아래 덧붙일 글 (예: 참가자격 판별, 정정 내용). 글 하나 또는 여러 줄(배열). 이스케이프는 여기서 한다
// 낙찰방법이 있는 행에는 묶음 이름과 공고에 적힌 낙찰하한율을 한 줄 더 붙인다 (금액 계산은 넣지 않는다)
// 기초금액(bssamt)이 등록된 공고에는 추정가격 옆에 함께 적는다
// saveHref: [출시 5] '서류함에 담기' 링크 주소 (확인 화면으로 간다. 링크를 여는 것만으로는 담기지 않는다). 없으면 넣지 않는다
export function bidRowHtml(b, origin, tag = "", note = "", saveHref = "") {
  const dd = dday(b.clse_dt);
  const method = awardLine(b);
  const hot = dd === "오늘 마감" || /^D-[1-5]$/.test(dd);
  const notes = (Array.isArray(note) ? note : [note]).filter(Boolean);
  return `<tr><td style="padding:12px 4px;border-bottom:1px solid #e5e9ef">
    <div style="font-size:12px;color:#56616e">${esc(b.kind)} · ${esc(b.dminstt || b.org)}${b.contract_method ? ` · ${esc(b.contract_method)}` : ""}</div>
    <a href="${origin}/bid/${encodeURIComponent(b.id)}${tag}" style="display:block;margin:2px 0 4px;font-size:15px;font-weight:700;color:#16324f;text-decoration:none">${esc(b.name)}</a>
    <div style="font-size:13px;color:#1a2430">추정가격 <b>${b.presmpt ? won(b.presmpt) : "-"}</b>${b.bssamt > 0 ? ` · 기초금액 <b>${won(b.bssamt)}</b>` : ""} · 마감 <b>${esc((b.clse_dt || "").slice(0, 16))}</b>
      ${dd ? `<span style="display:inline-block;padding:1px 7px;border-radius:6px;font-size:12px;font-weight:700;${hot ? "background:#b3141f;color:#fff" : "background:#eef1f5;color:#3b4a5a"}">${dd}</span>` : ""}${b.regions ? ` · 지역 ${esc(b.regions)}` : ""}</div>${method ? `
    <div style="margin-top:2px;font-size:12px;color:#56616e">${esc(method)}</div>` : ""}${notes.map((t) => `
    <div style="margin-top:2px;font-size:12px;color:#56616e">${esc(t)}</div>`).join("")}${saveHref ? `
    <div style="margin-top:4px;font-size:12px"><a href="${esc(saveHref)}" style="color:#16324f">서류함에 담기</a></div>` : ""}
  </td></tr>`;
}

/** 모든 메일 공통 틀: (받은편지함 미리보기 문구) + 상단 브랜드 바 + 본문 + 하단 발신자 정보 */
export function emailShell(env, inner, footerHtml = "", pre = "") {
  const b = bizInfo(env);
  const biz = b.placeholder ? "" : `${esc(b.name)} · 대표 ${esc(b.owner)} · 사업자등록번호 ${esc(b.regno)}${b.email ? ` · ${esc(b.email)}` : ""}`;
  return `<div style="background:#f4f6f9;padding:20px 10px;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#1a2430;line-height:1.6">${pre ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px">${esc(pre)}</div>` : ""}
  <div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #dfe5ec;border-radius:12px;overflow:hidden">
    <div style="background:#16324f;color:#fff;padding:14px 20px;font-weight:800;font-size:16px">입찰알리미 <span style="font-weight:400;font-size:12px;opacity:.8">나라장터 맞춤 공고 알림</span></div>
    <div style="padding:20px">${inner}</div>
    <div style="padding:14px 20px;border-top:1px solid #e5e9ef;font-size:12px;color:#56616e">${footerHtml}${footerHtml && biz ? "<br>" : ""}${biz}<br>입찰 참가 전 반드시 나라장터 원문 공고를 확인하세요.</div>
  </div></div>`;
}

/** 확인을 마친 구독자에게 가는 메일의 공통 바닥글: 관리 페이지(조건 변경·연장·수신 중단) 링크 */
export const subFooter = (origin, id) => `<a href="${origin}/manage/${id}" style="color:#56616e">조건 변경 · 연장 · 수신 중단</a> · <a href="${origin}/recover" style="color:#56616e">관리 주소 다시 받기</a>`;

/** 확인 전 신청자에게 가는 메일의 바닥글: 신청한 적이 없는 사람이 바로 지울 수 있는 링크 */
export const pendFooter = (origin, id) => `<a href="${origin}/unsubscribe/${id}" style="color:#56616e">신청 취소 · 내 정보 삭제</a>`;

export const emailButton = (href, label) =>
  `<p style="margin:18px 0"><a href="${href}" style="display:inline-block;background:#16324f;color:#fff;font-weight:700;padding:12px 22px;border-radius:8px;text-decoration:none">${label}</a></p>`;

/** 메일 서비스에 보내기만 한다 (발송 기록은 부르는 쪽이 적는다) → "sent" | "mock" | "error …" */
async function postMail(env, to, subject, html) {
  const mock = env.EMAIL_MOCK === "1";
  let status = "mock";
  if (mock) {
    if (/^https:/.test(env.SITE_URL || "")) console.error("EMAIL_MOCK=1 상태로 운영 중: 메일이 실제로 발송되지 않습니다");
    if (env.METER) env.METER.ext++;
  } else {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res;
      if (env.METER) env.METER.ext++; // 아침 실행의 외부 호출 몫 (src/morning.js)
      try {
        res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
          // 답장 받을 주소는 MAIL_REPLY_TO 가 설정되어 있을 때만 넣는다
          body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html, ...(replyTo(env) ? { reply_to: replyTo(env) } : {}) }),
        });
      } catch (e) {
        status = `error fetch: ${String(e).slice(0, 150)}`;
        continue;
      }
      if (res.ok) { status = "sent"; break; }
      status = `error ${res.status}: ${(await res.text()).slice(0, 200)}`;
      // 일시적 오류(요청 과다·서버 오류)만 한 번 더 시도
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
        await sleep(Math.min(5, Number(res.headers.get("retry-after")) || 1) * 1000);
      } else break;
    }
  }
  return status;
}
// 본문은 테스트 모드에서만 보관한다 (운영에서는 수신자·제목·결과만 기록)
const outboxStmt = (env, to, subject, html, status, at) => env.DB.prepare("INSERT INTO outbox (to_email,subject,html,status,created_at) VALUES (?,?,?,?,?)").bind(to, subject, env.EMAIL_MOCK === "1" ? html : "", status, at);
export async function sendEmail(env, to, subject, html) {
  const now = new Date().toISOString(), status = await postMail(env, to, subject, html);
  await outboxStmt(env, to, subject, html, status, now).run();
  return status;
}
export const delivered = (status) => status === "sent" || status === "mock";
/** 메일 한 통을 보내고, 발송 기록과 그 뒤의 표시를 D1 batch 한 번으로 적는다 (실행당 D1 질의 한도에서 한 통이 하나만 쓴다).
 *  after(보냈는지) → { need: [못 적으면 같은 메일이 또 나가는 문장], more: [적지 못해도 되는 표시] }.
 *  적기에 실패하면 꼭 필요한 것만 한 번 더 적고, 그래도 안 되면 예외를 던져 발송을 멈춘다 (기록 없이 계속 보내지 않는다) */
async function sendAndMark(env, to, subject, html, after) {
  const now = new Date().toISOString(), status = await postMail(env, to, subject, html), { need = [], more = [] } = after(delivered(status));
  const box = outboxStmt(env, to, subject, html, status, now);
  try { await env.DB.batch([box, ...need, ...more]); } catch { await env.DB.batch([box, ...need]); }
  return status;
}

// 아침 메일 속 공고 링크에 붙는 표시: 이 링크로 돌아온 방문은 새 유입이 아니라 재방문(src=bid-alert)으로 집계된다
const DIGEST_TAG = "?utm_source=bid-alert&amp;utm_medium=email&amp;utm_campaign=digest";
export const DIGEST_COLS = "id,no,ord,kind,name,org,dminstt,ntce_kind,contract_method,award_method,lwlt_rate,presmpt,budget,category,ntce_dt,clse_dt,regions,first_seen,src,licenses,qual,bssamt";
// 참가자격 표시가 하나라도 들어간 메일 아래에 붙는 고정 안내
export const ELIG_NOTE = "참가자격 표시는 공고에 등록된 지역·면허 정보와 입력하신 조건을 비교한 참고용입니다. 실적·신용등급·직접생산·시공능력은 판별하지 않습니다. 입찰 전에 공고문 원문을 꼭 확인하세요.";

// [출시 3] '취소된 공고' 구역 아래의 고정 안내: 공고별 발송 기록이 없어 지금 조건으로 다시 맞춰 본 결과임을 밝힌다
export const CANCEL_NOTE = "지난 메일 뒤에 취소된 공고 가운데 지금 저장된 조건에 맞는 것입니다. 공고별 발송 기록을 남기지 않아 조건으로 다시 맞춰 본 결과이므로, 받지 않으셨던 공고가 섞이거나 조건을 바꾸기 전에 받으신 공고가 빠질 수 있습니다. 취소 사유는 나라장터 원문에서 확인하세요.";
const CANCEL_MAX = 10, CHANGED_MAX = 20;

/** [출시 3] 아침 메일용 정정·취소 자료를 한 번에 읽는다 (D1 batch 1번). 실패하면 빈 값: 메일은 예전 모양으로 나간다
 *  → { chg: Map(bid_id → 풀어 놓은 change 사건), cancels: [{ at, row(취소공고 행), ref(취소 전 마지막 차수 행, 없으면 row) }] } */
export async function digestEvents(env, sinceIso) {
  const out = { chg: new Map(), cancels: [] };
  try {
    const D = env.DB;
    const [c, x, p] = await D.batch([
      D.prepare("SELECT bid_id, detail FROM bid_events WHERE type='change' AND at >= ? ORDER BY at DESC LIMIT 3000").bind(sinceIso),
      D.prepare(`SELECT e.at AS ev_at, ${DIGEST_COLS.split(",").map((k) => `b.${k}`).join(",")} FROM bid_events e JOIN bids b ON b.id = e.bid_id WHERE e.type='cancel' AND e.at >= ? ORDER BY e.at DESC LIMIT 300`).bind(sinceIso),
      D.prepare(`SELECT ${DIGEST_COLS} FROM bids WHERE no IN (SELECT b.no FROM bid_events e JOIN bids b ON b.id = e.bid_id WHERE e.type='cancel' AND e.at >= ?) LIMIT 2000`).bind(sinceIso),
    ]);
    for (const r of c.results || []) { const u = unpackChange(r.detail); if (u) out.chg.set(r.bid_id, u); }
    const byNo = new Map();
    for (const r of p.results || []) { if (!byNo.has(r.no)) byNo.set(r.no, []); byNo.get(r.no).push(r); }
    const seen = new Set();
    for (const r of x.results || []) {
      if (seen.has(r.no) || r.src === "bizinfo" || isPractice(r)) continue;
      seen.add(r.no);
      // 취소 전 마지막 차수 (취소가 새 차수로 오지 않고 같은 행이 바뀐 경우에는 그 행 자체)
      const ref = (byNo.get(r.no) || []).filter((b) => b.ord < r.ord && b.ntce_kind !== "취소공고").sort((a, b) => (a.ord < b.ord ? 1 : -1))[0] || r;
      out.cancels.push({ at: r.ev_at, row: r, ref });
    }
  } catch {}
  return out;
}

// [출시 5] '내 서류함 일정' 구역 아래의 고정 안내
export const SAVED_NOTE = "서류함에 담아 둔 공고입니다. 투찰 마감 3일 전과 1일 전, 참가자격 등록마감 전날에 한 번씩만 알립니다. 일정은 공고에 등록된 값을 옮긴 참고용이며 정정되면 바뀔 수 있으니 공고문을 확인하세요.";
const SAVED_DUE_MAX = 30;
// [기초금액] '서류함 공고의 기초금액' 구역 아래의 고정 안내. 한 메일에 BASIS_MAX 건까지 싣고, 싣지 못한 공고는 표시하지 않아 다음 메일로 간다
export const BASIS_NOTE = "서류함에 담아 둔 공고의 기초금액이 나라장터에 등록되었거나 바뀐 것입니다. 금액마다 한 번만 알립니다. 하한가 범위는 공고에 등록된 기초금액·예비가격 범위·낙찰하한율로 계산한 참고용이고, 예정가격은 개찰 때 추첨으로 정해집니다. 공고문이 우선합니다.";
const BASIS_MAX = 30;
/** [출시 5] 아침 메일용 서류함 자료: 이용 중인 구독이 담아 둔 공고 가운데 곧 마감되거나(4일 안), 최근에 새 차수가 들어왔거나, 취소되었거나,
 *  공고에 적힌 참가자격 등록마감이 오늘·내일인 것 (등록마감이 투찰 마감보다 5일 넘게 앞선 공고도 그 전날에 읽히게),
 *  [기초금액] 마감 전이고 기초금액이 마지막으로 알린 값(bss_for)과 다른 것.
 *  → Map(sub_id → [서류함 행 + 최신 차수 공고 행]). 표가 없거나 실패하면 빈 값: 메일은 예전 모양으로 나간다 */
export async function digestSaved(env, now, sinceKst) {
  try { return groupSaved((await savedStmt(env, now, sinceKst).all()).results); } catch { return new Map(); }
}
function savedStmt(env, now, sinceKst) {
  const cols = DIGEST_COLS.split(",").map((k) => `b.${k}`).join(",");
  const today = kstNowStr(now).slice(0, 10), tomorrow = kstNowStr(new Date(now.getTime() + 864e5)).slice(0, 10);
  const regDay = (col, key) => `(json_valid(b.${col}) AND substr(replace(json_extract(b.${col}, '$.${key}'), 'T', ' '), 1, 10) BETWEEN ?5 AND ?6)`;
  return env.DB.prepare(`SELECT v.sub_id, v.status, v.remind, v.remind_for, v.bss_for, v.created_at AS saved_at, ${cols}, b.openg_dt, b.bss_open_dt, b.rng_lo, b.rng_hi, b.a_amt, b.a_yn, b.bss_at,
    CASE WHEN json_valid(b.raw) THEN json_extract(b.raw, '$.bidQlfctRgstDt') END AS reg_dt
    FROM saved_bids v JOIN bids b ON b.no = v.bid_no AND ${latestOf("b")}
    WHERE v.sub_id IN (SELECT id FROM subs WHERE confirmed=1 AND paid_until > ?1)
      AND ((b.clse_dt >= ?2 AND b.clse_dt <= ?3) OR b.first_seen >= ?4 OR b.ntce_kind = '취소공고'
        OR (b.clse_dt >= ?2 AND (${regDay("qual", "qlfctDt")} OR ${regDay("raw", "bidQlfctRgstDt")}))
        OR (b.bssamt > 0 AND (b.clse_dt >= ?2 OR b.clse_dt = '') AND CAST(b.bssamt AS TEXT) <> v.bss_for AND v.status NOT IN ('drop','done'))) LIMIT 5000`)
    .bind(now.toISOString(), kstNowStr(now), kstNowStr(new Date(now.getTime() + 4 * 864e5)), sinceKst, today, tomorrow);
}
function groupSaved(rows) {
  const out = new Map();
  for (const r of rows || []) {
    if (isPractice(r)) continue; // 연습용 공고는 서류함에 담아 두어도 메일로 알리지 않는다 (서류함 화면에 그렇게 적는다)
    // 원문(raw)은 통째로 읽지 않고 등록마감 한 값만 꺼냈다. 일정 계산(timelineOf)이 읽는 모양으로 돌려 둔다
    r.raw = r.reg_dt ? { bidQlfctRgstDt: r.reg_dt } : {};
    if (!out.has(r.sub_id)) out.set(r.sub_id, []);
    out.get(r.sub_id).push(r);
  }
  return out;
}
/** [투찰 장부] 서류함 자료와 '개찰 결과를 찾아볼 공고'를 질의 한 번(batch)으로 읽고, 결과가 나온 것은 장부에 채운다.
 *  → { savedBy: digestSaved 와 같은 Map, resBy: Map(sub_id → 개찰 결과 목록) }. 장부 표가 없거나 실패하면 서류함만 예전처럼 읽는다 */
async function digestStored(env, now, sinceKst) {
  let r = null;
  try { r = await env.DB.batch([savedStmt(env, now, sinceKst), ...resultStmts(env, now)]); } catch { return { savedBy: await digestSaved(env, now, sinceKst), resBy: new Map() }; }
  return { savedBy: groupSaved(r[0].results), resBy: await digestResults(env, r[1].results, r[2].results, now) };
}

export const REMIND_SUBJECT = "[입찰알리미] 아직 이메일 확인 전입니다 (알림이 시작되지 않았습니다)";
const H2 = 'style="margin:0 0 8px;font-size:19px;color:#16324f"';
const SMALL = 'style="font-size:13px;color:#56616e"';
const EXTRA_LIMIT = 30; // 확인 재안내·조건 넓히기 안내는 하루에 이만큼까지만 (무료 요금제의 요청 수 한도 안에서)

// [낮 발송] 12시·16시(한국 시각) 발송 한 번이 쓰는 몫. 이 실행은 메일만 보낸다 (수집·보고·정리는 하지 않는다).
// 근거: 이 코드가 지키는 무료 요금제의 실행당 한도는 외부 호출·D1 질의 각 50 이다 (src/g2b.js, src/collect/cron.js 의 주석).
//   고정 몫 10회: 운영 키 1 + 구독(시작 자리 포함) 1 + 공고 1 + 정정·취소 1(batch) + 서류함·개찰 결과 후보 1(batch) + 개찰 결과 1(HIST) + 장부 채우기 1(batch) + 기능 스위치 1 + 실행 기록 1 + 시작 자리 적기 1
//   메일 한 통: D1 1회(발송 기록·구독 갱신·표시를 batch 하나로. 적기에 실패하면 한 번 더 하므로 2회로 센다), 외부 호출 1회(일시 오류로 한 번 더 시도하면 2회)
//   참가자격을 판별하는 구독은 회사 정보 1회 + 공고 50건마다 1회(batch)가 더 든다 (판별만 하고 보낼 것이 없으면 이 몫만 든다)
// → 한 번에 20통까지(외부 호출 최대 40회), 구독별 D1 호출은 합쳐서 40회까지. 넉넉히 잡은 값이다 (Cloudflare 의 수치를 새로 정한 것이 아니다).
// 몫이 모자라 넘긴 구독은 상태를 건드리지 않으므로 다음 낮 발송이나 다음 아침 메일이 그대로 이어받는다.
// 순서: 구독 id 순으로 한 바퀴 돌되, 몫이 모자랐던 실행이 마지막으로 살펴본 구독(meta 의 day_cursor) 다음부터 시작한다.
//   → 넘긴 구독이 다음 실행의 맨 앞이 된다. 몫만 쓰고 메일이 나가지 않는 구독(참가자격으로 모두 걸러짐, 발송 실패)이
//     매번 앞자리를 차지해 뒤의 구독이 계속 밀리는 일이 없다 (그런 구독도 살펴본 것으로 치고 자리를 넘긴다).
export const DAY_MAX_MAILS = 20, DAY_D1_BUDGET = 40;
// 낮 발송 크론. wrangler.toml 의 크론 식과 글자까지 같아야 한다 (event.cron 은 설정에 적은 식 그대로 온다). 03:00·07:00 UTC = 한국 12:00·16:00
export const DAY_CRON = "0 3,7 * * *";
// 낮 메일 머리의 한 줄 안내 (마감 임박 알림·서류함 일정은 아침 메일에만 있다)
export const DAY_NOTE = "낮 메일은 지난 메일 뒤에 새로 올라온 공고와 정정·취소만 담습니다. 마감 임박 알림과 서류함 일정은 아침 7시 메일에서 알려 드립니다.";
// 아직 메일을 한 번도 받지 않은 구독의 첫 낮 메일: '지난 메일'이 없으므로 최근 3일 안의 공고를 담는다고 적는다
export const DAY_NOTE_FIRST = "첫 메일이라 최근 3일 안에 올라온 맞춤 공고를 담았습니다. 다음 낮 메일부터는 지난 메일 뒤에 새로 올라온 공고와 정정·취소만 담습니다. 마감 임박 알림과 서류함 일정은 아침 7시 메일에서 알려 드립니다.";
// [기초금액] 서류함 공고의 기초금액 소식이 든 낮 메일의 안내 (위 두 문장의 '새 공고와 정정·취소만'이 틀린 말이 되지 않게)
export const DAY_NOTE_BASIS = "낮 메일은 지난 메일 뒤에 새로 올라온 공고와 정정·취소, 서류함 공고의 기초금액 소식만 담습니다. 마감 임박 알림과 서류함 일정은 아침 7시 메일에서 알려 드립니다.";
export const DAY_NOTE_FIRST_BASIS = "첫 메일이라 최근 3일 안에 올라온 맞춤 공고와 서류함 공고의 기초금액 소식을 담았습니다. 마감 임박 알림과 서류함 일정은 아침 7시 메일에서 알려 드립니다.";
/** 낮 메일 머리의 안내. first: 첫 메일, news: 기초금액 소식이 있음, res: [투찰 장부] 개찰 결과가 있음 (실은 것과 다른 말을 하지 않게) */
export function dayNote({ first = false, news = false, res = false } = {}) {
  if (!res) return news ? (first ? DAY_NOTE_FIRST_BASIS : DAY_NOTE_BASIS) : first ? DAY_NOTE_FIRST : DAY_NOTE;
  const tail = "마감 임박 알림과 서류함 일정은 아침 7시 메일에서 알려 드립니다.";
  return first ? `첫 메일이라 최근 3일 안에 올라온 맞춤 공고와 ${news ? "서류함 공고의 기초금액 소식, " : ""}투찰한 공고의 개찰 결과를 담았습니다. ${tail}`
    : `낮 메일은 지난 메일 뒤에 새로 올라온 공고와 정정·취소${news ? ", 서류함 공고의 기초금액 소식" : ""}, 투찰한 공고의 개찰 결과만 담습니다. ${tail}`;
}

/** 매일 아침: 이용 중인 구독자에게 새 공고 + 마감 임박 공고 발송
 *  [아침 나눠 보내기] opts.run (src/morning.js 가 넘긴다): 07:00 부터 10분마다 도는 실행 하나의 몫과 이어받기 상태.
 *    run.st      { from, at, done, once, sent, fail }: 이번 아침에 어디까지 살펴봤는지. 메일을 보낼 때마다 그 메일의 batch 에 함께 적는다 (run.stmt())
 *    run.room(n) D1 질의 n 번과 메일 한 통이 이 실행의 몫에 들어가는지. 모자라면 멈추고 다음 실행이 st.at 다음 구독부터 이어받는다
 *    run.notice  오늘의 '하루 한 번' 안내가 아직 시작되지 않았는지
 *  run 이 없으면 (시험, 직접 부르기) 몫을 따지지 않고 한 번에 끝까지 보낸다.
 *  잠시 멈춘 구독자(paused_until 이 아직 안 지남)는 아침 메일에서 빠진다. 만료 안내는 멈춤 중에도 보낸다.
 *  구독자 행에는 has_paid(결제 이력), sent_bids(누적 발송 공고 수), nudged(조건 넓히기 안내 발송 여부)가 들어 있다.
 *  아침 메일 뒤에 하루 한 번: 만료 안내(3일 전·마지막 날), 확인 전 신청 재안내(주소당 1회), 조건 넓히기 안내(구독당 1회).
 *
 *  [낮 발송] opts.slot === "day": '하루 3번'(freq=3)을 고른 구독에게만, 지난 메일 뒤에 새로 올라온 공고·정정·취소나 서류함 공고의 기초금액 소식, 투찰한 공고의 개찰 결과가 있을 때만 보낸다.
 *  두 가지 시각을 따로 적는다:
 *    last_sent = 마지막 아침 메일. 아침에만 하는 일(서류함의 '담은 뒤 새 차수', 계정 연결 구역, 조건 넓히기 안내)은 이 값만 본다. 낮 발송은 건드리지 않는다
 *    day_sent  = 마지막 낮 메일. 낮 발송만 적는다
 *  '새 공고·정정·취소'는 아침·낮 모두 둘 중 나중 시각(mark) 뒤의 것만 보낸다 → 낮에 보낸 공고는 다음 아침에 다시 나오지 않고,
 *  발송에 실패했거나 몫이 모자라 넘긴 구독은 시각이 그대로라 다음 발송(낮·아침)에 그대로 들어간다.
 *  낮 발송의 순서는 시각이 아니라 meta 의 day_cursor(지난 실행이 마지막으로 살펴본 구독)로 정한다 — 위 DAY_MAX_MAILS 의 설명.
 *  낮 발송은 closing_upto(마감 임박 재알림 범위)와 서류함의 remind 표시를 바꾸지 않는다. 낮 메일에 없는 것: 마감 임박, 서류함 일정,
 *  계정 연결 구역, 만료 안내, 그 밖의 하루 한 번 안내.
 *  [기초금액] 서류함 공고의 기초금액은 아침·낮 가운데 먼저 나가는 메일이 한 번 알린다. 시각이 아니라 saved_bids.bss_for(마지막으로 알린 금액)로 가르므로
 *  발송 실패·멈춤·넘김이 있어도 빠지지 않고, 알린 뒤 금액이 바뀌면 '변경'으로 한 번 더 알린다.
 *  [투찰 장부] 장부에 적었거나 서류함에서 '참가 예정'·'투찰 완료'로 둔 공고의 개찰 결과도 아침·낮 가운데 먼저 나가는 메일이 한 번만 알린다
 *  (ledger.notified · saved_bids.res_at. 메일이 나간 뒤에만 적는다). 장부의 빈칸 채우기는 메일과 상관없이 결과를 찾은 때 한다. */
export async function sendDigests(env, origin, now = new Date(), opts = {}) {
  const day = opts.slot === "day", run = day ? null : opts.run || null, st0 = run?.st || {};
  const price = Number(env.PRICE || 9900), payDays = Number(env.PAY_DAYS || 30);
  const nowIso = now.toISOString();
  const nowKst = kstNowStr(now);
  const soonKst = kstNowStr(new Date(now.getTime() + 2 * 864e5));
  const today = nowKst.slice(0, 10);
  const pause = () => (env.EMAIL_MOCK !== "1" ? sleep(500) : null); // 메일 서비스 초당 요청 제한 대비
  // 만료 안내 등 '하루 한 번' 묶음이 오늘 이미 나갔는지
  const noticeDue = !day && (run ? run.notice : (await env.DB.prepare("SELECT v FROM meta WHERE k='last_expiry_notice'").first())?.v !== today);
  const { results: subs } = await env.DB.prepare(
    `SELECT subs.*, EXISTS(SELECT 1 FROM orders o WHERE o.sub_id=subs.id AND o.status='paid') AS has_paid
     FROM subs WHERE confirmed=1 AND paid_until > ?1 AND (paused_until IS NULL OR paused_until <= ?1)${
      // 낮 발송: '하루 3번'만. id 순으로 돌되 지난번에 마지막으로 살펴본 구독(day_cursor) 다음부터 (몫이 모자랄 때 같은 구독만 계속 밀리지 않게)
      day ? " AND freq=3 ORDER BY (subs.id <= COALESCE((SELECT v FROM meta WHERE k='day_cursor'),'')), subs.id" : ""}`).bind(nowIso).all();
  let sent = 0, bids = [];
  let tried = 0, used = 0, carried = 0, failed = 0, full = false, cursor = ""; // 낮 발송의 몫 계산 (cursor = 이번 실행이 마지막으로 살펴본 구독)
  let dev = { chg: new Map(), cancels: [] }, savedBy = new Map(), resBy = new Map();
  // 최근 3일 안에 들어온 공고만 후보로 (구독자별 last_sent 로 다시 거름)
  const since = kstNowStr(new Date(now.getTime() - 3 * 864e5));
  const rest = !run ? subs : st0.done ? [] : run.rest(subs); // 이번 아침에 아직 살펴보지 않은 구독
  if (rest.length || (subs.length && (noticeDue || st0.once))) {
    ({ results: bids } = await env.DB.prepare(
      `SELECT ${DIGEST_COLS} FROM bids WHERE (first_seen >= ? OR (clse_dt BETWEEN ? AND ?)) AND ${LATEST}`)
      .bind(since, nowKst, soonKst).all());
    // 기업마당 지원사업은 공고 목록이 아니라 '지원사업' 구역으로 간다. 가상입찰(연습용) 공고는 메일에 싣지 않는다
    bids = bids.filter((b) => b.src !== "bizinfo" && !isPractice(b));
  }
  if (rest.length) {
    // [출시 3] 정정(전후 비교)·취소 사건. 사건 시각은 수집 시각이라 후보 공고의 기간(3일)보다 한 시간 넉넉히 읽는다
    dev = await digestEvents(env, new Date(now.getTime() - 3 * 864e5 - 3600e3).toISOString());
    // [출시 5] 서류함에 담아 둔 공고의 다시 알림 (마감 3일 전·1일 전, 등록마감 전날)과 정정·취소
    // [투찰 장부] 와 투찰한 공고의 개찰 결과 (장부의 빈칸도 여기서 채운다)
    ({ savedBy, resBy } = await digestStored(env, now, since));
    // [WS4] 로그인 계정과 연결된 구독: 사전규격·발주계획·유찰·재입찰 예상·관심 업체·지원사업 구역과 참가자격 거르기
    // (기능 모듈은 설정·플랫폼 모듈을 거쳐 이 파일을 다시 부르므로 여기서 늦게 불러온다)
    // [출시 2] 로그인 없이 면허·시군구를 적어 둔 구독도 참가자격을 판별한다 (구역은 붙지 않는다)
    const linked = rest.filter((s) => s.user_id);
    const self = rest.some((s) => !s.user_id && (s.lic || s.sigungu));
    const digest = linked.length || self ? await import("./features/digest-sections.js") : null;
    // 낮 발송은 구역 자료를 읽지 않는다 (참가자격 판별만 한다)
    const dctx = digest ? await (linked.length && !day ? digest.prepare(env, linked, now) : digest.lightCtx(env, now)).catch(() => null) : null;
    let begun = false; // 이 실행에서 몫을 쓴 구독이 있는지
    for (const s of rest) {
      // [낮 발송] 지난 메일 = 아침 메일(last_sent)과 낮 메일(day_sent) 가운데 나중 것. 새 공고·정정·취소는 이 시각 뒤의 것만 보낸다
      const mark = s.day_sent && s.day_sent > (s.last_sent || "") ? s.day_sent : s.last_sent || "";
      const newKst = mark ? kstNowStr(new Date(mark)) : since;
      // 서류함의 '담은 뒤 새 차수'는 아침 메일에서만 알리므로 마지막 아침 메일 시각으로만 따진다 (낮 발송이 끼어도 빠지지 않는다)
      const lastKst = s.last_sent ? kstNowStr(new Date(s.last_sent)) : since;
      const mine = bids.filter((b) => matches(s, b, nowKst));
      let fresh = mine.filter((b) => b.first_seen > newKst).sort((a, b) => (a.clse_dt > b.clse_dt ? 1 : -1));
      // 마감 임박 재알림은 공고마다 한 번만: 지난번 메일의 48시간 범위(closing_upto)에 들어 있던 공고는 다시 넣지 않는다
      // (낮 메일에는 넣지 않는다. 낮에 새 공고로 보낸 것이 다음 아침에 48시간 안이면 여기에 한 번 들어간다)
      let closing = day ? [] : mine.filter((b) => b.clse_dt >= nowKst && b.clse_dt <= soonKst && !(s.closing_upto && b.clse_dt <= s.closing_upto) && !fresh.includes(b)).sort((a, b) => (a.clse_dt > b.clse_dt ? 1 : -1));
      let secs = [], verdict = () => "", why = () => "";
      // [출시 3] 취소된 공고: 지난 메일 뒤에 취소되었고, 취소 전 차수가 지난 메일 전에 이미 들어와 있었으며(=보냈을 수 있는 공고),
      // 이 구독을 시작하기 3일 전보다 오래된 공고가 아니고, 지금 조건에 맞는 것. 한 번도 메일을 받지 않은 구독에는 넣지 않는다
      const t0 = Date.parse(s.confirmed_at || s.created_at || "");
      const startKst = Number.isFinite(t0) ? kstNowStr(new Date(t0 - 3 * 864e5)) : "";
      // [출시 5] 서류함: 오늘 다시 알릴 공고. 알림 표시는 '어느 일정을 두고 찍었는지'(remind_for)와 함께 적어 두고,
      // 정정으로 일정이 바뀌면 처음부터 다시 따진다 (정정 뒤 첫 메일을 못 받았어도 — 멈춤·발송 실패 — 새 마감의 알림이 빠지지 않는다)
      const mySaved = savedBy.get(s.id) || [];
      const savedNo = new Map(mySaved.map((r) => [r.no, r]));
      const savedKst = (r) => (Number.isFinite(Date.parse(r.saved_at)) ? kstNowStr(new Date(r.saved_at)) : "");
      const due = [];
      for (const r of day ? [] : mySaved) {
        // 담은 뒤에 들어온 차수 = 담은 뒤 새 차수가 올라온 공고 (정정 또는 재공고. 전후 비교 사건이 없을 수도 있다)
        const corrected = r.ntce_kind !== "취소공고" && r.first_seen > lastKst && !!savedKst(r) && r.first_seen > savedKst(r);
        // remind_for 가 비어 있는 예전 행은 새 차수가 들어온 날에 표시를 처음부터 다시 따진다 (이전 방식)
        const key = remindKey(r), have = !r.remind_for && corrected ? 0 : remindHave(r);
        const rem = remindersOf({ ...r, remind: have }, now);
        // 새 차수 소식은 아직 준비 중인 공고에만 알린다: 포기했거나 투찰을 마쳤거나 마감이 지난 공고는 알리지 않는다
        const live = r.status !== "drop" && r.status !== "done" && !!r.clse_dt && r.clse_dt > nowKst;
        if (rem.labels.length || (corrected && live)) due.push({ r, rem, corrected, key, remind: have | rem.bits });
      }
      due.sort((a, b) => (a.r.clse_dt > b.r.clse_dt ? 1 : -1));
      // [기초금액] 아직 알리지 않은 기초금액 (취소·마감·포기·투찰 완료는 빼고). 이번에 일정으로도 나오는 공고는 그 줄에 붙이고, 나머지는 따로 모은다
      const news = mySaved.filter((r) => basisIsNews(r, r.bss_for) && r.ntce_kind !== "취소공고" && r.status !== "drop" && r.status !== "done" && (!r.clse_dt || r.clse_dt > nowKst)).sort((a, b) => (a.clse_dt > b.clse_dt ? 1 : -1));
      const dueRows = new Set(due.slice(0, SAVED_DUE_MAX).map((d) => d.r)), newsBox = news.filter((r) => !dueRows.has(r)).slice(0, BASIS_MAX);
      const newsSent = [...news.filter((r) => dueRows.has(r)), ...newsBox];
      // [투찰 장부] 아직 알리지 않은 개찰 결과. 한 메일에 RESULT_MAX 건까지 싣고, 싣지 못한 것은 표시하지 않아 다음 메일로 간다
      const res = resBy.get(s.id) || [], resSent = res.slice(0, RESULT_MAX);
      // 서류함에 담아 둔 공고가 취소되면 조건과 상관없이 알린다 (담은 뒤, 그리고 지난 메일 뒤의 취소만)
      const savedCancel = (x) => { const v = savedNo.get(x.ref.no) || savedNo.get(x.row.no); return !!v && x.at > mark && x.at > String(v.saved_at || ""); };
      const canceled = dev.cancels.filter((x) => savedCancel(x)
        || (!!mark && x.at > mark && x.ref.first_seen <= newKst && x.ref.first_seen >= startKst && matches(s, x.ref, nowKst, { ignoreState: true })));
      const judging = !!dctx && (!!s.user_id || digest.hasSubProfile(s));
      if (day) {
        if (!fresh.length && !canceled.length && !news.length && !res.length) continue;
        // 이 구독에 드는 D1 호출: 참가자격을 판별하면 회사 정보 1 + 공고 50건마다 1, 메일을 보내면 발송 기록 + 구독 갱신 2.
        // 판별 몫은 판별 전에, 메일 몫(통수·D1 2회)은 판별 뒤 실제로 보낼 때만 센다. 시작할 때는 둘 다 들어갈 자리가 있어야 한다.
        // 한 구독을 넘기면 그 뒤는 모두 넘긴다 (순서를 지켜야 다음 실행이 넘긴 구독부터 시작한다)
        const jcost = judging ? 1 + Math.ceil(fresh.length / 50) : 0;
        if (full || tried >= DAY_MAX_MAILS || used + jcost + 2 > DAY_D1_BUDGET) {
          // 혼자서도 몫을 넘는 구독(새 공고가 아주 많음)은 자리만 넘긴다: 뒤의 구독을 막지 않고, 다음 아침 메일이 이어받는다
          if (!full && !tried && !used) cursor = s.id;
          full = true; carried++; continue;
        }
        used += jcost; cursor = s.id;
      }
      let toJudge = [...fresh, ...closing];
      if (run) {
        // [아침 나눠 보내기] 보낼 것이 없으면 자리만 넘긴다. 몫이 모자라면 여기서 멈추고 다음 실행이 이 구독부터 이어받는다
        if (!toJudge.length && !canceled.length && !due.length && !news.length && !res.length && !(s.user_id && dctx && !dctx.light)) { st0.at = s.id; continue; }
        const jcost = judging ? 1 + Math.ceil(toJudge.length / 50) : 0;
        if (!run.room(jcost + 2)) {
          if (begun || !run.room(judging ? 4 : 2)) return sent;
          toJudge = toJudge.slice(0, 50 * Math.max(1, run.left() - 3)); // 혼자서 몫을 넘는 구독: 들어가는 만큼만 판별하고 보낸다 (맨 앞에서 계속 막히지 않게)
        }
        begun = true; st0.at = s.id;
      }
      if (judging) {
        const ef = await digest.eligFilter(dctx, s, toJudge).catch(() => null);
        if (ef) { fresh = fresh.filter(ef.keep); closing = closing.filter(ef.keep); verdict = ef.verdict; why = ef.why; }
        if (s.user_id && !dctx.light) secs = digest.sectionsFor(dctx, s, origin);
      }
      // [출시 3] 정정된 공고: 새로 들어온 차수에 change 사건이 있는 것. 새 공고와 구역을 나눈다
      const changed = fresh.filter((b) => dev.chg.has(b.id)), brandNew = fresh.filter((b) => !dev.chg.has(b.id));
      if (!fresh.length && !closing.length && !secs.length && !canceled.length && !due.length && !news.length && !res.length) continue;
      // [낮 발송] 여기까지 왔으면 메일을 실제로 보낸다 (참가자격으로 모두 걸러진 구독은 위에서 빠져 메일 몫을 쓰지 않는다)
      if (day) { tried++; used += 2; }
      const leftD = (new Date(s.paid_until) - now) / 864e5;
      const daysLeft = Math.ceil(leftD);
      // 오늘 전용 만료 안내 메일이 따로 가는 사람에게는 아침 메일 안의 만료 상자를 넣지 않는다 (같은 말을 두 번 하지 않게)
      const noticeToday = noticeDue && ((leftD >= 2 && leftD <= 3) || (leftD >= 0 && leftD <= 1));
      const manage = `${origin}/manage/${s.id}`;
      const VL = digest?.VERDICT_LABEL || {};
      const eligNote = (b) => (verdict(b) && verdict(b) !== "unknown" ? `참가자격: ${VL[verdict(b)]}${why(b) ? ` — ${why(b)}` : ""}` : "");
      const chgNote = (b) => { const c = dev.chg.get(b.id); return c ? `정정: ${changeLine(c)}${c.rsn ? ` (공고에 적힌 사유: ${c.rsn.slice(0, 60)})` : ""}` : ""; };
      const noteOf = (b) => [chgNote(b), eligNote(b)];
      // 아직 담지 않은 공고에는 '서류함에 담기' 링크를 붙인다 (공고번호가 주소에 넣을 수 있는 모양일 때만)
      const saveHref = (b) => (!savedNo.has(b.no) && /^[A-Za-z0-9가-힣_.-]{1,60}$/.test(b.no || "") ? `${origin}/save/${s.id}/${encodeURIComponent(b.no)}` : "");
      const table = (rows) => `<table style="width:100%;border-collapse:collapse">${rows.map((b) => bidRowHtml(b, origin, DIGEST_TAG, noteOf(b), saveHref(b))).join("")}</table>`;
      const savedBox = due.length ? `<div style="margin:0 0 20px;padding:12px 14px;border:1px solid #f1d27a;border-radius:8px;background:#fffaf0">
        <h3 style="margin:0 0 2px;font-size:16px;color:#16324f">내 서류함 일정 ${due.length}건</h3>
        <table style="width:100%;border-collapse:collapse">${due.slice(0, SAVED_DUE_MAX).map(({ r, rem, corrected }) => bidRowHtml(r, origin, DIGEST_TAG, [rem.labels.join(" · "), corrected ? chgNote(r) || "담은 뒤 새 차수가 올라온 공고입니다" : "", news.includes(r) ? basisLine(r, r.bss_for) : ""])).join("")}</table>
        ${due.length > SAVED_DUE_MAX ? `<p ${SMALL}>외 ${due.length - SAVED_DUE_MAX}건은 서류함에서 확인하세요.</p>` : ""}
        <p style="margin:8px 0 0;font-size:12px;color:#56616e">${esc(SAVED_NOTE)} <a href="${manage}/saved" style="color:#56616e">서류함 열기</a></p></div>` : "";
      // [기초금액] 모두 처음이면 '공개', 모두 바뀐 것이면 '변경'
      const chgN = news.filter((r) => r.bss_for).length, newsWord = `기초금액 ${!chgN ? "공개" : chgN === news.length ? "변경" : "공개·변경"}`;
      const basisBox = newsBox.length ? `<div style="margin:0 0 20px;padding:12px 14px;border:1px solid #bcd0e6;border-radius:8px;background:#f5f9fd">
        <h3 style="margin:0 0 2px;font-size:16px;color:#16324f">서류함 공고의 ${newsWord} ${newsBox.length}건</h3>
        <table style="width:100%;border-collapse:collapse">${newsBox.map((r) => bidRowHtml(r, origin, DIGEST_TAG, [basisLine(r, r.bss_for), r.bss_open_dt ? `공개일시 ${String(r.bss_open_dt).slice(0, 16)}` : ""])).join("")}</table>
        ${news.length > newsSent.length ? `<p ${SMALL}>외 ${news.length - newsSent.length}건은 다음 메일에서 이어서 알려 드립니다.</p>` : ""}
        <p style="margin:8px 0 0;font-size:12px;color:#56616e">${esc(BASIS_NOTE)} <a href="${manage}/saved" style="color:#56616e">서류함 열기</a></p></div>` : "";
      const resBox = resSent.length ? `<div style="margin:0 0 20px;padding:12px 14px;border:1px solid #c9ced8;border-radius:8px;background:#f8f9fa">
        <h3 style="margin:0 0 2px;font-size:16px;color:#16324f">개찰 결과 ${resSent.length}건</h3>
        <table style="width:100%;border-collapse:collapse">${resSent.map((x) => resultRowHtml(x, origin, DIGEST_TAG)).join("")}</table>
        ${res.length > resSent.length ? `<p ${SMALL}>외 ${res.length - resSent.length}건은 다음 메일에서 이어서 알려 드립니다.</p>` : ""}
        <p style="margin:8px 0 0;font-size:12px;color:#56616e">${esc(RESULT_NOTE)} <a href="${manage}/ledger" style="color:#56616e">투찰 장부 열기</a></p></div>` : "";
      const judged = [...brandNew.slice(0, 50), ...changed.slice(0, CHANGED_MAX), ...closing.slice(0, 20)].some((b) => eligNote(b));
      const H3 = (t, color = "#16324f") => `<h3 style="margin:22px 0 4px;font-size:16px;color:${color}">${t}</h3>`;
      const inSaved = (x) => savedNo.has(x.ref.no) || savedNo.has(x.row.no);
      const cancelRows = canceled.slice(0, CANCEL_MAX).map((x) => { const { row: c, ref: r } = x; return `<tr><td style="padding:10px 4px;border-bottom:1px solid #e5e9ef">
        <div style="font-size:12px;color:#56616e"><b style="color:#b3141f">취소</b> · ${esc(r.kind)} · ${esc(r.dminstt || r.org)}${inSaved(x) ? " · 서류함에 담아 둔 공고" : ""}</div>
        <a href="${origin}/bid/${encodeURIComponent(c.id)}${DIGEST_TAG}" style="display:block;margin:2px 0;font-size:15px;font-weight:700;color:#16324f;text-decoration:none">${esc(r.name)}</a>
        <div style="font-size:13px;color:#1a2430">공고번호 ${esc(r.no)}${r.clse_dt ? ` · 취소 전 마감 ${esc(String(r.clse_dt).slice(0, 16))}` : ""}${r.presmpt ? ` · 추정가격 ${esc(won(r.presmpt))}` : ""}</div></td></tr>`; }).join("");
      const cond = [s.methods ? `낙찰방법 ${cleanMethods(s.methods).map((k) => AWARD_LABEL[k]).join("·")}` : "", s.sigungu && s.region ? `시·군·구 ${s.sigungu}` : "", s.lic ? `면허 ${split(s.lic).length}개` : ""].filter(Boolean).join(" · ");
      const inner = `${savedBox}${basisBox}${resBox}
        ${day ? `<h2 style="margin:0 0 4px;font-size:19px;color:#16324f">낮 소식 · ${[brandNew.length ? `새로 올라온 맞춤 공고 ${brandNew.length}건` : "", changed.length ? `정정된 공고 ${changed.length}건` : "", canceled.length ? `취소된 공고 ${canceled.length}건` : "", news.length ? `서류함 공고의 ${newsWord} ${news.length}건` : "", res.length ? `개찰 결과 ${res.length}건` : ""].filter(Boolean).join(" · ")}</h2><p style="margin:0 0 6px;font-size:13px;color:#56616e">${esc(dayNote({ first: !mark, news: !!news.length, res: !!res.length }))}</p>` : fresh.length ? `<h2 style="margin:0 0 4px;font-size:19px;color:#16324f">오늘의 맞춤 입찰공고 ${fresh.length}건</h2>` : closing.length ? `<h2 style="margin:0 0 4px;font-size:19px;color:#c0392b">곧 마감되는 공고 ${closing.length}건 (48시간 안)</h2>` : `<h2 style="margin:0 0 4px;font-size:19px;color:#16324f">오늘의 입찰 소식</h2>`}
        <p style="margin:0 0 10px;font-size:13px;color:#56616e">내 조건: ${esc(s.keywords)}${s.region ? ` · 소재지 ${esc(s.region)}` : ""}${cond ? ` · ${esc(cond)}` : ""}</p>
        ${fresh.length > 20 ? `<p ${SMALL}>공고가 너무 많다면 <a href="${manage}">제외 키워드나 금액 범위</a>로 줄일 수 있습니다.</p>` : ""}
        ${brandNew.length ? `${changed.length ? H3(`새 공고 ${brandNew.length}건`) : ""}${table(brandNew.slice(0, 50))}` : ""}
        ${brandNew.length > 50 ? `<p>외 ${brandNew.length - 50}건은 <a href="${manage}">내 알림 페이지</a>에서 확인하세요.</p>` : ""}
        ${changed.length ? `${H3(`정정된 공고 ${changed.length}건`, "#8a5a00")}<p style="margin:0 0 4px;font-size:13px;color:#56616e">같은 공고번호의 새 차수가 올라온 공고입니다. 이전 차수와 달라진 항목을 줄마다 적었습니다.</p>${table(changed.slice(0, CHANGED_MAX))}${changed.length > CHANGED_MAX ? `<p ${SMALL}>외 ${changed.length - CHANGED_MAX}건은 <a href="${origin}/?ev=change">최근 정정된 공고</a>에서 확인하세요.</p>` : ""}<p style="margin:8px 0 0;font-size:12px;color:#56616e">${esc(CHANGE_NOTE)}</p>` : ""}
        ${closing.length ? `${fresh.length ? `<h3 style="margin:22px 0 4px;font-size:16px;color:#c0392b">48시간 안에 마감 (${closing.length}건)</h3>` : ""}${table(closing.slice(0, 20))}` : ""}
        ${judged ? `<p style="margin:12px 0 0;font-size:12px;color:#56616e">${esc(ELIG_NOTE)}${s.elig ? " '참가 어려움'으로 판별된 공고는 이 메일에 넣지 않습니다." : ""} <a href="${manage}" style="color:#56616e">조건 고치기</a></p>` : ""}
        ${canceled.length ? `${H3(`취소된 공고 ${canceled.length}건`, "#b3141f")}<table style="width:100%;border-collapse:collapse">${cancelRows}</table>${canceled.length > CANCEL_MAX ? `<p ${SMALL}>외 ${canceled.length - CANCEL_MAX}건이 더 있습니다.</p>` : ""}<p style="margin:8px 0 0;font-size:12px;color:#56616e">${esc(CANCEL_NOTE)}${canceled.some(inSaved) ? " 서류함에 담아 둔 공고는 조건과 상관없이 알립니다." : ""}</p>` : ""}
        ${secs.map((x) => x.html).join("")}
        ${!day && daysLeft <= 3 && !noticeToday ? `<div style="margin-top:20px;padding:14px;border-radius:8px;background:#fff8e1;border:1px solid #f1d27a;font-size:14px"><b>이용 기간이 ${daysLeft}일 남았습니다.</b> 자동결제가 아니라서 직접 연장해야 알림이 이어집니다. ${payDays}일 ${price.toLocaleString("ko-KR")}원이며, 지금 결제해도 남은 기간 뒤에 ${payDays}일이 더해집니다.<br><a href="${manage}" style="font-weight:700;color:#16324f">연장하기</a></div>` : ""}`;
      // 구역이 있으면 제목 끝에 첫 구역을 붙인다. 공고가 없고 구역만 있는 날은 구역이 제목이 된다
      // [출시 3] 정정·취소 건수도 제목에 붙인다. 취소만 있는 날은 취소가 제목이 된다
      const evOnly = `${changed.length ? ` · 정정 ${changed.length}건` : ""}${canceled.length ? ` · 취소 ${canceled.length}건` : ""}`;
      // [출시 5] 서류함 일정 건수도 제목에 붙인다. 서류함 일정만 있는 날은 그것이 제목이 된다
      const rsTail = res.length ? ` · 개찰 결과 ${res.length}건` : "";
      const bsTail = `${news.length ? ` · ${newsWord} ${news.length}건` : ""}${rsTail}`;
      const evTail = `${due.length ? ` · 서류함 일정 ${due.length}건` : ""}${bsTail}${evOnly}`;
      const sec0 = secs[0], secTail = evTail + (sec0 ? ` · ${sec0.title} ${sec0.count}건` : "");
      const subject0 = fresh.length
        ? `[입찰알리미] ${fresh.length === 1 ? fresh[0].name.slice(0, 40) : `${fresh[0].name.slice(0, 24)} 외 ${fresh.length - 1}건`}${closing.length ? ` · 마감임박 ${closing.length}건` : ""}${secTail}`
        : closing.length ? `[입찰알리미] 마감 임박 · ${closing[0].name.slice(0, 24)}${closing.length > 1 ? ` 외 ${closing.length - 1}건` : ""}${secTail}`
        : due.length ? `[입찰알리미] 서류함 일정 · ${due[0].r.name.slice(0, 24)}${due.length > 1 ? ` 외 ${due.length - 1}건` : ""}${bsTail}${evOnly}${sec0 ? ` · ${sec0.title} ${sec0.count}건` : ""}`
        : news.length ? `[입찰알리미] ${newsWord} · ${news[0].name.slice(0, 24)}${news.length > 1 ? ` 외 ${news.length - 1}건` : ""}${rsTail}${evOnly}${sec0 ? ` · ${sec0.title} ${sec0.count}건` : ""}`
        : res.length ? `[입찰알리미] 개찰 결과 · ${res[0].name.slice(0, 24)}${res.length > 1 ? ` 외 ${res.length - 1}건` : ""}${evOnly}${sec0 ? ` · ${sec0.title} ${sec0.count}건` : ""}`
        : !sec0 ? `[입찰알리미] 취소된 공고 ${canceled.length}건 · ${canceled[0].ref.name.slice(0, 30)}`
        : `[입찰알리미] ${sec0.title} ${sec0.count}건${evTail}${secs.length > 1 ? ` · ${secs.slice(1).map((x) => `${x.title} ${x.count}건`).join(" · ")}` : ""}`;
      // [낮 발송] 제목 머리로 아침 메일과 구분한다 (낮에는 마감 임박·서류함 일정·구역이 없어 위 식은 '새 공고', '기초금액', '개찰 결과' 또는 '취소된 공고' 제목이 된다)
      const subject = day ? subject0.replace("[입찰알리미]", "[입찰알리미 낮 소식]") : subject0;
      // 받은편지함 미리보기 줄: 제목에 없는 정보(기관·금액·마감)를 잇는다
      const f0 = fresh[0];
      const pre = f0
        ? [f0.dminstt || f0.org, f0.presmpt ? `추정가격 ${won(f0.presmpt)}` : "", dday(f0.clse_dt, now)].filter(Boolean).join(" · ") + (fresh.length > 1 ? ` 외 ${fresh.length - 1}건` : "")
        : closing.length ? `가장 빠른 마감 ${closing[0].clse_dt.slice(5, 16)} · ${closing[0].name.slice(0, 30)}`
        : [due.length ? (due[0].rem.labels[0] || "담아 둔 공고에 새 차수가 올라왔습니다") : "", news.length ? basisLine(news[0], news[0].bss_for) : "", res.length ? `개찰 결과: ${resultLine(res[0])}` : "", canceled.length ? `공고 ${canceled.length}건이 취소되었습니다` : "", ...secs.map((x) => `${x.title} ${x.count}건`)].filter(Boolean).join(" · ");
      const mail = emailShell(env, inner, day ? `받는 횟수를 '하루 3번'으로 고르셔서 보내는 낮 메일입니다 · ${subFooter(origin, s.id)}` : `이용 기간 ${daysLeft}일 남음 · ${subFooter(origin, s.id)}`, pre);
      // [기초금액] 실제로 실은 공고만 '이 금액까지 알림'으로 적는다 (아침·낮 공통. 발송에 실패하면 적지 않아 다음 메일에 다시 들어간다)
      const bssMarks = newsSent.map((r) => env.DB.prepare("UPDATE saved_bids SET bss_for=? WHERE sub_id=? AND bid_no=?").bind(String(r.bssamt), s.id, r.no));
      // [투찰 장부] 실은 개찰 결과도 메일이 나간 뒤에만 '알림'으로 적는다
      bssMarks.push(...resultMarks(env, s.id, resSent, nowIso));
      // [출시 5] 보낸 다시 알림을 표시해 같은 알림이 두 번 가지 않게 한다 (아침 메일만)
      const marks = due.slice(0, SAVED_DUE_MAX).filter((d) => d.remind !== (Number(d.r.remind) || 0) || d.key !== String(d.r.remind_for || ""))
        .map((d) => env.DB.prepare("UPDATE saved_bids SET remind=?, remind_for=? WHERE sub_id=? AND bid_no=?").bind(d.remind, d.key, s.id, d.r.no));
      // sent_bids: 지금까지 메일로 보낸 새 공고 수(누적). 마감 임박 재알림은 세지 않는다
      // 낮 메일: day_sent 와 누적 건수만 적는다. last_sent·closing_upto·서류함 표시는 아침 메일의 것이라 그대로 둔다
      const upd = day ? env.DB.prepare("UPDATE subs SET day_sent=?, sent_bids=COALESCE(sent_bids,0)+? WHERE id=?").bind(nowIso, Math.min(fresh.length, 50), s.id)
        : env.DB.prepare("UPDATE subs SET last_sent=?, sent_bids=COALESCE(sent_bids,0)+?, closing_upto=? WHERE id=?").bind(nowIso, Math.min(fresh.length, 50), soonKst, s.id);
      // 발송에 실패하면 발송 기록만 적는다: last_sent 와 표시를 그대로 두어 다음 발송 때 다시 보낸다
      await sendAndMark(env, s.email, subject, mail, (ok) => {
        if (ok) { sent++; s[day ? "day_sent" : "last_sent"] = nowIso; } else failed++;
        if (run) st0[ok ? "sent" : "fail"] = (st0[ok ? "sent" : "fail"] || 0) + 1;
        return { need: [...(ok ? [upd] : []), ...(run ? [run.stmt()] : [])], more: ok ? [...marks, ...bssMarks] : [] };
      });
      await pause();
    }
  }
  if (run) st0.done = 1;

  // [낮 발송] 실행마다 한 줄 남긴다 (/admin 의 기록에서 몫이 모자라는지 볼 수 있게). 하루 한 번 묶음은 아침에만 한다
  if (day) {
    // 몫이 모자라 넘긴 구독이 있을 때만 다음 실행의 시작 자리를 적는다 (다 돌았으면 어디서 시작해도 같다)
    if (carried && cursor) await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('day_cursor',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(cursor).run();
    if (subs.length) await (await import("./monitor.js")).logEvent(env, failed ? "warn" : "info", "digest-day", `낮 발송: 대상 ${subs.length}명 · 보냄 ${sent}통 · 실패 ${failed}통 · 다음 발송으로 넘김 ${carried}명`);
    return sent;
  }
  // ---- 아래는 하루에 한 번만 ----
  // once: 여러 번에 나눠 보낼 때 어디까지 했는지. t = 시작한 시각(날짜 범위의 기준), exp = 만료 안내를 마지막으로 보낸 구독, rem·nud = 오늘 보낸 재안내·넓히기 안내 수
  if (!noticeDue && !st0.once) return sent;
  if (run && !run.room(3)) return sent;
  const once = (!noticeDue && st0.once) || { t: nowIso, exp: "", rem: 0, nud: 0 };
  if (run) st0.once = once;
  if (noticeDue) {
    const day1 = env.DB.prepare("INSERT INTO meta (k,v) VALUES ('last_expiry_notice',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(today);
    await (run ? env.DB.batch([day1, run.stmt()]) : day1.run());
    if (run) run.notice = false;
  }
  const at = (d) => new Date(Date.parse(once.t) + d * 864e5).toISOString();
  const keep = () => ({ need: run ? [run.stmt()] : [] });

  // 만료 안내: 3일 전, 그리고 마지막 24시간
  if (once.exp != null) {
    const { results: expiring } = await env.DB.prepare(
      `SELECT id,email,paid_until,keywords,sent_bids,paused_until, EXISTS(SELECT 1 FROM orders o WHERE o.sub_id=subs.id AND o.status='paid') AS has_paid
       FROM subs WHERE confirmed=1 AND (paid_until BETWEEN ?1 AND ?2 OR paid_until BETWEEN ?3 AND ?4) AND id > ?5 ORDER BY id LIMIT 1000`).bind(at(2), at(3), at(0), at(1), once.exp).all();
    for (const s of expiring) {
      if (run && !run.room(2)) return sent;
      once.exp = s.id;
      const until = kstNowStr(new Date(s.paid_until));
      const md = `${+until.slice(5, 7)}월 ${+until.slice(8, 10)}일`;
      const won1 = `${price.toLocaleString("ko-KR")}원`;
      await sendAndMark(env, s.email, `[입찰알리미] ${md}에 알림이 멈춥니다 (자동결제 없음)`,
        emailShell(env, `<h2 ${H2}>${md} ${until.slice(11, 16)}에 알림이 멈춥니다</h2>
          ${s.sent_bids > 0 ? `<p>신청하신 뒤로 조건에 맞는 새 공고 <b>${Number(s.sent_bids).toLocaleString("ko-KR")}건</b>을 보내드렸습니다.</p>` : ""}
          <p>이용 기간이 끝나면 아침 메일이 더 가지 않습니다. 자동결제가 아니라서 요금은 청구되지 않습니다.</p>
          <p>계속 받으려면 ${payDays}일 이용권(${won1}, 1회 결제)을 결제해 주세요. 지금 결제해도 남은 기간 뒤에 ${payDays}일이 더해지고, 저장한 조건은 그대로입니다.</p>
          ${emailButton(`${origin}/manage/${s.id}`, `${payDays}일 더 받기 · ${won1}`)}
          <p ${SMALL}>더 받지 않으시려면 아무것도 하지 않으셔도 됩니다.</p>`,
          subFooter(origin, s.id), "자동결제가 아니라서 요금은 청구되지 않습니다. 계속 받으려면 직접 연장해 주세요."), keep);
      await pause();
    }
    once.exp = null;
  }

  // 확인 전 신청 재안내: 신청 후 12시간~2.5일 지난 미확인 주소에 한 번만.
  // reminded 컬럼(신청 건)과 발송 기록(주소)을 함께 보아, 같은 주소로 다시 신청해도 두 번 가지 않는다
  if (run && !run.room(4)) return sent;
  const { results: pend } = await env.DB.prepare(
    `SELECT id, email, keywords, MAX(created_at) AS latest FROM subs
     WHERE confirmed=0 AND COALESCE(reminded,0)=0 AND created_at BETWEEN ?1 AND ?2
       AND NOT EXISTS (SELECT 1 FROM subs c WHERE c.email=subs.email AND (c.confirmed=1 OR c.reminded=1))
       AND NOT EXISTS (SELECT 1 FROM outbox x WHERE x.to_email=subs.email AND x.subject=?3)
     GROUP BY email ORDER BY latest LIMIT ${Math.max(0, EXTRA_LIMIT - once.rem)}`).bind(at(-2.5), at(-0.5), REMIND_SUBJECT).all();
  for (const p of pend) {
    if (run && !run.room(3)) return sent;
    once.rem++;
    // 보내기 전에 표시한다: 발송이 실패하더라도 확인 전 주소에는 다시 시도하지 않는다
    await env.DB.prepare("UPDATE subs SET reminded=1 WHERE email=? AND confirmed=0").bind(p.email).run();
    await sendAndMark(env, p.email, REMIND_SUBJECT, emailShell(env, `
      <h2 ${H2}>알림이 아직 시작되지 않았습니다</h2>
      <p>신청하신 맞춤 입찰공고 알림은 이메일 확인이 끝나야 시작됩니다. 아래 버튼을 눌러 확인을 마쳐 주세요.</p>
      <p style="font-size:14px">신청한 조건: <b>${esc(p.keywords.slice(0, 60))}</b></p>
      ${emailButton(`${origin}/confirm/${p.id}`, "이메일 확인하고 시작하기")}
      <p ${SMALL}>신청한 적이 없다면 그대로 두세요. 신청 후 7일이 지나면 신청 정보가 자동으로 삭제되며, 이 안내는 다시 보내지 않습니다. 지금 바로 지우려면 아래 '신청 취소' 링크를 누르세요.</p>`,
      pendFooter(origin, p.id), "확인 버튼을 눌러야 알림이 시작됩니다. 신청한 적이 없다면 그대로 두세요."), keep);
    await pause();
  }

  // 조건 넓히기 안내: 확인 후 3일 넘게 한 통도 받지 못한 구독자에게 한 번만 (nudged).
  // 지난 24시간 동안 수집된 새 공고가 없으면(수집 장애 가능) 보내지 않는다. 장애를 '공고가 없었다'고 말하지 않기 위해서다
  const dayAgoKst = kstNowStr(new Date(now.getTime() - 864e5));
  if (bids.some((b) => b.first_seen >= dayAgoKst)) {
    const quiet = subs.filter((s) => !s.nudged && !s.last_sent && !s.day_sent && s.paid_until > at(1) && (s.confirmed_at || s.created_at) < at(-3)
      && !bids.some((b) => b.first_seen >= since && matches(s, b, nowKst))).slice(0, Math.max(0, EXTRA_LIMIT - once.nud));
    for (const s of quiet) {
      if (run && !run.room(2)) return sent;
      once.nud++;
      const amt = [s.min_amt ? `${won(s.min_amt)} 이상` : "", s.max_amt ? `${won(s.max_amt)} 이하` : ""].filter(Boolean).join(" ");
      await sendAndMark(env, s.email, "[입찰알리미] 최근 3일 동안 조건에 맞는 새 공고가 없었습니다", emailShell(env, `
        <h2 ${H2}>알림은 정상 작동 중입니다</h2>
        <p>지난 3일 동안 아래 조건에 맞는 새 공고가 올라오지 않아 메일을 보내지 않았습니다.</p>
        <p style="font-size:14px">내 조건: 키워드 <b>${esc(s.keywords.slice(0, 100))}</b>${s.excludes ? ` · 제외 ${esc(s.excludes.slice(0, 60))}` : ""}${s.region ? ` · 소재지 ${esc(s.region)}` : ""}${amt ? ` · 추정가격 ${esc(amt)}` : ""}</p>
        <p style="margin-bottom:4px"><b>공고를 더 받으려면</b></p>
        <ul style="padding-left:18px;margin:4px 0;font-size:14px"><li>키워드를 짧게 줄여 보세요. "건물청소용역"보다 "청소"에 더 많은 공고가 걸립니다.</li><li>비슷한 말을 쉼표로 함께 넣어 보세요. 예: 청소, 미화, 위생관리</li><li>금액 범위나 제외 키워드가 있다면 줄여 보세요.</li>${s.methods ? "<li>받을 낙찰방법을 골라 두셨습니다. 고른 것을 줄이면 모든 낙찰방법의 공고를 받습니다.</li>" : ""}</ul>
        ${emailButton(`${origin}/manage/${s.id}`, "조건 고치기")}
        <p ${SMALL}>지금 조건이 맞다면 그대로 두세요. 해당 공고가 올라오는 날 아침에 보내드립니다. 이 안내는 한 번만 보냅니다.</p>`,
        subFooter(origin, s.id), "알림은 정상 작동 중입니다. 키워드를 넓히면 받을 공고가 늘어납니다."),
        (ok) => ({ need: [...(ok ? [env.DB.prepare("UPDATE subs SET nudged=1 WHERE id=?").bind(s.id)] : []), ...keep().need] }));
      await pause();
    }
  }
  if (run) st0.once = null;
  return sent;
}
