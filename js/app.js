/* =========================================
   슈퍼트레이더 영업 CRM - 메인 앱
   localStorage 기반 데이터 관리
   ========================================= */

// ==================== 상수 ====================
const STAGES = ["신청확인","사용후기","투자어려움","텔레그램확인","수익인증소개","무료테스트","완료"];
const PRODUCTS = ["트레이딩뷰 지표","전자책","무료강의","기타 투자 문의"];
const REACTIONS = ["반응 보통","관심 높음","소극적/무응답","거절 시도"];

const BASE_SYS = `당신은 슈퍼트레이더 자동매매 회사의 영업 매니저 AI입니다.
서비스: 트레이딩뷰 지표, 전자책, 무료강의, 자동매매봇. 텔레그램 방에 매일 실제 수익인증 올라옴. 최종 목표: 무료테스트 신청 유도.
단계: 1.신청확인 2.사용후기 3.투자어려움 4.텔레그램확인 5.수익인증소개 6.무료테스트
대화 내용 있으면 반드시 분석해서 고객 심리/저항요인 파악 후 메시지 작성.
규칙: 카카오톡 말투, 짧고 친근하게, 한번에 한가지만, 강요 금지, 이름에 님 붙이기.
반드시 아래 형식만:
[분석] 현재 고객 심리와 전략 한두줄
[메시지] 보낼 카톡 메시지`;

// ==================== 상태 ====================
let state = {
  customers: [],      // { tableId, id, name, product, stage, startDate, interval, nextContact, memo, chat, savedAt, created }
  cases: [],          // { tableId, id, title, content, desc, created }
  currentTab: "home",
  aiSelId: "",
  aiStage: "신청확인",
  fStage: "신청확인",
  editCaseId: null,
  apiKey: localStorage.getItem("crm_api_key") || "",
  backupJson: "",
  loaded: false
};

// ==================== 날짜 유틸 ====================
function toDay() { return new Date().toISOString().slice(0,10); }
function plusDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x.toISOString().slice(0,10);
}
function dDiff(d) {
  const now = new Date(); now.setHours(0,0,0,0);
  return Math.round((new Date(d) - now) / 86400000);
}
function getStatus(c) {
  if (c.stage === "완료") return "done";
  const d = dDiff(c.nextContact);
  if (d < 0) return "overdue";
  if (d === 0) return "today";
  if (d === 1) return "soon";
  return "ok";
}
function statusLabel(c) {
  const s = getStatus(c), d = dDiff(c.nextContact);
  const M = {
    overdue: { cls:"status-overdue", t:`${Math.abs(d)}일 지연` },
    today:   { cls:"status-today",   t:"오늘" },
    soon:    { cls:"status-soon",    t:"내일" },
    done:    { cls:"status-done",    t:"완료" },
    ok:      { cls:"status-ok",      t:`${d}일 후` }
  };
  const m = M[s] || M.ok;
  return `<span class="status-badge ${m.cls}">${m.t}</span>`;
}
function genId() { return Date.now() + "_" + Math.random().toString(36).slice(2,8); }

// ==================== 토스트 ====================
let _toastTimer;
function showToast(msg, type = "ok") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `toast ${type}`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => { el.className = "toast hidden"; }, 3800);
}

// ==================== 모달 ====================
function showModal(title, message, onConfirm) {
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-message").textContent = message;
  document.getElementById("modal-overlay").classList.remove("hidden");
  document.getElementById("modal-confirm").onclick = () => {
    closeModal();
    onConfirm();
  };
}
function closeModal() {
  document.getElementById("modal-overlay").classList.add("hidden");
}
document.getElementById("modal-cancel").onclick = closeModal;
document.getElementById("modal-overlay").addEventListener("click", e => {
  if (e.target === e.currentTarget) closeModal();
});

