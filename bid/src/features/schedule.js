// [출시 5] 입찰 일정: 공고 한 건의 일정표(timelineOf), 달력 파일(icsOf, RFC 5545), 서류함 다시 알림 규칙(remindersOf).
// 이 파일은 DB·화면을 모른다 (순수 함수). 시각은 모두 공고에 적힌 한국 시각(KST) 문자열 "YYYY-MM-DD HH:MM[:SS]" 이다.
// 원칙: 공고에 등록된 값만 일정으로 쓴다. 값이 없어 통상 기준으로 채운 것은 est(추정)로 표시하고 근거를 함께 적는다.

const pad = (n) => String(n).padStart(2, "0");

/** KST 문자열 → { ms(UTC 밀리초), day:"YYYY-MM-DD", hm:"HH:MM", allDay } | null. 없는 날짜(2월 30일 등)는 null */
export function parseKst(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(s ?? "").trim());
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]], allDay = m[4] === undefined;
  const [h, mi, se] = [+(m[4] || 0), +(m[5] || 0), +(m[6] || 0)];
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || se > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h - 9, mi, se);
  // 날짜가 넘치면(2월 30일 → 3월 2일) 받지 않는다
  const back = new Date(ms + 9 * 3600e3);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return { ms, day: `${m[1]}-${m[2]}-${m[3]}`, hm: allDay ? "" : `${m[4]}:${m[5]}`, allDay };
}
export const kstDayOf = (now = new Date()) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const shiftDay = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/** 오늘(KST 날짜)부터 그 날까지 남은 날수. 지났으면 음수 */
export const daysUntil = (day, now = new Date()) => Math.round((Date.parse(day + "T00:00:00Z") - Date.parse(kstDayOf(now) + "T00:00:00Z")) / 864e5);

