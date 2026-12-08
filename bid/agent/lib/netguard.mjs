// 첨부파일 다운로드 보호 (SSRF 방지). 명세 3.7.
// - https 만, 허용 목록의 호스트만, 아이디·비밀번호가 든 주소 거절
// - DNS 결과 중 하나라도 내부망·루프백·링크로컬·CGNAT·멀티캐스트면 거절, 검사한 주소로만 접속(고정)
// - 리다이렉트는 직접 따라가며 매번 다시 검사, 최대 3번
// - 전체 60초, 받는 중에 크기 상한 확인
import https from "node:https";
import dns from "node:dns";
import net from "node:net";

export const BASE_ALLOW = ["www.g2b.go.kr"];

export class GuardError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; }
}

function v4ToInt(ip) { return ip.split(".").reduce((a, b) => (a << 8) + (Number(b) & 255), 0) >>> 0; }
function inV4(ip, cidr) {
  const [base, bits] = cidr.split("/");
  const mask = bits === "0" ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask);
}
const V4_BLOCK = ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24",
  "192.0.2.0/24", "192.168.0.0/16", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4", "255.255.255.255/32"];

/** 내부·특수 주소면 true */
export function isBlockedIp(ip) {
  const s = String(ip || "").replace(/^\[|\]$/g, "").split("%")[0];
  if (net.isIPv4(s)) return V4_BLOCK.some((c) => inV4(s, c));
  if (net.isIPv6(s)) {
    const low = s.toLowerCase();
    if (low === "::" || low === "::1") return true;
    const mapped = low.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/) || low.match(/^::(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedIp(mapped[1]);
    if (/^::ffff:/.test(low)) return true;               // 16진 표기 IPv4-mapped 도 막는다
    const first = parseInt(low.split(":")[0] || "0", 16);
    if ((first & 0xfe00) === 0xfc00) return true;        // fc00::/7
    if ((first & 0xffc0) === 0xfe80) return true;        // fe80::/10
    if ((first & 0xff00) === 0xff00) return true;        // ff00::/8 멀티캐스트
    if (low.startsWith("64:ff9b:")) return true;         // NAT64 (내부 v4 우회 방지)
    if (low.startsWith("2001:db8:")) return true;
    return false;
  }
  return true; // IP 가 아니면 막는다
}

/** 주소 모양 검사. → URL 객체 (문제가 있으면 throw) */
export function checkUrl(u, allowHosts = BASE_ALLOW) {
  let url;
  try { url = new URL(String(u)); } catch { throw new GuardError("url", "주소 형식이 아닙니다"); }
  if (url.protocol !== "https:") throw new GuardError("scheme", "https 주소만 받습니다");
  if (url.username || url.password) throw new GuardError("cred", "계정 정보가 든 주소는 받지 않습니다");
  if (url.port && url.port !== "443") throw new GuardError("port", "443 이외의 포트는 받지 않습니다");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIP(host)) throw new GuardError("ip", "IP 주소로 된 주소는 받지 않습니다");
  const allow = new Set(allowHosts.map((h) => String(h).toLowerCase().trim()).filter(Boolean));
  if (!allow.has(host)) throw new GuardError("host", `허용 목록에 없는 호스트: ${host.slice(0, 80)}`);
  return url;
}

/** 이름을 풀고 모든 주소를 검사. → { address, family } (첫 번째 주소로 고정) */
export async function resolveSafe(host, lookup = dns.promises.lookup) {
  let addrs;
  try { addrs = await lookup(host, { all: true, verbatim: true }); } catch (e) { throw new GuardError("dns", `이름 풀기 실패: ${host}`); }
  if (!Array.isArray(addrs)) addrs = [addrs];
  if (!addrs.length) throw new GuardError("dns", `주소 없음: ${host}`);
  for (const a of addrs) if (isBlockedIp(a.address)) throw new GuardError("private", `내부망 주소로 풀립니다: ${host}`);
  return addrs[0];
}

/**
 * 안전하게 내려받는다.
 * opts: { allowHosts, maxBytes=100MB, timeoutMs=60000, maxRedirects=3, lookup, request (시험용 주입), headers }
 * → { buf, finalUrl, status, contentType, contentDisposition, hops: [url...] }
 */
export async function fetchGuarded(u, opts = {}) {
  const { allowHosts = BASE_ALLOW, maxBytes = 100 * 1024 * 1024, timeoutMs = 60000, maxRedirects = 3,
    lookup = dns.promises.lookup, request = https.request, headers = {} } = opts;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const hops = [];
  try {
    let url = checkUrl(u, allowHosts);
    for (let hop = 0; ; hop++) {
      hops.push(url.href);
      const pinned = await resolveSafe(url.hostname, lookup);
      const res = await once(request, url, pinned, headers, ac.signal);
      if (res.status >= 300 && res.status < 400 && res.headers.location) {
        res.stream.resume?.();
        if (hop + 1 > maxRedirects) throw new GuardError("redirects", "리다이렉트가 너무 많습니다");
        url = checkUrl(new URL(res.headers.location, url).href, allowHosts);
        continue;
      }
      if (res.status !== 200) { res.stream.resume?.(); throw new GuardError("status", `HTTP ${res.status}`); }
      const declared = Number(res.headers["content-length"] || 0);
      if (declared > maxBytes) { res.stream.destroy?.(); throw new GuardError("size", "파일이 너무 큽니다"); }
      const buf = await collect(res.stream, maxBytes, ac.signal);
      return { buf, finalUrl: url.href, status: res.status, contentType: String(res.headers["content-type"] || ""),
        contentDisposition: String(res.headers["content-disposition"] || ""), hops };
    }
  } catch (e) {
    if (ac.signal.aborted && !(e instanceof GuardError)) throw new GuardError("timeout", "시간 초과");
    throw e;
  } finally { clearTimeout(timer); }
}

function once(request, url, pinned, headers, signal) {
  return new Promise((resolve, reject) => {
    const req = request({
      protocol: "https:", hostname: url.hostname, servername: url.hostname, port: 443,
      path: url.pathname + url.search, method: "GET", signal,
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) bid-agent", accept: "*/*", ...headers },
      // 검사한 주소로만 접속한다 (검사 후 DNS 가 바뀌는 공격 방지)
      lookup: (_h, o, cb) => {
        if (typeof o === "function") cb = o;
        if (o && o.all) cb(null, [{ address: pinned.address, family: pinned.family }]);
        else cb(null, pinned.address, pinned.family);
      },
    }, (res) => resolve({ status: res.statusCode, headers: res.headers, stream: res }));
    req.on("error", (e) => reject(signal.aborted ? new GuardError("timeout", "시간 초과") : e));
    req.end();
  });
}

function collect(stream, maxBytes, signal) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    const onAbort = () => { stream.destroy?.(); reject(new GuardError("timeout", "시간 초과")); };
    signal.addEventListener("abort", onAbort, { once: true });
    stream.on("data", (d) => {
      n += d.length;
      if (n > maxBytes) { stream.destroy?.(); signal.removeEventListener("abort", onAbort); reject(new GuardError("size", "파일이 너무 큽니다")); return; }
      chunks.push(d);
    });
    stream.on("end", () => { signal.removeEventListener("abort", onAbort); resolve(Buffer.concat(chunks)); });
    stream.on("error", (e) => { signal.removeEventListener("abort", onAbort); reject(e); });
  });
}