// ==================== API 키 모달 ====================
function showApiModal(callback) {
  const overlay = document.getElementById("api-modal-overlay");
  const input = document.getElementById("api-key-input");
  input.value = state.apiKey || "";
  overlay.classList.remove("hidden");
  document.getElementById("api-modal-confirm").onclick = () => {
    const k = input.value.trim();
    if (!k) { alert("API 키를 입력하세요"); return; }
    state.apiKey = k;
    localStorage.setItem("crm_api_key", k);
    overlay.classList.add("hidden");
    if (callback) callback();
  };
  document.getElementById("api-modal-cancel").onclick = () => overlay.classList.add("hidden");
}
document.getElementById("api-modal-overlay").addEventListener("click", e => {
  if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
});

// ==================== localStorage DB ====================
function lsKey(table) { return "crm_" + table; }

function lsGet(table) {
  try { return JSON.parse(localStorage.getItem(lsKey(table)) || "[]"); }
  catch { return []; }
}

function lsSave(table, rows) {
  localStorage.setItem(lsKey(table), JSON.stringify(rows));
}

async function apiGet(table) {
  const rows = lsGet(table);
  return { data: rows, total: rows.length };
}

async function apiCreate(table, data) {
  const rows = lsGet(table);
  const newRow = { ...data, id: genId() };
  rows.push(newRow);
  lsSave(table, rows);
  return newRow;
}

async function apiUpdate(table, recordId, data) {
  const rows = lsGet(table);
  const idx = rows.findIndex(r => r.id === recordId);
  if (idx === -1) throw new Error("Not found");
  rows[idx] = { ...data, id: recordId };
  lsSave(table, rows);
  return rows[idx];
}

async function apiDelete(table, recordId) {
  const rows = lsGet(table).filter(r => r.id !== recordId);
  lsSave(table, rows);
}

// ==================== 데이터 로드 ====================
async function loadData() {
  try {
    const [cRes, csRes] = await Promise.all([
      apiGet("customers"),
      apiGet("success_cases")
    ]);
    state.customers = (cRes.data || []).map(r => ({
      tableId: r.id,
      id: r.id,
      name: r.name || "",
      product: r.product || "트레이딩뷰 지표",
      stage: r.stage || "신청확인",
      startDate: r.startDate || toDay(),
      interval: r.interval || 2,
      nextContact: r.nextContact || toDay(),
      memo: r.memo || "",
      chat: r.chat || "",
      savedAt: r.savedAt || "",
      created: r.created || toDay()
    }));
    state.cases = (csRes.data || []).map(r => ({
      tableId: r.id,
      id: r.id,
      title: r.title || "",
      content: r.content || "",
      desc: r.desc || "",
      created: r.created || toDay()
    }));
    state.loaded = true;
  } catch(e) {
    console.error(e);
    showToast("⚠️ 데이터 로드 실패: " + e.message, "err");
  }
}

// ==================== 고객 CRUD ====================
async function addCustomer(data) {
  try {
    const rec = await apiCreate("customers", data);
    state.customers.unshift({ ...data, tableId: rec.id, id: rec.id });
    renderAll();
    showToast("✅ " + data.name + "님 등록 완료!");
  } catch(e) {
    showToast("⚠️ 등록 실패: " + e.message, "err");
  }
}

async function updateCustomer(tableId, updates) {
  try {
    const c = state.customers.find(x => x.tableId === tableId);
    if (!c) return;
    const updated = { ...c, ...updates };
    await apiUpdate("customers", tableId, updated);
    Object.assign(c, updates);
    renderAll();
  } catch(e) {
    showToast("⚠️ 저장 실패: " + e.message, "err");
  }
}

async function deleteCustomer(tableId) {
  try {
    await apiDelete("customers", tableId);
    state.customers = state.customers.filter(c => c.tableId !== tableId);
    renderAll();
    showToast("🗑 고객을 삭제했어요.");
  } catch(e) {
    showToast("⚠️ 삭제 실패: " + e.message, "err");
  }
}

// ==================== 성공사례 CRUD ====================
async function addCase(data) {
  try {
    const rec = await apiCreate("success_cases", data);
    state.cases.unshift({ ...data, tableId: rec.id, id: rec.id });
    renderCasesTab();
    updateCasesBadge();
    showToast("✅ 성공사례 저장! AI 생성 시 자동 반영돼요.");
  } catch(e) {
    showToast("⚠️ 저장 실패: " + e.message, "err");
  }
}

