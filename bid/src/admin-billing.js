// 관리 페이지: 운영 키 넣기(/admin/keys 위쪽)와 결제 관리(/admin/billing).
// 값은 settings_secrets 에 암호화해 저장하고 runtime-keys.js 가 요청마다 env 위에 덮어쓴다. 화면에는 비밀 값의 끝자리만 보인다.
import { csrfField, loginProviders } from "./http.js";
import { esc, kstNowStr, bizInfo } from "./util.js";
import { putSecret, deleteSecret, hasEncKey } from "./crypto.js";
import { KEY_GROUPS, BILLING_KEYS, BIZ_FIELDS, KEY_DEFS, checkKey, invalidateRuntime } from "./runtime-keys.js";

const dt = (iso) => (iso ? esc(kstNowStr(new Date(iso)).slice(0, 16)) : "-");
const won = (n) => `${Number(n || 0).toLocaleString("ko-KR")}원`;
const maskPhone = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 10 ? `${d.slice(0, 3)}-****-${d.slice(-4)}` : d ? "****" : "-"; };
const okBadge = (on, yes = "됨", no = "안 됨") => (on ? `<span class="st ok">${yes}</span>` : `<span class="st warn">${no}</span>`);

// ---------------------------------------------------------------- 키 상태
/** 이름마다 { saved:{last4,updated_at}|null, cloud:boolean, value:string(비밀 아닌 것만) } */
export function keyStates(env, secrets) {
  const saved = Object.fromEntries((secrets || []).map((s) => [s.name, s]));
  const fromAdmin = new Set(env.__fromAdmin || []);
  const out = {};
  for (const [name, d] of Object.entries(KEY_DEFS)) {
    // 로그인한 사람에게는 광고를 끄느라 ADSENSE_CLIENT 를 비우므로(index.js) 비우기 전 값을 본다
    const raw = name === "ADSENSE_CLIENT" && "__ADSENSE_CLIENT" in env ? env.__ADSENSE_CLIENT : env[name];
    const cur = typeof raw === "string" ? raw.trim() : "";
    out[name] = { saved: saved[name] || null, cloud: !!cur && !fromAdmin.has(name), value: d.secret ? "" : cur };
  }
  return out;
}
function stateText(st, def) {
  if (st.saved) return `<span class="st ok">저장됨</span> <span class="muted">${def.secret ? `…${esc(st.saved.last4)} · ` : ""}${dt(st.saved.updated_at)}</span>`;
  if (st.cloud) return '<span class="st ok">Cloudflare 값 사용 중</span>';
  return '<span class="st warn">비어 있음</span>';
}
function keyField(env, def, st) {
  const id = `k-${def.name}`;
  const ph = st.saved || st.cloud ? (def.secret ? "바꿀 때만 새 값을 넣습니다" : "") : def.hint || "";
  return `<div class="kf"><label for="${id}">${esc(def.label)} <span class="muted code">${esc(def.name)}</span></label>
    <div class="kf-st" id="st-${def.name}">${stateText(st, def)}</div>
    <input id="${id}" name="${esc(def.name)}" ${def.secret ? 'type="password" autocomplete="new-password"' : `type="text" value="${esc(st.value)}"`} spellcheck="false" placeholder="${esc(ph)}"></div>`;
}
function delButtons(env, defs, states, back) {
  const del = defs.filter((d) => states[d.name].saved);
  if (!del.length) return "";
  return `<details class="kdel"><summary>저장한 값 지우기</summary>${del.map((d) => `<form class="inline" method="post" action="/admin/api/keys" data-confirm="${esc(d.label)} 값을 지울까요?">${csrfField(env)}<input type="hidden" name="op" value="delete"><input type="hidden" name="name" value="${esc(d.name)}"><input type="hidden" name="back" value="${esc(back)}"><button class="btn xs danger">${esc(d.label)} 지우기</button></form>`).join(" ")}
    <p class="muted">지우면 Cloudflare 에 같은 이름의 값이 있을 때 그 값을 씁니다.</p></details>`;
}
const KEY_CSS = `.kf{margin:10px 0}.kf label{display:block;font-weight:600}.kf-st{font-size:14px;margin:2px 0 4px}.kf input{width:100%;max-width:520px}
.kdel{margin-top:10px}.kdel summary{cursor:pointer;color:var(--ink-2);font-size:14px}.ready{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:8px 0}
.ready div{border:1px solid var(--rule-2,#ddd);border-radius:6px;padding:8px 10px}.ready b{display:block;font-size:14px;color:var(--ink-2);font-weight:500}
.money{display:flex;flex-wrap:wrap;gap:8px 24px;margin:6px 0 4px}.money em{font-style:normal;display:block;font-size:13px;color:var(--ink-2)}.money span{font-size:20px;font-weight:700}`;
export { KEY_CSS };

