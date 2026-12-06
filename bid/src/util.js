export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function won(n) {
  if (!n) return "-";
  if (n >= 1e8) return `${(n / 1e8).toFixed(n % 1e8 ? 2 : 0).replace(/\.?0+$/, "")}억원`;
  if (n >= 1e4) return `${Math.round(n / 1e4).toLocaleString("ko-KR")}만원`;
  return `${n.toLocaleString("ko-KR")}원`;
}

// clse "YYYY-MM-DD HH:MM:SS" (KST) → "D-3" / "오늘 마감" / "마감"
export function dday(clse, now = new Date()) {
  if (!clse) return "";
  const kstToday = new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const diff = Math.round((Date.parse(clse.slice(0, 10)) - Date.parse(kstToday)) / 864e5);
  if (diff < 0) return "마감";
  if (diff === 0) {
    const nowKst = new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
    return clse < nowKst ? "마감" : "오늘 마감";
  }
  return `D-${diff}`;
}

export function randomId(bytes = 16) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a, b) {
  a = String(a ?? ""); b = String(b ?? "");
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
