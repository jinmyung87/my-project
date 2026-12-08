// [WS4] 참가자격 판별 (순수 함수, DB 를 읽지 않는다)
//   judge(bid, profile, extras, now) → { verdict, labels:[{k,t}], partial }
//     verdict: ok (참가 가능해 보임) | check (확인 필요) | no (참가 어려움) | unknown (판별할 정보 부족)
//     labels[].k: ok | check | no   — 화면·메일에 그대로 나열한다
//   bid    : bids 행 (regions, licenses, qual(JSON 문자열 또는 객체), clse_dt)
//   profile: company_profiles 를 풀어 둔 객체 (parseProfile) + sanction_to(제재 끝나는 날, 있으면)
//   extras : { licenses: bid_licenses 행, regions: bid_regions 행, incl: { 면허이름: [포함되는 면허 이름] } }
// 규칙 (명세 5.1)
//   지역: 전국 → 통과. 시도·시군구 행 가운데 하나라도 회사 소재지와 맞으면 통과. 지역의무 공동도급은 '확인'.
//   면허: 같은 그룹(lmtGrpNo) 안은 하나만 있으면 되고(OR), 그룹끼리는 모두 맞아야 한다(AND) [verify].
//         면허를 다 입력했다(lic_complete)고 한 회사만 '참가 어려움', 아니면 '확인 필요'.
//   확인 표시: PQ, TP, 실적 제한, 지명 경쟁, 물품분류 제한, 직접생산(제조), 면허 행 없는 업종 제한.
//   바로 막힘: 참가자격 등록 마감이 지남, 부정당업자 제재 기간 중.
//   다른 기관 공고(src 가 g2b 가 아님): 지역·면허·자격 정보를 받지 못한 경우가 많다. 정보가 없으면 '제한 없음'이 아니라
//         '판별 정보 부족'(unknown)으로 두고 원문을 보라고 한다. '지역 제한 없음'은 나라장터 공고에서 지역이 비었거나 전국일 때만.
import { shortRegion } from "../collect/region.js";

export const VERDICT_LABEL = { ok: "참가 가능해 보임", check: "확인 필요", no: "참가 어려움", unknown: "판별 정보 부족" };
export const NO_INFO_TEXT = "이 기관 공고는 자격 정보를 받지 못했습니다. 원문을 확인하세요";
export const DISCLAIMER = "참가자격 판별은 공고 데이터와 입력한 회사 정보로 만든 참고용입니다. 입찰 전에 원문 공고의 자격 조건을 꼭 확인하세요.";

const parse = (v, d) => { if (v == null || v === "") return d; if (typeof v === "object") return v; try { return JSON.parse(v); } catch { return d; } };
const arr = (v) => (Array.isArray(v) ? v : []);
// 비교용: 띄어쓰기·괄호·가운뎃점 없애고 소문자
export const normName = (s) => String(s || "").replace(/\([^)]*\)/g, "").replace(/[\s·.,ㆍ\-_/]/g, "").toLowerCase();
const codeOf = (s) => (String(s || "").match(/\b\d{4}\b/) || [""])[0];
const kstNow = (now) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");

/** company_profiles 행 → 판별에 쓰는 모양 (JSON 칸을 푼다). 행이 없으면 null */
export function parseProfile(row) {
  if (!row) return null;
  const lic = arr(parse(row.licenses, [])).map((x) => (typeof x === "string" ? { name: x, code: codeOf(x) } : { name: String(x?.name || ""), code: String(x?.code || codeOf(x?.name)) })).filter((x) => x.name);
  return {
    ...row,
    licenses: lic, lic_complete: row.lic_complete ? 1 : 0,
    industries: arr(parse(row.industries, [])).map(String), products: arr(parse(row.products, [])).map(String), certs: arr(parse(row.certs, [])).map(String),
    records: arr(parse(row.records, [])), staff: arr(parse(row.staff, [])),
    sido: String(row.sido || ""), sigungu: String(row.sigungu || ""),
  };
}

// 회사가 이 면허(이름·코드·허용 업종 목록)를 가졌는지
function hasLicense(profile, row, incl = {}) {
  const want = normName(row.name), wantCode = codeOf(row.name);
  const permit = String(row.permit || "");
  const permitCodes = permit.match(/\b\d{4}\b/g) || [];
  const permitNames = permit.split(/[,/|]/).map(normName).filter(Boolean);
  for (const l of profile.licenses) {
    const n = normName(l.name), c = l.code || codeOf(l.name);
    if (!n && !c) continue;
    if (c && (c === wantCode || permitCodes.includes(c))) return true;
    if (n && want && (n === want || (n.length >= 3 && (want.includes(n) || n.includes(want))))) return true;
    if (n && permitNames.includes(n)) return true;
    // 포함 면허 (예: 종합공사업이 일부 전문공사를 포함) — indstryty.incl 로 넘겨받는다
    if (arr(incl[l.name]).some((x) => normName(x) === want)) return true;
  }
  return false;
}