/** /admin/keys 위쪽: 묶음별 입력 칸 */
export function runtimeKeySections(env, states) {
  const noKey = hasEncKey(env) ? "" : '<div class="notice err">APP_ENC_KEY 가 없어 저장할 수 없습니다.</div>';
  return `${noKey}<section class="card" id="keys-intro"><h2>운영 키 넣기</h2><p>여기서 넣고 <b>저장</b>을 누르면 1분 안에 사이트에 적용됩니다. Cloudflare 대시보드는 쓰지 않아도 됩니다. 칸을 비워 두면 지금 값을 그대로 둡니다.</p>
    <p class="muted">결제(페이앱)·요금·사업자 정보는 <a href="/admin/billing">결제 관리</a>에서 넣습니다.</p></section>`
    + KEY_GROUPS.map((g) => `<section class="card" id="grp-${g.id}"><h2>${esc(g.title)}</h2><p class="muted">${esc(g.desc)}${g.link ? ` <a href="${esc(g.link[1])}" target="_blank" rel="noopener">${esc(g.link[0])} ↗</a>` : ""}</p>
      <form method="post" action="/admin/api/keys" autocomplete="off">${csrfField(env)}<input type="hidden" name="op" value="save"><input type="hidden" name="group" value="${g.id}"><input type="hidden" name="back" value="/admin/keys">
        ${g.keys.map((d) => keyField(env, d, states[d.name])).join("")}
        <p><button class="btn" id="save-${g.id}">저장</button></p></form>${delButtons(env, g.keys, states, "/admin/keys")}</section>`).join("");
}

/** 관리자 비밀번호 바꾸기 칸 (비밀번호 로그인 계정일 때만) */
export function passwordSection(env) {
  if (env.USER?.provider !== "local") return "";
  return `<section class="card" id="pw-card"><h2>관리자 비밀번호 바꾸기</h2>
    <form method="post" action="/admin/api/password" autocomplete="off">${csrfField(env)}
      <label for="pw-cur">지금 비밀번호</label><input id="pw-cur" name="cur" type="password" autocomplete="current-password" required>
      <label for="pw-new">새 비밀번호 <span class="hint">10자 이상</span></label><input id="pw-new" name="pw" type="password" autocomplete="new-password" required minlength="10">
      <label for="pw-new2">새 비밀번호 확인</label><input id="pw-new2" name="pw2" type="password" autocomplete="new-password" required minlength="10">
      <p><button class="btn" id="pw-save">비밀번호 바꾸기</button></p></form>
    <p class="muted">바꾸면 다른 기기에 열려 있던 관리자 로그인은 끊깁니다.</p></section>`;
}

