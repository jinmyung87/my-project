import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { fetchGuarded, checkUrl, isBlockedIp, GuardError } from "../lib/netguard.mjs";

const ALLOW = ["www.g2b.go.kr", "ebid.lh.or.kr", "evil.example.kr"];
// 가짜 DNS: 이름 → 주소
const DNS = { "www.g2b.go.kr": "203.250.1.10", "ebid.lh.or.kr": "211.1.2.3", "evil.example.kr": "192.168.0.5", "v6.example.kr": "::1" };
const lookup = async (h) => (DNS[h] ? [{ address: DNS[h], family: DNS[h].includes(":") ? 6 : 4 }] : Promise.reject(new Error("NXDOMAIN")));

/** 가짜 https.request: routes[path] = { status, headers, body } */
function fakeRequest(routes, seen = []) {
  return (opts, cb) => {
    seen.push({ host: opts.hostname, path: opts.path, lookup: opts.lookup });
    const r = routes[`${opts.hostname}${opts.path}`] || { status: 404, body: "" };
    const req = { on() { return req; }, end() { setImmediate(() => { const s = Readable.from(r.chunks || [Buffer.from(r.body || "")]); s.statusCode = r.status; s.headers = r.headers || {}; cb(s); }); } };
    return req;
  };
}
const codeOf = async (p) => { try { await p; return "ok"; } catch (e) { return e instanceof GuardError ? e.code : `other:${e.message}`; } };

test("netguard: 주소 모양 검사 (http, 허용 안 된 호스트, IP, 계정 정보)", () => {
  const c = (u) => { try { checkUrl(u, ALLOW); return "ok"; } catch (e) { return e.code; } };
  assert.equal(c("http://www.g2b.go.kr/a.hwp"), "scheme");
  assert.equal(c("https://attacker.com/a.hwp"), "host");
  assert.equal(c("https://127.0.0.1/a"), "ip");
  assert.equal(c("https://[::1]/a"), "ip");
  assert.equal(c("https://user:pw@www.g2b.go.kr/a"), "cred");
  assert.equal(c("https://www.g2b.go.kr:8443/a"), "port");
  assert.equal(c("https://www.g2b.go.kr/a.hwp"), "ok");
});

test("netguard: 내부 주소 판별", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.5.5", "192.168.1.1", "169.254.1.1", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "fc00::1", "fe80::1", "::ffff:10.0.0.1"]) assert.equal(isBlockedIp(ip), true, ip);
  for (const ip of ["203.250.1.10", "8.8.8.8", "2001:4860::8888"]) assert.equal(isBlockedIp(ip), false, ip);
});

test("netguard: 내부망으로 풀리는 이름은 거절 (10.x, 192.168, ::1)", async () => {
  const req = fakeRequest({});
  assert.equal(await codeOf(fetchGuarded("https://evil.example.kr/a", { allowHosts: ALLOW, lookup, request: req })), "private");
  assert.equal(await codeOf(fetchGuarded("https://v6.example.kr/a", { allowHosts: [...ALLOW, "v6.example.kr"], lookup, request: req })), "private");
  const lk10 = async () => [{ address: "10.0.0.7", family: 4 }];
  assert.equal(await codeOf(fetchGuarded("https://www.g2b.go.kr/a", { allowHosts: ALLOW, lookup: lk10, request: req })), "private");
});

test("netguard: 내려받기 성공 + 검사한 주소로 고정 접속", async () => {
  const seen = [];
  const r = await fetchGuarded("https://www.g2b.go.kr/f.hwp", { allowHosts: ALLOW, lookup, request: fakeRequest({ "www.g2b.go.kr/f.hwp": { status: 200, body: "HELLO", headers: { "content-type": "application/octet-stream" } } }, seen) });
  assert.equal(r.buf.toString(), "HELLO");
  await new Promise((res) => seen[0].lookup("www.g2b.go.kr", {}, (e, addr) => { assert.equal(addr, "203.250.1.10"); res(); }));
});

test("netguard: 192.168 로 가는 리다이렉트 거절, 4번째 리다이렉트 거절", async () => {
  const r1 = fakeRequest({ "www.g2b.go.kr/a": { status: 302, headers: { location: "https://evil.example.kr/x" } } });
  assert.equal(await codeOf(fetchGuarded("https://www.g2b.go.kr/a", { allowHosts: ALLOW, lookup, request: r1 })), "private");
  const r2 = fakeRequest({ "www.g2b.go.kr/a": { status: 302, headers: { location: "http://www.g2b.go.kr/b" } } });
  assert.equal(await codeOf(fetchGuarded("https://www.g2b.go.kr/a", { allowHosts: ALLOW, lookup, request: r2 })), "scheme");
  const chain = {};
  for (let i = 0; i < 5; i++) chain[`www.g2b.go.kr/r${i}`] = { status: 302, headers: { location: `/r${i + 1}` } };
  chain["www.g2b.go.kr/r3"] = { status: 302, headers: { location: "/r4" } };
  chain["www.g2b.go.kr/r4"] = { status: 200, body: "too far" };
  assert.equal(await codeOf(fetchGuarded("https://www.g2b.go.kr/r0", { allowHosts: ALLOW, lookup, request: fakeRequest(chain) })), "redirects");
  // 3번까지는 된다
  const ok = { "www.g2b.go.kr/r1": { status: 302, headers: { location: "/r2" } }, "www.g2b.go.kr/r2": { status: 302, headers: { location: "/r3" } }, "www.g2b.go.kr/r3": { status: 302, headers: { location: "/r4" } }, "www.g2b.go.kr/r4": { status: 200, body: "ok" } };
  assert.equal((await fetchGuarded("https://www.g2b.go.kr/r1", { allowHosts: ALLOW, lookup, request: fakeRequest(ok) })).buf.toString(), "ok");
});

test("netguard: 크기 상한 (선언값과 받는 중 모두)", async () => {
  const big = fakeRequest({ "www.g2b.go.kr/big": { status: 200, headers: { "content-length": "999999" }, body: "x" } });
  assert.equal(await codeOf(fetchGuarded("https://www.g2b.go.kr/big", { allowHosts: ALLOW, lookup, request: big, maxBytes: 100 })), "size");
  const stream = fakeRequest({ "www.g2b.go.kr/s": { status: 200, chunks: [Buffer.alloc(60), Buffer.alloc(60)] } });
  assert.equal(await codeOf(fetchGuarded("https://www.g2b.go.kr/s", { allowHosts: ALLOW, lookup, request: stream, maxBytes: 100 })), "size");
});
