// [WS4] /me.js — 로그인한 사람의 기능 페이지에서만 싣는 스크립트 (CSP script-src 'self').
// textContent·createElement·cloneNode 만 쓴다 (innerHTML 없음). 서버 값은 data-* 속성으로 받는다.
//   [data-add-row="rec|st"]  <template id="rec-tpl|st-tpl"> 한 줄을 #rec-rows|#st-rows 에 더한다
//   [data-count-for=id][data-max]  글자 수 세기
//   form[data-confirm]       보내기 전에 한 번 묻는다
//   input[type=file][data-upload]  파일을 본문 그대로 올린다 (x-csrf 헤더 = body[data-csrf]). 끝나면 새로고침
//   [data-poll][data-status] 30초마다 상태 JSON 을 보고, 바뀌면 새로고침 (최대 2시간)
export const ME_JS = String.raw`(() => {
  "use strict";
  const csrf = () => document.body.dataset.csrf || "";
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-add-row]");
    if (!b) return;
    const k = b.dataset.addRow;
    const tpl = document.getElementById(k + "-tpl"), box = document.getElementById(k + "-rows");
    if (!tpl || !box || box.children.length >= (k === "rec" ? 30 : 50)) return;
    const row = tpl.content.firstElementChild.cloneNode(true);
    box.appendChild(row);
    const first = row.querySelector("input");
    if (first) first.focus();
  });
  for (const el of document.querySelectorAll("[data-count-for]")) {
    const t = document.getElementById(el.dataset.countFor), max = Number(el.dataset.max || 0);
    if (!t) continue;
    const up = () => { el.textContent = t.value.length + " / " + max + "자"; };
    t.addEventListener("input", up); up();
  }
  document.addEventListener("submit", (e) => {
    const f = e.target.closest("form[data-confirm]");
    if (f && !window.confirm(f.dataset.confirm)) e.preventDefault();
  }, true);
  for (const inp of document.querySelectorAll("input[type=file][data-upload]")) {
    inp.addEventListener("change", async () => {
      const file = inp.files && inp.files[0];
      const msg = document.getElementById("upmsg");
      const say = (t) => { if (msg) msg.textContent = t; };
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) { say("25MB까지 올릴 수 있습니다."); inp.value = ""; return; }
      if (!/\.(hwp|hwpx|pdf|docx)$/i.test(file.name)) { say("한글·PDF·워드 파일만 올릴 수 있습니다."); inp.value = ""; return; }
      inp.disabled = true; say("올리는 중입니다…");
      try {
        const r = await fetch(inp.dataset.upload + "?name=" + encodeURIComponent(file.name), { method: "POST", headers: { "x-csrf": csrf(), "content-type": "application/octet-stream" }, body: file, credentials: "same-origin" });
        const j = await r.json().catch(() => ({}));
        if (r.ok) { say("올렸습니다."); location.reload(); return; }
        say(j.error || "올리지 못했습니다. 다시 해 주세요.");
      } catch { say("연결이 끊겼습니다. 다시 해 주세요."); }
      inp.disabled = false; inp.value = "";
    });
  }
  const poll = document.querySelector("[data-poll]");
  if (poll && poll.dataset.poll) {
    const started = Date.now();
    const tick = async () => {
      if (Date.now() - started > 2 * 3600e3 || document.hidden) return setTimeout(tick, 60e3);
      try {
        const r = await fetch(poll.dataset.poll, { credentials: "same-origin", headers: { accept: "application/json" } });
        if (r.ok) { const j = await r.json(); if (j.status && j.status !== poll.dataset.status) { location.reload(); return; } }
      } catch {}
      setTimeout(tick, 30e3);
    };
    setTimeout(tick, 30e3);
  }
})();`;
