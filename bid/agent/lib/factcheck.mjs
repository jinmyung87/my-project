// 코드 사실 확인 (LLM 없음). 명세 3.6 step 6.
// - 초안의 숫자·기관명·인증/자격명 중 RFP·회사자료에 없는 것을 ⟦근거 없음: …⟧ 로 감싸고 목록으로 돌려준다.
// - "당사 제안 목표" 가 붙은 문장의 숫자는 감싸지 않고 "약속(고객 승인 필요)" 목록에 넣는다.
// - {{실적#n}} 은 회사자료의 실적 문장으로 바꾼다.
// - 허용 목록을 통과하지 못한 링크는 글자만 남긴다.
import { checkUrl } from "./netguard.mjs";

const PROTECT_RE = /(<!--[\s\S]*?-->|\[(?:RFP|과업지시서|확인 필요|제안요청서|붙임|별지)[^\]\n]*\]|`[^`\n]*`|⟦[^⟧]*⟧|^#{1,6} [^\n]*$|^\s*\|[\s:|-]+\|\s*$)/gm;

/** 보호 구간을 건드리지 않고 나머지에만 fn 적용 */
function mapUnprotected(text, fn) {
  let out = "", last = 0;
  for (const m of text.matchAll(PROTECT_RE)) {
    out += fn(text.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + fn(text.slice(last));
}

const UNIT_MUL = { 억: 1e8, 만: 1e4, 천: 1e3, 조: 1e12 };
const norm = (s) => String(s).replace(/,/g, "").replace(/\.0+$/, "").replace(/^0+(?=\d)/, "");

/** 출처 글에서 숫자 값 집합을 만든다 (단위 환산 포함) */
export function numberSet(sourceText) {
  const set = new Set();
  for (const m of String(sourceText).matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(조|억|천|만)?/g)) {
    const raw = norm(m[1]);
    set.add(raw);
    const v = Number(raw);
    if (Number.isFinite(v)) {
      set.add(String(v));
      if (m[2]) set.add(String(Math.round(v * UNIT_MUL[m[2]])));
    }
  }
  return set;
}

function numberKnown(set, raw, unit) {
  const r = norm(raw);
  if (set.has(r)) return true;
  const v = Number(r);
  if (!Number.isFinite(v)) return false;
  if (set.has(String(v))) return true;
  if (unit && UNIT_MUL[unit] && set.has(String(Math.round(v * UNIT_MUL[unit])))) return true;
  return false;
}

// 숫자: 영문·하이픈이 붙은 ID(MAR-009), 절 번호(2.1, Ⅲ-2) 는 제외
const NUM_RE = /(?<![A-Za-z0-9_\-.Ⅰ-Ⅻ])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(?![\d.]*[A-Za-z_-]\d)(\s*(?:%|퍼센트|조|억|천|만|원|명|개월|개|건|회|시간|분|일|년|주|쪽|페이지|대|식|종|점|배|MM|M\/M))?/g;
const ORG_RE = /(?:㈜|\(주\)|주식회사)\s?[가-힣A-Za-z0-9]{2,20}|[가-힣A-Za-z0-9]{2,20}(?:\s?주식회사|㈜)|[가-힣]{2,20}(?:공사|공단|재단|협회|연구원|진흥원|위원회|교육청|대학교|사업소|시청|구청|군청|도청)(?![가-힣])/g;
const CERT_RE = /ISO\s?\/?\s?(?:IEC\s?)?\d{4,5}(?:-\d)?|CMMI(?:\s?(?:Level|레벨)\s?\d)?|GS\s?인증(?:\s?\d등급)?|[가-힣A-Za-z0-9]{2,20}(?:인증서|인증|기술사|산업기사|기사)(?![가-힣])/g;
const NOT_CERT = ["확인", "본인", "사용자", "인증서버", "이중인증", "다중인증", "공동인증", "간편인증", "보안인증", "기사", "산업기사", "기술사"];

function contextOf(text, idx, len) {
  const s = Math.max(0, idx - 30), e = Math.min(text.length, idx + len + 30);
  return text.slice(s, e).replace(/\s+/g, " ").trim();
}

/** 허용 목록을 통과하지 못한 링크를 글자로 바꾼다 */
export function stripLinks(md, allowHosts) {
  let removed = 0;
  const ok = (u) => { try { checkUrl(u, allowHosts); return true; } catch { return false; } };
  let t = String(md).replace(/\[([^\]\n]*)\]\(([^)\s]+)[^)]*\)/g, (m, label, href) => {
    if (ok(href)) return m;
    removed++;
    return label;
  });
  t = t.replace(/(?<![(\[<"'])\b(?:https?|ftp|javascript|data|file):[^\s)<>"'\]]+/gi, (u) => {
    if (ok(u)) return u;
    removed++;
    return "[링크 삭제]";
  });
  return { text: t, removed };
}

/** {{실적#n}} → 회사자료 실적 문장 */
export function replaceRefs(md, profile) {
  const records = Array.isArray(profile?.records) ? profile.records : Array.isArray(profile?.track_record) ? profile.track_record : [];
  const staff = Array.isArray(profile?.staff) ? profile.staff : [];
  let replaced = 0, missing = 0;
  const fmtRec = (r) => [r.title || r.name, r.org && `(${r.org})`, r.year && `${r.year}`, r.amount && `${Number(r.amount).toLocaleString("ko-KR")}원`, r.role].filter(Boolean).join(" ");
  const fmtStaff = (s) => [s.role, s.grade, s.cert, s.years && `경력 ${s.years}년`].filter(Boolean).join(", ");
  const text = String(md).replace(/\{\{\s*(실적|인력|인증)\s*#\s*(\d{1,3})\s*\}\}/g, (m, kind, n) => {
    const i = Number(n) - 1;
    const pick = (arr) => arr.find((x) => String(x?.id) === n) || arr[i];
    if (kind === "실적") { const r = pick(records); if (r) { replaced++; return fmtRec(r); } }
    if (kind === "인력") { const s = pick(staff); if (s) { replaced++; return fmtStaff(s); } }
    if (kind === "인증") { const c = pick(Array.isArray(profile?.certs) ? profile.certs : profile?.certifications || []); if (c) { replaced++; return typeof c === "string" ? c : c.name || JSON.stringify(c); } }
    missing++;
    return `⟦근거 없음: ${kind}#${n} 없음⟧`;
  });
  return { text, replaced, missing };
}