async function updateCase(tableId, updates) {
  try {
    const c = state.cases.find(x => x.tableId === tableId);
    if (!c) return;
    const updated = { ...c, ...updates };
    await apiUpdate("success_cases", tableId, updated);
    Object.assign(c, updates);
    renderCasesTab();
    showToast("✅ 수정 완료!");
  } catch(e) {
    showToast("⚠️ 수정 실패: " + e.message, "err");
  }
}

async function deleteCase(tableId) {
  try {
    await apiDelete("success_cases", tableId);
    state.cases = state.cases.filter(c => c.tableId !== tableId);
    renderCasesTab();
    updateCasesBadge();
    showToast("🗑 사례를 삭제했어요.");
  } catch(e) {
    showToast("⚠️ 삭제 실패: " + e.message, "err");
  }
}

// ==================== 렌더링 ====================
function renderAll() {
  renderHeader();
  renderAlerts();
  renderTodayTab();
  renderCustomersTab();
  updateAlertBadge();
  updateCasesBadge();
  rebuildAiSelect();
}

function renderHeader() {
  document.getElementById("today-date").textContent = toDay();
  document.getElementById("customer-count").textContent = state.customers.length + "명";
}

function renderAlerts() {
  const overdue = state.customers.filter(c => getStatus(c) === "overdue");
  const todayList = state.customers.filter(c => getStatus(c) === "today");
  let html = "";
  if (overdue.length > 0) {
    html += `<div class="alert-banner alert-overdue">⚠️ 연락 지연 ${overdue.length}명 — ${overdue.map(c => c.name+"님").join(", ")}</div>`;
  }
  if (todayList.length > 0) {
    html += `<div class="alert-banner alert-today">🕐 오늘 연락 ${todayList.length}명 — ${todayList.map(c => c.name+"님").join(", ")}</div>`;
  }
  document.getElementById("alert-banners").innerHTML = html;
}

function updateAlertBadge() {
  const cnt = state.customers.filter(c => ["today","overdue"].includes(getStatus(c))).length;
  const badge = document.getElementById("alert-badge");
  if (cnt > 0) { badge.textContent = cnt; badge.classList.remove("hidden"); }
  else { badge.classList.add("hidden"); }
}

function updateCasesBadge() {
  const badge = document.getElementById("cases-badge");
  if (state.cases.length > 0) { badge.textContent = state.cases.length; badge.classList.remove("hidden"); }
  else { badge.classList.add("hidden"); }
}

function buildCustomerRow(c) {
  const st = getStatus(c);
  const stageClass = "stage-" + c.stage;
  const memoPreview = c.memo ? `<div class="customer-memo-preview">${esc(c.memo.length > 40 ? c.memo.slice(0,40)+"..." : c.memo)}</div>` : "";
  const nextBtn = st !== "done" ? `<button class="btn btn-icon" onclick="doNextStage('${c.tableId}')" title="다음 단계">→</button>` : "";
  return `
    <div class="customer-row">
      <div class="avatar">${esc(c.name[0])}</div>
      <div class="customer-info">
        <div class="customer-name-row">
          <span class="customer-name">${esc(c.name)}님</span>
          ${statusLabel(c)}
          ${c.chat ? '<span class="tag-badge">💬대화</span>' : ""}
          ${c.memo ? '<span class="tag-badge">📌지침</span>' : ""}
        </div>
        <div class="customer-meta">
          ${esc(c.product)} · <span class="stage-text ${stageClass}">${esc(c.stage)}</span> · ${esc(c.nextContact)}
        </div>
        ${memoPreview}
      </div>
      <div class="action-btns">
        <button class="btn btn-icon" onclick="goAI('${c.tableId}')" title="AI 메시지 생성">✨</button>
        ${nextBtn}
        <button class="btn btn-icon" onclick="doDone('${c.tableId}')" title="완료 처리">✓</button>
        <button class="btn btn-icon" onclick="doDelete('${c.tableId}')" title="삭제">🗑</button>
      </div>
    </div>`;
}