const obj = (v) => {
  if (v && typeof v === "object") return v;
  try { const o = JSON.parse(v || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; }
};

export const BASIS_NOTICE = "공고에 등록된 값";
export const BASIS_REG_EST = "공고에 등록마감이 적혀 있지 않아 통상 기준(투찰 마감 전날)으로 추정한 날짜입니다. 기관마다 다를 수 있으니 공고문에서 확인하세요.";
// 공고 원문(raw)에 값이 있을 때만 나오는 일정. 2026-12 이후 수집한 공고부터 보관한다
const EXTRA = [
  ["brief", "dcmtgOprtnDt", "현장설명회", "start"],
  ["pq", "pqApplDocRcptDt", "PQ 심사 신청서 접수", "deadline"],
  ["tp", "tpEvalApplClseDt", "기술평가(TP) 신청 마감", "deadline"],
  ["arslt", "arsltApplDocRcptDt", "실적 신청서 접수", "deadline"],
  ["jv", "cmmnSpldmdAgrmntClseDt", "공동수급협정서 제출 마감", "deadline"],
  ["grnt", "bidWgrnteeRcptClseDt", "입찰보증서 접수 마감", "deadline"],
];

/** 공고 한 건의 일정표. b: bids 행 (clse_dt, openg_dt, qual, raw, src)
 *  → [{ k, label, at:"YYYY-MM-DD HH:MM"(종일이면 날짜만), ms, day, allDay, est, kind:"deadline"|"start", basis, place? }] 시간순 */
export function timelineOf(b) {
  const raw = obj(b?.raw), qual = obj(b?.qual), out = [];
  const add = (k, label, v, kind, extra = {}) => {
    const p = parseKst(v);
    if (!p) return false;
    out.push({ k, label, at: p.allDay ? p.day : `${p.day} ${p.hm}`, ms: p.ms, day: p.day, allDay: p.allDay, est: false, kind, basis: BASIS_NOTICE, ...extra });
    return true;
  };
  const clse = parseKst(b?.clse_dt);
  const hasReg = add("reg", "참가자격 등록마감", qual.qlfctDt || raw.bidQlfctRgstDt, "deadline");
  // 등록마감이 비어 있는 나라장터 공고: 투찰 마감 전날을 '추정'으로만 보여 준다 (시각은 정하지 않는다)
  if (!hasReg && clse && (!b?.src || b.src === "g2b")) {
    const day = shiftDay(clse.day, -1);
    out.push({ k: "reg", label: "참가자격 등록마감", at: day, ms: parseKst(day).ms, day, allDay: true, est: true, kind: "deadline", basis: BASIS_REG_EST });
  }
  for (const [k, key, label, kind] of EXTRA) {
    add(k, label, raw[key], kind, k === "brief" && raw.dcmtgOprtnPlce ? { place: String(raw.dcmtgOprtnPlce).slice(0, 80) } : {});
  }
  add("begin", "입찰 개시", raw.bidBeginDt, "start");
  add("close", "투찰 마감", b?.clse_dt, "deadline");
  add("open", "개찰", b?.openg_dt, "start");
  const order = ["reg", "brief", "pq", "tp", "arslt", "jv", "grnt", "begin", "close", "open"];
  return out.sort((x, y) => x.ms - y.ms || order.indexOf(x.k) - order.indexOf(y.k));
}

/** 일정 한 줄의 남은 날 표시: "D-3" | "오늘" | "지남" */
export function ddayOf(item, now = new Date()) {
  const n = daysUntil(item.day, now);
  if (n < 0 || (n === 0 && !item.allDay && item.ms < now.getTime())) return "지남";
  return n === 0 ? "오늘" : `D-${n}`;
}

// ---------------------------------------------------------------- 서류함 다시 알림
// saved_bids.remind 비트: 1 = 마감 3일 전 알림을 보냄, 2 = 마감 1일 전(또는 당일) 알림을 보냄, 4 = 참가자격 등록마감 전날 알림을 보냄
export const REMIND = { d3: 1, d1: 2, reg: 4 };
export const STATUS = { review: "검토 중", join: "참가 예정", done: "투찰 완료", drop: "포기" };
export const STATUS_KEYS = Object.keys(STATUS);

/** 서류함 한 건이 오늘 아침 메일에서 다시 알릴 것. row: saved_bids(status, remind) + 최신 차수 bids 행
 *  → { bits(이번에 더할 비트), labels[] }. 포기·투찰 완료·취소·마감 지난 공고는 빈 값.
 *  아침 메일을 하루 거른 날을 대비해 날짜를 범위로 본다: 3일 전 알림은 D-3~D-2, 1일 전 알림은 D-1~당일(마감 전) */
export function remindersOf(row, now = new Date()) {
  const none = { bits: 0, labels: [] };
  if (!row || row.status === "drop" || row.status === "done" || row.ntce_kind === "취소공고") return none;
  const clse = parseKst(row.clse_dt);
  if (!clse || clse.ms <= now.getTime()) return none;
  const have = Number(row.remind) || 0, labels = [];
  let bits = 0;
  const dl = daysUntil(clse.day, now);
  if (dl <= 1 && !(have & REMIND.d1)) {
    labels.push(dl <= 0 ? `오늘 ${clse.hm} 투찰 마감` : `내일 ${clse.hm} 투찰 마감 (D-1)`);
    bits |= REMIND.d1 | REMIND.d3;
  } else if (dl >= 2 && dl <= 3 && !(have & REMIND.d3)) {
    labels.push(`투찰 마감 ${dl}일 전 (D-${dl}, ${clse.day.slice(5)} ${clse.hm})`);
    bits |= REMIND.d3;
  }
  const reg = timelineOf(row).find((x) => x.k === "reg");
  if (reg && !(have & REMIND.reg)) {
    const rd = daysUntil(reg.day, now);
    if ((rd === 0 || rd === 1) && (reg.allDay || reg.ms > now.getTime())) {
      const when = rd === 0 ? "오늘" : "내일";
      labels.push(reg.est
        ? `참가자격 등록마감이 ${when}일 수 있음 (공고에 날짜가 없어 통상 기준인 투찰 마감 전날로 추정 · 공고문 확인)`
        : `${when} ${reg.allDay ? "" : reg.at.slice(11)} 참가자격 등록마감`.replace(/\s+/g, " "));
      bits |= REMIND.reg;
    }
  }
  return { bits, labels };
}

/** 알림 표시(remind 비트)가 어느 일정을 두고 찍힌 것인지 나타내는 글자: "투찰 마감|참가자격 등록마감".
 *  saved_bids.remind_for 에 비트와 함께 적어 두고, 최신 차수의 값과 다르면(정정으로 일정이 바뀜) 비트를 0 으로 본다 */
export function remindKey(row) {
  const reg = timelineOf(row).find((x) => x.k === "reg");
  return `${String(row?.clse_dt || "").slice(0, 16)}|${reg ? reg.at : ""}`;
}
/** 지금 일정에 대해 이미 보낸 알림 비트. 적어 둔 일정(remind_for)이 지금 일정과 다르면 0 (새 일정으로 처음부터).
 *  remind_for 가 비어 있는 행(이 칸이 생기기 전에 찍힌 표시)은 적힌 비트를 그대로 믿는다 */
export function remindHave(row) {
  const have = Number(row?.remind) || 0, f = String(row?.remind_for || "");
  return !f || f === remindKey(row) ? have : 0;
}

// ---------------------------------------------------------------- 달력 파일 (iCalendar, RFC 5545)
const icsText = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const dateOnly = (day) => day.replace(/-/g, "");

/** 한 줄을 75바이트(UTF-8) 이내로 접는다. 이어지는 줄은 공백 한 칸으로 시작한다. 글자 중간(멀티바이트)에서는 자르지 않는다 */
export function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let cur = "", size = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > limit) { parts.push(cur); cur = ""; size = 0; limit = 74; }
    cur += ch; size += n;
  }
  if (cur) parts.push(cur);
  return parts.join("\r\n ");
}