// ---------------------------------------------------------------- 결제 관리
export async function billingData(env, url) {
  const safe = async (p, d) => { try { return await p; } catch { return d; } };
  const kst = new Date(Date.now() + 9 * 3600e3);   // 한국 시각으로 몇 년 몇 월인지
  const monthStart = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), 1) - 9 * 3600e3).toISOString();  // 한국 시각 이번 달 1일 0시
  const nowIso = new Date().toISOString();
  const sum = (where, ...a) => safe(env.DB.prepare(`SELECT COUNT(*) n, COALESCE(SUM(price),0) s FROM orders WHERE ${where}`).bind(...a).first(), { n: 0, s: 0 });
  const [month, total, refunded, pending] = await Promise.all([
    sum("status='paid' AND paid_at >= ?", monthStart), sum("status='paid'"), sum("status='refunded'"), sum("status='pending' AND created_at >= ?", new Date(Date.now() - 864e5).toISOString()),
  ]);
  const orders = await safe(env.DB.prepare(`SELECT o.id, o.price, o.days, o.status, o.phone, o.created_at, o.paid_at, s.email FROM orders o LEFT JOIN subs s ON s.id = o.sub_id
    ORDER BY o.created_at DESC LIMIT 100`).all().then((r) => r.results), []);
  const counts = await safe(env.DB.prepare(`SELECT
      SUM(CASE WHEN confirmed=1 AND paid_until > ?1 THEN 1 ELSE 0 END) live,
      SUM(CASE WHEN confirmed=1 AND paid_until > ?1 AND EXISTS (SELECT 1 FROM orders o WHERE o.sub_id = subs.id AND o.status='paid') THEN 1 ELSE 0 END) paying,
      COUNT(*) n FROM subs`).bind(nowIso).first(), { live: 0, paying: 0, n: 0 });
  const q = String(url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 120);
  const subs = await safe(env.DB.prepare(`SELECT s.id, s.email, s.confirmed, s.paid_until, s.created_at, s.freq, EXISTS (SELECT 1 FROM orders o WHERE o.sub_id = s.id AND o.status='paid') paid
    FROM subs s ${q ? "WHERE s.email LIKE ? ESCAPE '\\'" : ""} ORDER BY s.created_at DESC LIMIT 30`).bind(...(q ? [`%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`] : [])).all().then((r) => r.results), []);
  return { month, total, refunded, pending, orders, counts, subs, q };
}