/**
 * 사실 확인.
 * sources: { rfp: string, profile: object|string, extra?: string }
 * → { text, flagged: [{kind, value, context}], commitments: [{value, context}], links_removed, refs_replaced, refs_missing }
 */
export function factCheck(md, sources = {}, { allowHosts = ["www.g2b.go.kr"], minNumber = 10 } = {}) {
  const profileText = typeof sources.profile === "string" ? sources.profile : JSON.stringify(sources.profile || {});
  const srcText = `${sources.rfp || ""}\n${profileText}\n${sources.extra || ""}`;
  const srcCompact = srcText.replace(/\s+/g, "");
  const nums = numberSet(srcText);
  const flagged = [], commitments = [];

  const refs = replaceRefs(md, typeof sources.profile === "object" ? sources.profile : safeParse(profileText));
  const links = stripLinks(refs.text, allowHosts);
  let text = links.text;

  text = mapUnprotected(text, (seg) => {
    // 문장 단위로 "당사 제안 목표" 여부를 본다
    return seg.replace(/[^\n.!?。]*[.!?。]?/g, (sent) => {
      if (!sent) return sent;
      const isCommit = /당사\s?제안\s?목표/.test(sent);
      let s = sent.replace(NUM_RE, (m, raw, unitPart, idx, whole) => {
        const unit = (unitPart || "").trim();
        const v = Number(norm(raw));
        if (!unit && v < minNumber) return m;               // 작은 번호(목록 번호 등)는 넘어간다
        if (unit !== "%" && !unit && /^(19|20)\d{2}$/.test(norm(raw)) && nums.has(norm(raw))) return m;
        if (numberKnown(nums, raw, unit.replace(/원|개월|개|건|회|시간|분|일|년|주|쪽|페이지|대|식|종|점|배|명|%|퍼센트|MM|M\/M/g, "").trim())) return m;
        if (isCommit) { commitments.push({ value: m.trim(), context: contextOf(whole, idx, m.length) }); return m; }
        flagged.push({ kind: "숫자", value: m.trim(), context: contextOf(whole, idx, m.length) });
        return `⟦근거 없음: ${m.trim()}⟧${/\s$/.test(m) ? " " : ""}`;
      });
      s = s.replace(ORG_RE, (m, idx, whole) => {
        if (srcCompact.includes(m.replace(/\s+/g, ""))) return m;
        flagged.push({ kind: "기관·업체", value: m, context: contextOf(whole, idx, m.length) });
        return `⟦근거 없음: ${m}⟧`;
      });
      s = s.replace(CERT_RE, (m, idx, whole) => {
        if (NOT_CERT.includes(m) || NOT_CERT.some((w) => m.endsWith(w) && m.length <= w.length + 1)) return m;
        if (srcCompact.includes(m.replace(/\s+/g, ""))) return m;
        flagged.push({ kind: "인증·자격", value: m, context: contextOf(whole, idx, m.length) });
        return `⟦근거 없음: ${m}⟧`;
      });
      return s;
    });
  });
  return { text, flagged, commitments, links_removed: links.removed, refs_replaced: refs.replaced, refs_missing: refs.missing };
}

function safeParse(s) { try { return JSON.parse(s); } catch { return {}; } }