function renderTodayTab() {
  const rows = state.customers
    .filter(c => ["today","overdue","soon"].includes(getStatus(c)))
    .sort((a,b) => a.nextContact.localeCompare(b.nextContact));
  const el = document.getElementById("today-list");
  if (rows.length === 0) {
    el.innerHTML = '<div class="empty-state">✅ 오늘 연락할 고객이 없어요</div>';
    return;
  }
  el.innerHTML = `<div class="customer-list">${rows.map(c => buildCustomerRow(c)).join("")}</div>`;
}

function renderCustomersTab() {
  const search = document.getElementById("search-input").value.trim();
  const stageF = document.getElementById("stage-filter").value;
  const filtered = state.customers.filter(c =>
    (!search || c.name.includes(search)) &&
    (!stageF || c.stage === stageF)
  );
  const el = document.getElementById("customers-list");
  if (filtered.length === 0) {
    el.innerHTML = `<div class="empty-state">${state.customers.length === 0 ? "등록된 고객이 없어요. ➕ 등록 탭에서 추가하세요." : "검색 결과가 없어요."}</div>`;
    return;
  }
  el.innerHTML = `<div class="customer-list">${filtered.map(c => buildCustomerRow(c)).join("")}</div>`;
}

function renderCasesTab() {
  const el = document.getElementById("cases-list");
  if (state.cases.length === 0) {
    el.innerHTML = '<div class="empty-state" style="margin-top:0;padding:2rem 1rem">저장된 성공사례가 없어요</div>';
    return;
  }
  el.innerHTML = `<div style="font-size:12px;color:var(--text-sub);margin-bottom:8px;font-weight:500">저장된 사례 ${state.cases.length}개</div>` +
    state.cases.map(c => `
      <div class="case-card">
        <div class="case-card-inner">
          <div class="case-card-content">
            <div class="case-title">🏆 ${esc(c.title)}</div>
            ${c.desc ? `<div class="case-desc">${esc(c.desc)}</div>` : ""}
            <div class="case-meta">${esc(c.created)} · ${c.content.length}자</div>
            <div class="case-preview">${esc(c.content.slice(0, 200))}${c.content.length > 200 ? "..." : ""}</div>
          </div>
          <div class="case-actions">
            <button class="btn btn-icon" onclick="editCaseUI('${c.tableId}')">✏️</button>
            <button class="btn btn-icon" onclick="deleteCaseUI('${c.tableId}')">🗑</button>
          </div>
        </div>
      </div>`).join("");
}

function renderBackupStats() {
  const el = document.getElementById("backup-stats");
  el.innerHTML = `
    <div class="stat-row"><span class="stat-label">👥 등록 고객</span><b class="stat-value">${state.customers.length}명</b></div>
    <div class="stat-row"><span class="stat-label">💬 대화 저장된 고객</span><b class="stat-value">${state.customers.filter(c => c.chat).length}명</b></div>
    <div class="stat-row"><span class="stat-label">🏆 성공사례</span><b class="stat-value">${state.cases.length}개</b></div>`;
}

function rebuildAiSelect() {
  const sel = document.getElementById("ai-select");
  const cur = sel.value;
  sel.innerHTML = `<option value="">— 선택하면 대화+지침 자동 불러오기 —</option>` +
    state.customers.map(c =>
      `<option value="${c.tableId}">${esc(c.name)}님 (${esc(c.stage)})${c.chat?" 💬":""}${c.memo?" 📌":""}</option>`
    ).join("");
  sel.value = cur;
}

function rebuildStagePills(containerId, current, onChange) {
  const el = document.getElementById(containerId);
  el.innerHTML = STAGES.slice(0,-1).map(s =>
    `<button class="pill ${current === s ? "active" : ""}" data-stage="${s}">${s}</button>`
  ).join("");
  el.querySelectorAll(".pill").forEach(btn => {
    btn.onclick = () => {
      el.querySelectorAll(".pill").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      onChange(btn.dataset.stage);
    };
  });
}

