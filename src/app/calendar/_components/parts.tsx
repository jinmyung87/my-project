import Link from "next/link";
import type { ReactNode } from "react";
import { Section } from "@/components/ui/Section";
import { CALENDAR_AS_OF, KIND_META, type CalendarKind } from "@/lib/calendar";
import type { WhyItem } from "@/lib/calendar/content";
import { REACTION_ASSETS, type ReactionTable } from "@/lib/calendar/server";
import { fmtDateKeyKo } from "@/lib/calendar/time";
import { fmtKstDateTime, fmtPct, toneClass, toneOf } from "@/lib/format";

export interface SourceRef {
  label: string;
  url: string;
}

/** "출처: … · 2026년 12월 8일(화) 확인" */
export function SourceLine({ sources, note }: { sources: SourceRef[]; note?: string }) {
  const unique = sources.filter((s, i) => sources.findIndex((x) => x.url === s.url) === i);
  return (
    <p className="mt-3 text-xs leading-5 text-muted">
      출처:{" "}
      {unique.map((s, i) => (
        <span key={s.url}>
          {i > 0 && " · "}
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="link">
            {s.label}
          </a>
        </span>
      ))}{" "}
      · {fmtDateKeyKo(CALENDAR_AS_OF, true)} 확인{note ? ` · ${note}` : ""}
    </p>
  );
}

/** Link to the .ics file for a calendar kind. */
export function IcsLink({ kind, className = "" }: { kind: CalendarKind; className?: string }) {
  const m = KIND_META[kind];
  return (
    <a href={m.ics} download className={`btn-ghost ${className}`} aria-label={`${m.linkLabel} 캘린더 앱에 추가 (.ics 파일)`}>
      캘린더에 추가 (.ics)
    </a>
  );
}

export function Table({ caption, head, children, minWidth = true }: { caption: string; head: ReactNode[]; children: ReactNode; minWidth?: boolean }) {
  return (
    <div className="table-scroll">
      <table className={`data-table ${minWidth ? "" : "min-w-0"}`}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** "지남" marker for rows before the reference time. */
export function PastMark({ past }: { past: boolean }) {
  return past ? <span className="ml-1 rounded bg-bg px-1 text-[11px] text-muted">지남</span> : null;
}

const ASSET_LINKS = [
  { href: "/exchange", label: "환율" },
  { href: "/gold", label: "금시세" },
  { href: "/bitcoin", label: "비트코인" },
  { href: "/stocks", label: "주식" },
  { href: "/analysis", label: "차트 분석" },
];

export function WhySection({ items, title = "왜 시장이 주목하나" }: { items: WhyItem[]; title?: string }) {
  return (
    <Section id="why" title={title} subtitle="일반적인 해석이며 매번 같은 방향으로 움직이지는 않습니다">
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((w) => (
          <div key={w.title} className="card">
            <h3 className="font-semibold text-ink">{w.title}</h3>
            <p className="mt-1 text-sm leading-6 text-sub">{w.body}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {ASSET_LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="chip hover:bg-bg">
            지금 {l.label} 보기 →
          </Link>
        ))}
      </div>
    </Section>
  );
}

/** "발표일 시장 반응" table (descriptive, data-derived). Renders nothing when no row has data. */
export function ReactionSection({ table, name }: { table: ReactionTable; name: string }) {
  if (!table.rows.length) return null;
  return (
    <Section id="reaction" title="발표일 시장 반응" subtitle={`지난 ${name} 발표일 종가의 전 거래일 대비 등락률`}>
      <div className="card">
        <Table caption={`지난 ${name} 발표일 원/달러·금·S&P 500·비트코인 등락률`} head={["발표일(미국)", ...REACTION_ASSETS.map((a) => a.label)]}>
          {table.rows.map((r) => (
            <tr key={r.id}>
              <td>
                <span className="font-medium text-ink">{fmtDateKeyKo(r.date, true)}</span>
              </td>
              {r.changes.map((c, i) => (
                <td key={REACTION_ASSETS[i].key} className={`num text-right ${c === null ? "text-muted" : toneClass(toneOf(c))}`}>
                  {c === null ? "-" : fmtPct(c)}
                </td>
              ))}
            </tr>
          ))}
        </Table>
        <p className="mt-3 text-xs leading-5 text-muted">
          발표가 있었던 미국 날짜의 일간 종가를 바로 전 거래일 종가와 비교한 값입니다(원/달러는 국제 시장 환율, 금은 국제 선물, 비트코인은 UTC 기준 일봉). 그날 움직임에는
          발표 외의 요인도 섞여 있으며, 과거 반응이 앞으로의 움직임을 뜻하지 않습니다.
          {table.source ? ` 데이터: ${table.source}` : ""}
          {table.fetchedAt ? ` · ${fmtKstDateTime(table.fetchedAt)} 기준 (KST)` : ""}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {REACTION_ASSETS.map((a) => (
            <Link key={a.key} href={a.href} className="chip hover:bg-bg">
              {a.label} 시세 →
            </Link>
          ))}
        </div>
      </div>
    </Section>
  );
}
