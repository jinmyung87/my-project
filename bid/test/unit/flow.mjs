// [WS2] 테스트 도구: 쿠키를 기억하는 작은 클라이언트와 목 로그인 (카카오·구글). 단위 테스트(Worker 를 Node 에서 직접)와 e2e(실제 서버) 둘 다 쓴다.
//   const cl = client(fetchFn, base)        fetchFn(url, init) → Response (리다이렉트는 따라가지 않는다)
//   await login(cl, "kakao", "900001", { next: "/admin", reauth: true })  → 마지막 응답 (303)
// 이 파일은 테스트가 아니다.
export function client(fetchFn, base) {
  const jar = new Map();
  const cl = {
    base, jar,
    cookie: () => [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
    async req(path, init = {}) {
      const url = /^https?:/.test(path) ? path : base + path;
      const headers = { "user-agent": "Mozilla/5.0 (Windows NT 10.0) wstest", ...(init.headers || {}) };
      const ck = cl.cookie();
      if (ck && !("cookie" in headers)) headers.cookie = ck;
      const res = await fetchFn(url, { redirect: "manual", ...init, headers });
      for (const sc of res.headers.getSetCookie?.() || []) {
        const [kv, ...attrs] = sc.split(";");
        const i = kv.indexOf("="), k = kv.slice(0, i).trim(), v = kv.slice(i + 1).trim();
        if (/max-age=0\b/i.test(attrs.join(";")) || v === "") jar.delete(k); else jar.set(k, v);
      }
      return res;
    },
    get: (p, h = {}) => cl.req(p, { headers: h }),
    // 폼 POST. csrf:true 면 세션의 토큰을 _csrf 로 넣는다 (페이지의 data-csrf 에서 읽은 값)
    form: (p, o = {}, h = {}) => cl.req(p, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...h }, body: new URLSearchParams(o).toString() }),
    async csrf(path = "/account") {
      const t = await (await cl.get(path)).text();
      const m = /data-csrf="([0-9a-f]{32})"/.exec(t);
      return m ? m[1] : "";
    },
  };
  return cl;
}

// 목 로그인 전체 흐름: /login/<p> → /__mock/<p>/authorize → /auth/<p>/callback. 단계별 응답도 돌려준다
export async function login(cl, provider, id, { next = "", reauth = false, email = "", extra = {} } = {}) {
  const q = new URLSearchParams({ ...(next ? { next } : {}), ...(reauth ? { reauth: "1" } : {}) });
  const start = await cl.get(`/login/${provider}?${q}`);
  if (start.status !== 302) return { start };
  const auth = new URL(start.headers.get("location"));
  if (provider === "kakao") { auth.searchParams.set("mock_id", id); if (email) auth.searchParams.set("mock_email", email); }
  else { auth.searchParams.set("mock_sub", id); if (email) auth.searchParams.set("mock_email", email); auth.searchParams.set("mock_name", "구글사용자"); }
  for (const [k, v] of Object.entries(extra)) auth.searchParams.set(k, v);
  const az = await cl.req(auth.toString());
  if (az.status !== 302) return { start, az };
  const cb = await cl.req(az.headers.get("location"));
  return { start, az, cb, authUrl: auth };
}