function rebuildStageFilter() {
  const sel = document.getElementById("stage-filter");
  const cur = sel.value;
  sel.innerHTML = `<option value="">전체 단계</option>` +
    STAGES.map(s => `<option value="${s}">${s}</option>`).join("");
  sel.value = cur;
}

// ==================== 탭 전환 ====================
function switchTab(tab) {
  state.currentTab = tab;
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === "tab-" + tab));
  if (tab === "customers") renderCustomersTab();
  if (tab === "cases") renderCasesTab();
  if (tab === "ai") {
    updateAiInfoBanner();
    if (!state.aiSelId) clearAiForm();
  }
  if (tab === "backup") renderBackupStats();
}

// ==================== 고객 액션 ====================
function doNextStage(tableId) {
  const c = state.customers.find(x => x.tableId === tableId);
  if (!c) return;
  const i = STAGES.indexOf(c.stage);
  const nextStage = i < STAGES.length - 1 ? STAGES[i + 1] : c.stage;
  updateCustomer(tableId, { stage: nextStage, nextContact: plusDays(toDay(), c.interval) });
  showToast(`▶️ ${c.name}님 → ${nextStage} 단계로 이동`);
}

function doDone(tableId) {
  const c = state.customers.find(x => x.tableId === tableId);
  if (!c) return;
  updateCustomer(tableId, { stage: "완료" });
  showToast(`✅ ${c.name}님 완료 처리`);
}

function doDelete(tableId) {
  const c = state.customers.find(x => x.tableId === tableId);
  if (!c) return;
  showModal("고객 삭제", `${c.name}님을 삭제할까요?`, () => deleteCustomer(tableId));
}

// ==================== AI 탭 ====================
function goAI(tableId) {
  const c = state.customers.find(x => x.tableId === tableId);
  if (!c) return;
  state.aiSelId = tableId;
  switchTab("ai");
  loadCustomerToAi(c);
  document.getElementById("ai-select").value = tableId;
  if (c.chat) showToast("📂 저장된 대화 불러옴. 새 대화는 아래에 이어 붙이세요.", "info");
}

function loadCustomerToAi(c) {
  document.getElementById("ai-name").value = c.name;
  document.getElementById("ai-prod").value = c.product;
  document.getElementById("ai-chat").value = c.chat || "";
  document.getElementById("ai-memo").value = c.memo || "";
  document.getElementById("ai-saved-at").textContent = c.savedAt ? "저장: " + c.savedAt : "";
  state.aiStage = c.stage !== "완료" ? c.stage : "신청확인";
  rebuildStagePills("ai-stage-pills", state.aiStage, s => { state.aiStage = s; });
  document.getElementById("ai-result").classList.add("hidden");
}

function clearAiForm() {
  document.getElementById("ai-name").value = "";
  document.getElementById("ai-prod").value = "트레이딩뷰 지표";
  document.getElementById("ai-chat").value = "";
  document.getElementById("ai-memo").value = "";
  document.getElementById("ai-saved-at").textContent = "";
  document.getElementById("ai-react").value = "반응 보통";
  state.aiStage = "신청확인";
  rebuildStagePills("ai-stage-pills", state.aiStage, s => { state.aiStage = s; });
  document.getElementById("ai-result").classList.add("hidden");
}

function updateAiInfoBanner() {
  const banner = document.getElementById("ai-info-banner");
  let html = "ℹ️ 고객 선택 → 대화+지침 자동 로드 → 새 대화 이어붙이기 → AI 생성 → 💾 저장";
  if (state.cases.length > 0) {
    html += ` <span style="margin-left:8px;background:#7c3aed;color:#fff;padding:1px 7px;border-radius:10px;font-size:11px">성공사례 ${state.cases.length}개 반영 🏆</span>`;
  }
  banner.innerHTML = html;
}

