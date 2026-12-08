// [WS2] /admin.js 본문. 관리 페이지의 작은 화면 동작만 한다 (CSP script-src 'self': 인라인 스크립트·이벤트 속성 없음).
// 서버 값을 화면에 그릴 때는 textContent 만 쓴다 (innerHTML 금지). 상태 변경은 모두 서버 폼(POST + _csrf)이 한다.
//   - data-confirm 이 달린 폼: 보내기 전에 확인 창
//   - 설정: 엔진이 CLI 일 때만 "CLI 인증 방식" 칸을 보이고, 구독을 고르면 안내 문단을 강조한다
//   - 키: 이름에서 "직접 입력"을 고를 때만 이름 칸을 보인다
//   - 프롬프트: 고친 뒤 저장하지 않고 떠나려 하면 묻는다, 글자 수 표시
export const ADMIN_JS = `(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  $$("form[data-confirm]").forEach(function (f) {
    f.addEventListener("submit", function (e) {
      if (!window.confirm(f.getAttribute("data-confirm") || "진행할까요?")) e.preventDefault();
    });
  });

  var cli = $("#cli-auth"), note = $("#sub-note");
  function syncEngine() {
    var eng = $("input[name=ai_engine]:checked");
    if (cli) cli.hidden = !eng || eng.value !== "cli";
    var sub = $("input[name=ai_cli_auth]:checked");
    if (note) note.classList.toggle("strong", !!sub && sub.value === "subscription");
  }
  $$("input[name=ai_engine], input[name=ai_cli_auth]").forEach(function (i) { i.addEventListener("change", syncEngine); });
  syncEngine();

  var sel = $("#sec-name"), custom = $("#sec-custom");
  function syncSecret() {
    if (!sel || !custom) return;
    var on = sel.value === "_custom";
    custom.disabled = !on;
    var lab = $("label[for=sec-custom]");
    custom.hidden = !on;
    if (lab) lab.hidden = !on;
  }
  if (sel) sel.addEventListener("change", syncSecret);
  syncSecret();

  var body = $("#prompt-body");
  if (body) {
    var start = body.value, dirty = false, count = document.createElement("p");
    count.className = "muted";
    body.parentNode.insertBefore(count, body.nextSibling);
    var show = function () { count.textContent = body.value.length.toLocaleString("ko-KR") + "자"; };
    body.addEventListener("input", function () { dirty = body.value !== start; show(); });
    show();
    if (body.form) body.form.addEventListener("submit", function () { dirty = false; });
    window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
  }
})();
`;
