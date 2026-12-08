/**
 * iCalendar (RFC 5545) builder for /calendar/<type>.ics. Pure and deterministic: DTSTAMP comes from the
 * data's as-of date, never the clock, so the route stays static.
 */
import { SITE } from "../site";
import { CALENDAR_AS_OF, type CalEvent, type CalendarKind, KIND_META, eventsOfKind } from "./index";
import { addDays } from "./time";

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

const enc = new TextEncoder();

/** Fold a content line at 75 octets (UTF-8 safe: never splits a character). */
export function foldLine(line: string): string {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > limit) {
      out.push(cur);
      cur = " ";
      bytes = 1;
      limit = 75;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n");
}

function utcStamp(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function dateValue(dateKey: string): string {
  return dateKey.replace(/-/g, "");
}

function host(): string {
  try {
    return new URL(SITE.url).host;
  } catch {
    return "sisecompass";
  }
}

export function buildIcs(events: CalEvent[], opts: { name: string; pagePath: string }): string {
  const stamp = `${dateValue(CALENDAR_AS_OF)}T000000Z`;
  const pageUrl = `${SITE.url}${opts.pagePath}`;
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${esc(SITE.name)}//Economic Calendar//KO`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(`${opts.name} | ${SITE.name}`)}`,
    "X-WR-TIMEZONE:Asia/Seoul",
    "REFRESH-INTERVAL;VALUE=DURATION:P1W",
    "X-PUBLISHED-TTL:P1W",
  ];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.id}@${host()}`, `DTSTAMP:${stamp}`);
    if (e.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${dateValue(e.localDate)}`, `DTEND;VALUE=DATE:${dateValue(addDays(e.localDate, 1))}`, "TRANSP:TRANSPARENT");
    } else {
      lines.push(`DTSTART:${utcStamp(e.unix)}`, `DTEND:${utcStamp(Math.max(e.endUnix, e.unix + 15 * 60))}`);
    }
    const desc = [e.detail, e.localTimeLabel ? `현지 시각: ${e.localTimeLabel}` : null, `출처: ${e.sourceUrl}`, `자세히: ${pageUrl}`]
      .filter(Boolean)
      .join("\n");
    lines.push(`SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(desc)}`, `URL:${pageUrl}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** Response for /calendar/<kind>.ics route handlers (static — no request data, no clock). */
export function icsResponse(kind: CalendarKind): Response {
  const meta = KIND_META[kind];
  const body = buildIcs(eventsOfKind(kind), { name: meta.linkLabel, pagePath: meta.href });
  const file = meta.ics.split("/").pop() ?? "calendar.ics";
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${file}"`,
      "Cache-Control": "public, max-age=86400",
    },
  });
}
