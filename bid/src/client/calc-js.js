// [출시 4] /calc.js — 투찰 하한가 범위 계산 폼(form[data-calc])을 서버 호출 없이 계산한다 (CSP script-src 'self').
// 계산·검사·글자 만들기는 src/features/calc-core.js 의 함수 네 개를 글자 그대로 싣는다(서버의 GET 계산과 같은 결과).
// textContent · hidden · createElement 만 쓴다 (innerHTML 없음). 스크립트가 없으면 폼이 /tools/bid-calc 로 GET 한다.
import { floorRange, calcRead, calcView, rateTable } from "../features/calc-core.js";

export const CALC_JS = `(() => {
  "use strict";
  const __name = (f) => f;
  const floorRange = ${floorRange.toString()};
  const calcRead = ${calcRead.toString()};
  const calcView = ${calcView.toString()};
  const rateTable = ${rateTable.toString()};
  if (typeof BigInt !== "function") return;
  for (const form of document.querySelectorAll("form[data-calc]")) {
    const box = form.parentNode.querySelector(".calc-out");
    if (!box) continue;
    const el = (k) => box.querySelector('[data-o="' + k + '"]');
    const custom = form.querySelector('input[name="rng"]');
    if (custom) custom.addEventListener("input", () => { const r = form.querySelector('input[name="range"][value="c"]'); if (r && custom.value) r.checked = true; });
    const base = form.querySelector('input[name="base"]');
    if (base) base.addEventListener("blur", () => { const d = base.value.replace(/[^0-9]/g, ""); if (d && /^[0-9,\\s원]+$/.test(base.value)) base.value = Number(d).toLocaleString("ko-KR"); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(form), raw = {};
      for (const k of ["base", "range", "rng", "rate", "a", "s"]) raw[k] = fd.get(k) || "";
      const q = calcRead(raw);
      const v = calcView(q, q.ok ? floorRange(q.args) : null);
      const err = v ? "" : q.ok ? "계산할 수 없는 값입니다. 금액을 다시 확인해 주세요." : q.err;
      el("err").textContent = err; el("err").hidden = !err;
      el("res").hidden = !v;
      if (v) {
        el("price").textContent = v.price; el("floor").textContent = v.floor;
        el("plain").textContent = v.plain; el("plainrow").hidden = !v.plain;
        el("basis").textContent = v.basis;
        el("over").textContent = v.over; el("over").hidden = !v.over;
        const t = rateTable(q, raw.s), rows = el("rows"), serr = el("serr");
        if (serr) { serr.textContent = t.err; serr.hidden = !t.err; }
        if (rows) {
          rows.textContent = "";
          for (const x of t.rows) {
            const tr = document.createElement("tr"), th = document.createElement("th");
            if (x.own) tr.className = "own";
            th.setAttribute("scope", "row"); th.textContent = x.s + (x.own ? " (직접 넣은 값)" : "");
            tr.appendChild(th);
            for (const k of ["price", "bid"]) { const td = document.createElement("td"); td.textContent = x[k]; tr.appendChild(td); }
            rows.appendChild(tr);
          }
        }
      }
    });
  }
})();
`;