export function billingBody(env, url, d, states) {
  const b = bizInfo(env);
  const payOk = ["PAYAPP_USERID", "PAYAPP_LINKKEY", "PAYAPP_LINKVAL"].every((k) => String(env[k] || "").trim());
  const mailOk = !!String(env.RESEND_API_KEY || "").trim();
  const loginOk = loginProviders(env).length > 0;
  const ready = !b.placeholder && payOk;
  const origin = (env.SITE_URL || env.ORIGIN || "").replace(/\/$/, "");
  const ST = { pending: ["", "결제 대기"], paid: ["ok", "결제 완료"], refunded: ["warn", "환불"], canceled: ["", "취소"] };
  const orderRows = d.orders.length ? d.orders.map((o) => { const [c, t] = ST[o.status] || ["", o.status]; return `<tr><td>${dt(o.created_at)}</td><td>${esc(o.email || "(삭제된 알림)")}</td><td class="n">${won(o.price)}</td><td class="n">${esc(o.days)}일</td><td><span class="st ${c}">${esc(t)}</span></td><td>${dt(o.paid_at)}</td><td class="code">${esc(maskPhone(o.phone))}</td></tr>`; }).join("")
    : '<tr><td colspan="7" class="muted">아직 결제가 없습니다.</td></tr>';
  const subRows = d.subs.length ? d.subs.map((s) => {
    const live = s.confirmed && s.paid_until && Date.parse(s.paid_until) > Date.now();
    return `<tr><td>${esc(s.email)}</td><td>${s.confirmed ? (live ? `<span class="st ok">${s.paid ? "유료" : "체험"} 이용 중</span>` : '<span class="st">끝남</span>') : '<span class="st warn">메일 확인 전</span>'}${Number(s.freq) === 3 ? ' <span class="muted">하루 3번</span>' : ""}</td><td>${dt(s.paid_until)}</td><td>${dt(s.created_at)}</td>
      <td>${s.confirmed ? `<form class="inline" method="post" action="/admin/api/billing">${csrfField(env)}<input type="hidden" name="op" value="extend"><input type="hidden" name="id" value="${esc(s.id)}"><input name="days" value="30" size="3" inputmode="numeric" aria-label="연장 일수">일 <button class="btn xs">기간 더하기</button></form>` : '<span class="muted">메일 확인 뒤 조정</span>'}
      ${live ? `<form class="inline" method="post" action="/admin/api/billing" data-confirm="${esc(s.email)} 의 이용 기간을 지금 끝낼까요?">${csrfField(env)}<input type="hidden" name="op" value="end"><input type="hidden" name="id" value="${esc(s.id)}"><button class="btn xs danger">지금 끝내기</button></form>` : ""}</td></tr>`; }).join("")
    : `<tr><td colspan="5" class="muted">${d.q ? "찾는 이메일이 없습니다." : "아직 신청이 없습니다."}</td></tr>`;
  const pay = BILLING_KEYS.filter((k) => k.name.startsWith("PAYAPP_")), price = BILLING_KEYS.filter((k) => ["PRICE", "PAY_DAYS", "TRIAL_DAYS"].includes(k.name));
  const field = (def) => keyField(env, def, states[def.name]);
  return `<section class="card" id="ready"><h2>결제 받을 준비</h2>
      <div class="ready"><div><b>사업자 정보</b>${okBadge(!b.placeholder, "입력됨", "필요")}</div><div><b>페이앱 키</b>${okBadge(payOk, "입력됨", "필요")}</div>
        <div><b>메일 발송 키</b>${okBadge(mailOk, "입력됨", "필요")}</div><div><b>회원 로그인</b>${okBadge(loginOk, "켜짐", "꺼짐 (선택)")}</div></div>
      <p>${ready ? '<span class="st ok">결제를 받을 수 있습니다</span>' : '<span class="st warn">아직 결제를 받지 않습니다</span> 사업자 정보와 페이앱 키를 넣으면 열립니다.'}${mailOk ? "" : " 메일 발송 키가 없으면 알림 메일과 결제 확인 메일이 나가지 않습니다 (<a href=\"/admin/keys#grp-mail\">키에서 넣기</a>)."}</p></section>
    <section class="card" id="sales"><h2>매출</h2><div class="money"><div><em>이번 달 결제</em><span>${won(d.month.s)}</span> <span class="muted">${esc(d.month.n)}건</span></div>
      <div><em>지금까지 결제</em><span>${won(d.total.s)}</span> <span class="muted">${esc(d.total.n)}건</span></div><div><em>환불</em><span>${won(d.refunded.s)}</span> <span class="muted">${esc(d.refunded.n)}건</span></div>
      <div><em>이용 중 (유료 / 전체)</em><span>${esc(d.counts.paying || 0)} / ${esc(d.counts.live || 0)}</span></div></div>
      <p class="muted">환불은 <a href="https://seller.payapp.kr" target="_blank" rel="noopener">페이앱 판매자 페이지 ↗</a>에서 결제를 취소하면 여기와 이용 기간에 자동으로 반영됩니다.</p></section>
    <section class="card" id="biz"><h2>사업자 정보</h2><p class="muted">사이트 맨 아래, 약관, 결제 화면에 나옵니다. 상호·대표자·사업자등록번호·문의 이메일이 있어야 알림 신청과 결제가 열립니다. 통신판매업 신고 전이면 그 칸은 비워 둡니다.</p>
      <form method="post" action="/admin/api/billing" autocomplete="off">${csrfField(env)}<input type="hidden" name="op" value="biz">
        <div class="grid2">${BIZ_FIELDS.map(([k, label]) => `<div class="kf"><label for="biz-${k}">${esc(label)}</label><input id="biz-${k}" name="${k}" value="${esc(b[k] || "")}" spellcheck="false"${k === "regno" ? ' placeholder="123-45-67890"' : ""}${k === "email" ? ' type="email"' : ""}></div>`).join("")}</div>
        <p><button class="btn" id="save-biz">사업자 정보 저장</button></p></form>${delButtons(env, [KEY_DEFS.BIZ_INFO], states, "/admin/billing")}</section>
    <section class="card" id="payapp"><h2>페이앱 연동</h2><p class="muted">페이앱 판매자 페이지 &gt; 설정 &gt; 연동정보에서 아이디, 연동 KEY, 연동 VALUE 를 복사해 넣습니다. 결제 통보 주소는 결제마다 자동으로 보냅니다: <span class="code">${esc(origin)}/api/payapp/feedback</span></p>
      <form method="post" action="/admin/api/billing" autocomplete="off">${csrfField(env)}<input type="hidden" name="op" value="keys"><input type="hidden" name="set" value="payapp">${pay.map(field).join("")}
        <p><button class="btn" id="save-payapp">페이앱 저장</button></p></form>${delButtons(env, pay, states, "/admin/billing")}</section>
    <section class="card" id="price"><h2>요금</h2><p class="muted">지금: ${esc(env.PAY_DAYS || 30)}일 ${won(env.PRICE || 9900)}, 무료 체험 ${esc(env.TRIAL_DAYS || 7)}일. 바꾼 값은 새로 여는 결제와 새 체험부터 적용되고, 이미 결제한 기간은 그대로입니다.</p>
      <form method="post" action="/admin/api/billing" autocomplete="off">${csrfField(env)}<input type="hidden" name="op" value="keys"><input type="hidden" name="set" value="price">${price.map(field).join("")}
        <p><button class="btn" id="save-price">요금 저장</button></p></form>${delButtons(env, price, states, "/admin/billing")}</section>
    <section class="card" id="subs"><h2>신청자·이용 기간</h2><form method="get" action="/admin/billing#subs" class="inline"><input name="q" value="${esc(d.q)}" placeholder="이메일로 찾기" aria-label="이메일로 찾기"> <button class="btn sm">찾기</button></form>
      <p class="muted">문의 응대용입니다. 기간 더하기는 결제 없이 이용 기간만 늘립니다 (보상·오류 처리). 지금 끝내기는 알림을 바로 멈춥니다.</p>
      <div class="scroll"><table class="grid"><tr><th>이메일</th><th>상태</th><th>이용 끝</th><th>신청</th><th></th></tr>${subRows}</table></div></section>
    <section class="card" id="orders"><h2>결제 내역 (최근 100건)</h2><div class="scroll"><table class="grid"><tr><th>주문</th><th>이메일</th><th>금액</th><th>기간</th><th>상태</th><th>결제 완료</th><th>휴대폰</th></tr>${orderRows}</table></div>
      ${d.pending.n ? `<p class="muted">최근 24시간 결제 대기 ${esc(d.pending.n)}건 (결제창을 열고 끝내지 않은 것)</p>` : ""}</section>`;
}