function buildSystemPrompt() {
  if (!state.cases.length) return BASE_SYS;
  const ex = state.cases.map((c,i) => `[성공사례 ${i+1}] ${c.title}\n${c.content}`).join("\n\n");
  return BASE_SYS + `\n\n아래 영업 성공 사례들의 말투·흐름·설득 패턴을 반드시 참고하세요:\n\n${ex}`;
}

async function generateAI() {
  const name = document.getElementById("ai-name").value.trim() || "고객";
  const prod = document.getElementById("ai-prod").value;
  const react = document.getElementById("ai-react").value;
  const chat = document.getElementById("ai-chat").value.trim();
  const memo = document.getElementById("ai-memo").value.trim();

  if (!state.apiKey) {
    showApiModal(() => generateAI());
    return;
  }

  const resultEl = document.getElementById("ai-result");
  const loadingEl = document.getElementById("ai-loading");
  const outputEl = document.getElementById("ai-output");
  const generateBtn = document.getElementById("btn-generate");

  resultEl.classList.remove("hidden");
  loadingEl.classList.remove("hidden");
  outputEl.style.display = "none";
  generateBtn.disabled = true;
  generateBtn.textContent = "⏳ 분석 중...";

  const sys = buildSystemPrompt();
  const memoTxt = memo ? `\n\n[이 고객 영업 지침]\n${memo}` : "";
  const userMsg = `고객: ${name}님 / 신청: ${prod} / 반응: ${react} / 단계: ${state.aiStage}${memoTxt}${chat ? "\n\n카톡 대화 내용:\n" + chat : ""}`;

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": state.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({
        model: "claude-opus-4-5",
        max_tokens: 600,
        system: sys,
        messages: [{ role: "user", content: userMsg }]
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || "API 오류 " + res.status);
    const txt = data.content?.[0]?.text || "";
    const am = txt.match(/\[분석\]([\s\S]*?)(?=\[메시지\]|$)/);
    const mm = txt.match(/\[메시지\]([\s\S]*?)$/);
    const analysis = am ? am[1].trim() : "분석 없음";
    const message = mm ? mm[1].trim() : txt.trim();
    document.getElementById("ai-analysis").textContent = analysis;
    document.getElementById("ai-message").textContent = message;
    loadingEl.classList.add("hidden");
    outputEl.style.display = "";
  } catch(e) {
    document.getElementById("ai-analysis").textContent = "오류: " + e.message;
    document.getElementById("ai-message").textContent = "";
    loadingEl.classList.add("hidden");
    outputEl.style.display = "";
    if (e.message.includes("401") || e.message.includes("invalid")) {
      state.apiKey = "";
      localStorage.removeItem("crm_api_key");
      showToast("⚠️ API 키가 유효하지 않아요. 다시 설정해주세요.", "err");
    }
  }
  generateBtn.disabled = false;
  generateBtn.textContent = "✨ AI 메시지 생성";
}