export function judge(bid, profile, extras = {}, now = new Date()) {
  const labels = [];
  const add = (k, t) => labels.push({ k, t });
  const q = parse(bid?.qual, {}) || {};
  const nowKst = kstNow(now);
  let partial = false;

  // 바로 막히는 조건
  const qd = String(q.qlfctDt || "").replace("T", " ");
  if (qd && /^\d{4}-\d{2}-\d{2}/.test(qd) && (qd.length <= 10 ? qd + " 23:59:59" : qd) < nowKst) add("no", `참가자격 등록 마감(${qd.slice(0, 16)})이 지났습니다`);
  if (profile?.sanction_to && profile.sanction_to >= nowKst.slice(0, 10)) add("no", `부정당업자 제재 기간입니다(${profile.sanction_to}까지)`);

  // 지역
  let regs = arr(extras.regions).map((r) => ({ raw: r.raw || r.sido, sido: shortRegion(r.sido || r.raw), sigungu: String(r.sigungu || "").trim() }));
  if (!regs.length && bid?.regions) regs = String(bid.regions).split(",").map((s) => s.trim()).filter(Boolean).map((r) => ({ raw: r, sido: shortRegion(r), sigungu: "" }));
  // 다른 기관 공고: 지역·면허·자격 정보가 하나도 없으면 판별하지 않는다 (검사하지 않은 것을 '가능'으로 보이지 않게)
  const otherSrc = !!bid?.src && bid.src !== "g2b";
  const hasQual = q && typeof q === "object" && Object.keys(q).length > 0;
  const hasLic = arr(extras.licenses).length > 0 || !!String(bid?.licenses || "").trim();
  if (otherSrc && !regs.length && !hasLic && !hasQual) {
    add("check", NO_INFO_TEXT);
    return { verdict: labels.some((l) => l.k === "no") ? "no" : "unknown", labels, partial };
  }
  if (!regs.length && otherSrc) add("check", "이 기관 공고는 참가 지역 정보를 받지 못했습니다. 원문을 확인하세요");
  else if (!regs.length || regs.some((r) => r.sido === "전국" || /전국/.test(r.raw))) add("ok", "지역 제한 없음");
  else if (!profile?.sido) add("check", `참가 지역(${regs.map((r) => r.raw).join(", ")}) 제한이 있습니다. 회사 소재지를 입력하면 판별합니다`);
  else {
    const same = regs.filter((r) => r.sido === profile.sido);
    const hit = same.find((r) => !r.sigungu || (profile.sigungu && normName(r.sigungu) === normName(profile.sigungu)));
    if (hit) add("ok", `참가 지역 ${hit.raw}에 해당합니다`);
    else if (same.length && !profile.sigungu) add("check", `참가 지역이 ${same.map((r) => r.raw).join(", ")}입니다. 시군구를 입력하면 판별합니다`);
    else add("no", `참가 지역(${regs.map((r) => r.raw).join(", ")}) 밖입니다`);
  }
  if (arr(q.jvRgn).length) add("check", `지역의무 공동도급(${arr(q.jvRgn).join(", ")}${q.jvRt ? ` ${q.jvRt}%` : ""})이 있습니다`);

  // 면허
  const rows = arr(extras.licenses);
  const groups = new Map();
  for (const r of rows) { const g = String(r.grp || "1"); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
  if (!groups.size && bid?.licenses) groups.set("1", String(bid.licenses).split(",").map((s) => ({ name: s.trim() })).filter((x) => x.name));
  if (groups.size) {
    if (!profile?.licenses?.length) add("check", "업종(면허) 제한이 있습니다. 보유 면허를 입력하면 판별합니다");
    else {
      const missing = [...groups.values()].filter((g) => !g.some((r) => hasLicense(profile, r, extras.incl || {})));
      partial = missing.length > 0 && missing.length < groups.size;
      if (!missing.length) add("ok", "업종(면허) 조건을 갖췄습니다");
      else {
        const need = missing.map((g) => g.map((r) => r.name).join(" 또는 ")).join(", 그리고 ");
        add(profile.lic_complete ? "no" : "check", `필요한 면허: ${need}`);
      }
    }
  } else if (Number(q.ind) === 1) add("check", "업종 제한이 있는데 면허 목록이 없습니다. 원문을 확인하세요");

  // 확인 표시
  const FLAGS = [["pq", "PQ(사전심사) 대상입니다"], ["tp", "기술능력평가 대상입니다"], ["arslt", "실적 제한이 있습니다"], ["dsgnt", "지명경쟁입니다"], ["prdct", "물품분류 제한이 있습니다"], ["mnfct", "직접생산(제조) 조건이 있습니다"]];
  for (const [k, t] of FLAGS) if (Number(q[k]) === 1) add("check", t);

  const verdict = labels.some((l) => l.k === "no") ? "no" : labels.some((l) => l.k === "check") ? "check"
    : labels.some((l) => l.k === "ok") && profile ? "ok" : "unknown";
  return { verdict, labels, partial };
}

/** 목록·메일용 짧은 배지 글 */
export const badgeText = (verdict) => VERDICT_LABEL[verdict] || "";