// ---------------------------------------------------------------- 저장
/** 키 묶음 저장. → { ok:true, saved:[이름] } | { ok:false, field } */
export async function saveKeys(env, f, names) {
  const vals = [];
  for (const name of names) {
    const raw = String(f.get(name) ?? "").trim();
    if (!raw) continue;
    const v = checkKey(name, raw);
    if (v == null) return { ok: false, field: KEY_DEFS[name]?.label || name };
    vals.push([name, v]);
  }
  for (const [name, v] of vals) {
    // 이미 저장된 키면 '에이전트 읽게/못 읽게' 설정을 그대로 둔다
    const prev = await env.DB.prepare("SELECT agent_readable FROM settings_secrets WHERE name=?").bind(name).first().catch(() => null);
    await putSecret(env, name, v, { agentReadable: prev ? !!prev.agent_readable : !!KEY_DEFS[name].agent, userId: env.USER?.id ?? null });
  }
  if (vals.length) invalidateRuntime();
  return { ok: true, saved: vals.map(([n]) => n) };
}
export async function deleteKey(env, name) {
  if (!KEY_DEFS[name]) return false;
  const r = await deleteSecret(env, name);
  invalidateRuntime();
  return r;
}
/** 사업자 정보 칸 → BIZ_INFO. → { ok, value } | { ok:false, field } */
export function bizValue(f) {
  const v = Object.fromEntries(BIZ_FIELDS.map(([k]) => [k, String(f.get(k) ?? "").replace(/[|\r\n]/g, " ").trim().slice(0, 120)]));
  for (const k of ["name", "owner", "regno", "email"]) if (!v[k]) return { ok: false, field: BIZ_FIELDS.find(([x]) => x === k)[1] };
  if (!/^\d{3}-?\d{2}-?\d{5}$/.test(v.regno)) return { ok: false, field: "사업자등록번호" };
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v.email)) return { ok: false, field: "문의 이메일" };
  const d = v.regno.replace(/\D/g, ""); v.regno = `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
  return { ok: true, value: BIZ_FIELDS.map(([k]) => v[k]).join("|") };
}
