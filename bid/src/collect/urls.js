// [WS1] 첨부·외부 주소 허용 목록 (명세 3.7). Worker 는 attach·prespecs.files 를 쓸 때와 외부 링크를 그릴 때 이 검사를 쓴다.
// PC 에이전트(lib/netguard.mjs)는 여기에 더해 DNS 로 사설 주소를 막는다.
// 규칙: https 만, 계정 정보·포트 없음, 호스트가 허용 목록에 정확히 있음, IP 주소 호스트는 거절.

export const BASE_HOSTS = ["www.g2b.go.kr"];

// 출처별 첨부·원문 도메인. 켜진 출처(settings.agency_sources)의 도메인만 허용 목록에 들어간다. [verify] 실제 응답의 주소로 확인 필요
export const SOURCE_HOSTS = Object.freeze({
  g2b: ["www.g2b.go.kr"],
  lh: ["ebid.lh.or.kr"],
  d2b: ["www.d2b.go.kr"],
  kogas: ["ebid.kogas.or.kr"],
  kwater: ["ebid.kwater.or.kr"],
  self: [],
  bizinfo: ["www.bizinfo.go.kr"],
});

const HOST_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const isIpHost = (h) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.startsWith("[") || /^\d+$/.test(h) || /^0x/i.test(h);

// "a.go.kr, b.or.kr" 같은 문자열(또는 배열) → 정리된 호스트 배열. 형식이 틀린 값은 버린다
export function parseHosts(v) {
  const list = Array.isArray(v) ? v : String(v || "").split(/[\s,]+/);
  return [...new Set(list.map((h) => String(h).trim().toLowerCase()).filter((h) => HOST_RE.test(h) && !isIpHost(h)))];
}

// 기본 + 켜진 출처 + 관리자가 더한 호스트
export function allowedHosts(sources = [], extra = "") {
  const out = new Set(BASE_HOSTS);
  for (const s of [].concat(sources || [])) for (const h of SOURCE_HOSTS[String(s).trim()] || []) out.add(h);
  for (const h of parseHosts(extra)) out.add(h);
  return [...out];
}

export function isAllowedAttachUrl(u, extraHosts = []) {
  if (typeof u !== "string" || u.length > 2000 || /[\x00-\x20\x7f\\]/.test(u)) return false;
  let url;
  try { url = new URL(u); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  if (isIpHost(host)) return false;
  return BASE_HOSTS.includes(host) || [].concat(extraHosts || []).map((h) => String(h).toLowerCase()).includes(host);
}

// [{n,u,...}] 목록에서 허용되지 않은 주소를 뺀다 → { list, rejected }
export function filterAttach(list, hosts = []) {
  const out = [];
  let rejected = 0;
  for (const a of Array.isArray(list) ? list : []) {
    if (a && isAllowedAttachUrl(a.u, hosts)) out.push(a);
    else rejected++;
  }
  return { list: out, rejected };
}