const HALF_HOUR = 30 * 60e3;
/** 일정 목록 → 달력 파일 문자열 (CRLF).
 *  events: [{ uid, title, ms, day, allDay, kind:"deadline"|"start", desc?, url?, place?, cancelled? }]
 *  마감(deadline)은 그 시각에 끝나는 30분, 시작(start)은 그 시각부터 30분으로 넣는다. 종일 일정은 날짜만 넣는다.
 *  시각은 KST 를 UTC(Z)로 바꿔 적는다. 취소된 공고의 일정은 STATUS:CANCELLED */
export function icsOf(events, { name = "입찰알리미 일정", now = new Date(), host = "bid-alert", ttlHours = 6 } = {}) {
  const safeHost = String(host || "").replace(/[^A-Za-z0-9.-]/g, "") || "bid-alert";
  const stamp = utcStamp(now.getTime());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//bid-alert//schedule//KO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsText(name)}`, "X-WR-TIMEZONE:Asia/Seoul", `REFRESH-INTERVAL;VALUE=DURATION:PT${ttlHours}H`, `X-PUBLISHED-TTL:PT${ttlHours}H`];
  for (const e of events || []) {
    if (!e || !Number.isFinite(e.ms)) continue;
    lines.push("BEGIN:VEVENT", `UID:${String(e.uid || "").replace(/[^A-Za-z0-9가-힣._-]/g, "_").slice(0, 120)}@${safeHost}`, `DTSTAMP:${stamp}`);
    if (e.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${dateOnly(e.day)}`, `DTEND;VALUE=DATE:${dateOnly(shiftDay(e.day, 1))}`);
    } else {
      const start = e.kind === "start" ? e.ms : e.ms - HALF_HOUR;
      lines.push(`DTSTART:${utcStamp(start)}`, `DTEND:${utcStamp(start + HALF_HOUR)}`);
    }
    lines.push(`SUMMARY:${icsText(String(e.title || "").slice(0, 200))}`);
    if (e.desc) lines.push(`DESCRIPTION:${icsText(String(e.desc).slice(0, 900))}`);
    if (e.place) lines.push(`LOCATION:${icsText(String(e.place).slice(0, 120))}`);
    if (e.url && /^https?:\/\/[^\s]+$/.test(e.url)) lines.push(`URL:${e.url}`);
    lines.push(`STATUS:${e.cancelled ? "CANCELLED" : "CONFIRMED"}`, "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export const ICS_NOTE = "입찰알리미가 공고에 등록된 값으로 만든 참고용 일정입니다. 공고가 정정되면 바뀔 수 있으니 입찰 전에 나라장터 공고문을 확인하세요.";
/** 공고 한 건의 일정 → icsOf 에 넣을 일정 목록. only: 넣을 일정 종류(k) 목록 (없으면 전부) */
export function eventsOfBid(b, { origin = "", only = null, cancelled = false } = {}) {
  const url = origin && b?.id ? `${origin}/bid/${encodeURIComponent(b.id)}` : "";
  const name = String(b?.name || "").slice(0, 80);
  const org = b?.dminstt || b?.org || "";
  return timelineOf(b).filter((t) => !only || only.includes(t.k)).map((t) => ({
    uid: `${b.no || b.id}-${t.k}`, ms: t.ms, day: t.day, allDay: t.allDay, kind: t.kind, place: t.place || "", url, cancelled,
    title: `${cancelled ? "[취소] " : ""}${t.est ? "[추정] " : ""}${t.label}${t.allDay ? "" : ` ${t.at.slice(11)}`} · ${name}`,
    desc: [`${t.label}: ${t.at}${t.est ? " (추정)" : ""}`, t.est ? t.basis : "", org ? `수요기관: ${org}` : "", b?.no ? `공고번호: ${b.no}` : "", cancelled ? "취소된 공고입니다." : "", ICS_NOTE, url].filter(Boolean).join("\n"),
  }));
}