async function saveChatData() {
  if (!state.aiSelId) {
    showToast("⚠️ 고객을 선택하세요", "err");
    return;
  }
  const ts = new Date().toLocaleString("ko-KR", { month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit" });
  const chat = document.getElementById("ai-chat").value;
  const memo = document.getElementById("ai-memo").value;
  await updateCustomer(state.aiSelId, {
    chat, memo,
    stage: state.aiStage,
    savedAt: ts,
    nextContact: plusDays(toDay(), state.customers.find(c=>c.tableId===state.aiSelId)?.interval || 2)
  });
  document.getElementById("ai-saved-at").textContent = "저장: " + ts;
  rebuildAiSelect();
  showToast("💾 저장 완료!");
}

async function copyMessage() {
  const msg = document.getElementById("ai-message").textContent;
  if (!msg) return;
  try {
    await navigator.clipboard.writeText(msg);
    const btn = document.getElementById("btn-copy-msg");
    btn.textContent = "✅ 복사됨!";
    setTimeout(() => { btn.textContent = "📋 복사"; }, 2000);
    showToast("📋 메시지가 복사됐어요! 카카오톡에 붙여넣으세요.");
  } catch(e) {
    showToast("⚠️ 복사 실패. 직접 선택해서 복사해주세요.", "err");
  }
}

// ==================== 성공사례 UI ====================
function editCaseUI(tableId) {
  const c = state.cases.find(x => x.tableId === tableId);
  if (!c) return;
  state.editCaseId = tableId;
  document.getElementById("c-title").value = c.title;
  document.getElementById("c-desc").value = c.desc || "";
  document.getElementById("c-content").value = c.content;
  document.getElementById("case-form-title").textContent = "✏️ 사례 수정";
  document.getElementById("btn-save-case").textContent = "수정 저장";
  document.getElementById("btn-cancel-case").classList.remove("hidden");
  document.querySelector("#tab-cases").scrollTop = 0;
  document.querySelector("#tab-cases .card").scrollIntoView({ behavior:"smooth" });
}

function deleteCaseUI(tableId) {
  const c = state.cases.find(x => x.tableId === tableId);
  if (!c) return;
  showModal("사례 삭제", `"${c.title}"을 삭제할까요?`, () => deleteCase(tableId));
}

function cancelCaseEdit() {
  state.editCaseId = null;
  document.getElementById("c-title").value = "";
  document.getElementById("c-desc").value = "";
  document.getElementById("c-content").value = "";
  document.getElementById("case-form-title").textContent = "➕ 새 성공사례 추가";
  document.getElementById("btn-save-case").textContent = "🏆 성공사례 저장";
  document.getElementById("btn-cancel-case").classList.add("hidden");
}

async function saveCase() {
  const title = document.getElementById("c-title").value.trim();
  const content = document.getElementById("c-content").value.trim();
  const desc = document.getElementById("c-desc").value.trim();
  if (!title || !content) { alert("제목과 대화 내용을 입력하세요"); return; }
  const data = { title, content, desc, created: toDay() };
  if (state.editCaseId) {
    await updateCase(state.editCaseId, data);
    cancelCaseEdit();
  } else {
    await addCase({ id: genId(), ...data });
    document.getElementById("c-title").value = "";
    document.getElementById("c-desc").value = "";
    document.getElementById("c-content").value = "";
  }
  updateAiInfoBanner();
}

// ==================== 백업/복원 ====================
async function exportData() {
  const json = JSON.stringify({
    version: "2.0",
    exportedAt: new Date().toISOString(),
    customers: state.customers,
    cases: state.cases
  }, null, 2);
  state.backupJson = json;
  document.getElementById("backup-json-wrap").classList.remove("hidden");
  document.getElementById("backup-json-output").value = json;
  try {
    await navigator.clipboard.writeText(json);
    const btn = document.getElementById("btn-export");
    btn.textContent = "✅ 클립보드에 복사됨!";
    setTimeout(() => { btn.textContent = "📋 전체 데이터 클립보드 복사"; }, 3000);
    showToast("✅ 클립보드에 복사됐어요! 메모장에 붙여넣기해서 저장하세요.");
  } catch(e) {
    showToast("📋 아래 텍스트를 복사해서 메모장에 저장하세요.", "info");
  }
}

async function importData() {
  const text = document.getElementById("import-text").value.trim();
  if (!text) { alert("복원할 데이터를 붙여넣어 주세요"); return; }
  try {
    const data = JSON.parse(text);
    const ic = data.customers || [];
    const ics = data.cases || [];
    let addedC = 0, addedCS = 0;
    const existNames = new Set(state.customers.map(c => c.name + "_" + c.created));
    for (const c of ic) {
      const key = c.name + "_" + c.created;
      if (!existNames.has(key)) {
        const newC = { ...c, id: genId(), tableId: undefined };
        delete newC.tableId;
        const rec = await apiCreate("customers", newC);
        state.customers.unshift({ ...newC, tableId: rec.id, id: rec.id });
        addedC++;
      }
    }
    const existCaseTitles = new Set(state.cases.map(c => c.title));
    for (const cs of ics) {
      if (!existCaseTitles.has(cs.title)) {
        const newCS = { ...cs, id: genId(), tableId: undefined };
        delete newCS.tableId;
        const rec = await apiCreate("success_cases", newCS);
        state.cases.unshift({ ...newCS, tableId: rec.id, id: rec.id });
        addedCS++;
      }
    }
    document.getElementById("import-text").value = "";
    renderAll();
    renderCasesTab();
    renderBackupStats();
    showToast(`✅ 복원 완료! 고객 ${addedC}명 + 사례 ${addedCS}개 추가됐어요.`);
  } catch(err) {
    showToast("⚠️ 형식 오류: 올바른 백업 데이터를 붙여넣어 주세요.", "err");
  }
}

// ==================== 유틸 ====================
function esc(s) {
  if (!s) return "";
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

// ==================== 이벤트 바인딩 ====================
function bindEvents() {
  // 탭 클릭
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  // 고객 등록
  document.getElementById("btn-add-customer").addEventListener("click", async () => {
    const name = document.getElementById("f-name").value.trim();
    if (!name) { alert("이름을 입력하세요"); return; }
    const intv = parseInt(document.getElementById("f-intv").value);
    const date = document.getElementById("f-date").value;
    const prod = document.getElementById("f-prod").value;
    const memo = document.getElementById("f-memo").value.trim();
    const data = {
      id: genId(),
      name, product: prod, stage: state.fStage,
      startDate: date, interval: intv,
      nextContact: plusDays(date, intv),
      memo, chat: "", savedAt: "", created: toDay()
    };
    await addCustomer(data);
    document.getElementById("f-name").value = "";
    document.getElementById("f-memo").value = "";
    document.getElementById("f-date").value = toDay();
    state.fStage = "신청확인";
    rebuildStagePills("f-stage-pills", state.fStage, s => { state.fStage = s; });
    switchTab("customers");
  });

  // 검색/필터
  document.getElementById("search-input").addEventListener("input", renderCustomersTab);
  document.getElementById("stage-filter").addEventListener("change", renderCustomersTab);

  // AI 탭
  document.getElementById("ai-select").addEventListener("change", e => {
    const id = e.target.value;
    state.aiSelId = id;
    if (id) {
      const c = state.customers.find(x => x.tableId === id);
      if (c) loadCustomerToAi(c);
    } else {
      clearAiForm();
    }
  });
  document.getElementById("btn-generate").addEventListener("click", generateAI);
  document.getElementById("btn-regen").addEventListener("click", generateAI);
  document.getElementById("btn-save-chat").addEventListener("click", saveChatData);
  document.getElementById("btn-copy-msg").addEventListener("click", copyMessage);

  // 성공사례
  document.getElementById("btn-save-case").addEventListener("click", saveCase);
  document.getElementById("btn-cancel-case").addEventListener("click", cancelCaseEdit);

  // 백업
  document.getElementById("btn-export").addEventListener("click", exportData);
  document.getElementById("btn-import").addEventListener("click", importData);
}

// ==================== 초기화 ====================
async function init() {
  // 기본값 설정
  document.getElementById("f-date").value = toDay();

  // 단계 필터 옵션 빌드
  rebuildStageFilter();

  // 단계 필 빌드
  rebuildStagePills("f-stage-pills", state.fStage, s => { state.fStage = s; });
  rebuildStagePills("ai-stage-pills", state.aiStage, s => { state.aiStage = s; });

  // 이벤트 바인딩
  bindEvents();

  // 로딩 표시
  document.getElementById("today-list").innerHTML = '<div class="empty-state">⏳ 데이터 불러오는 중...</div>';

  // 데이터 로드
  await loadData();

  // 렌더링
  renderAll();
  renderCasesTab();

  // AI 인포 배너
  updateAiInfoBanner();

  // API 키 없으면 안내
  if (!state.apiKey) {
    showToast("💡 AI 기능을 사용하려면 Claude API 키가 필요해요. AI 작성 탭에서 생성 시 입력하세요.", "info");
  }
}

// 앱 시작
document.addEventListener("DOMContentLoaded", init);
