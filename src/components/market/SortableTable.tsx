"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type MouseEvent } from "react";
import type { Tone } from "@/lib/types";

export interface SortableHeader {
  label: string;
  /** numbers should be 'right' (default 'left') */
  align?: "left" | "right";
  sortable?: boolean;
  /** hide this column below the `sm` breakpoint (keep the table narrow on phones) */
  hideOnMobile?: boolean;
}

export interface SortableCell {
  /** pre-formatted display text, e.g. "63,408,000원" */
  text: string;
  /** numeric sort key (raw value). Cells without it sort last. Text columns may omit it (sorted by text). */
  sort?: number;
  /** price-direction color: up = red, down = blue */
  tone?: Tone;
  /** small gray second line, e.g. symbol "BTC" or "$46,490" */
  sub?: string;
  /** small round logo (e.g. CoinGecko image URL) shown before the text */
  image?: string;
  /** tiny marker after the text, e.g. "유의" or "추정" */
  badge?: string;
}

export interface SortableRow {
  /** stable unique key */
  key: string;
  /** whole row navigates here; the `linkCol` cell becomes a real <Link> (crawlable, keyboard accessible) */
  href?: string;
  /** one cell per header, same order */
  cells: SortableCell[];
}

export type SortDir = "asc" | "desc";

const collator = new Intl.Collator("ko", { numeric: true, sensitivity: "base" });
const TONE_CLASS: Record<Tone, string> = { up: "text-up", down: "text-down", flat: "text-sub" };

function finite(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function sortRows(rows: SortableRow[], col: number, dir: SortDir): SortableRow[] {
  const numeric = rows.some((r) => finite(r.cells[col]?.sort));
  const withVal: SortableRow[] = [];
  const missing: SortableRow[] = [];
  for (const r of rows) {
    const c = r.cells[col];
    const has = numeric ? finite(c?.sort) : Boolean(c && c.text && c.text !== "-");
    (has ? withVal : missing).push(r);
  }
  withVal.sort((a, b) => {
    const d = numeric ? (a.cells[col].sort as number) - (b.cells[col].sort as number) : collator.compare(a.cells[col].text, b.cells[col].text);
    return dir === "asc" ? d : -d;
  });
  return [...withVal, ...missing];
}

function SortIcon({ dir }: { dir: SortDir | null }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 10 14" className="h-3 w-2.5 shrink-0">
      <path d="M5 1L9 5.5H1z" fill={dir === "asc" ? "var(--color-ink)" : "var(--color-line)"} />
      <path d="M5 13L1 8.5h8z" fill={dir === "desc" ? "var(--color-ink)" : "var(--color-line)"} />
    </svg>
  );
}

/**
 * Sortable, paginated ("더 보기") data table. Client Component — pass PLAIN DATA only (pre-formatted strings + numeric sort keys).
 * Every row is rendered into the HTML (rows past `pageSize` are `hidden` until "더 보기") so all links stay crawlable.
 * Horizontal scroll on mobile via `.table-scroll` / `.data-table` (globals.css).
 */
export function SortableTable({
  headers,
  rows,
  initialSort,
  pageSize,
  caption,
  linkCol = 0,
  emptyText = "표시할 데이터가 없습니다.",
  tableClassName = "",
  className = "",
}: {
  headers: SortableHeader[];
  rows: SortableRow[];
  /** initial sort (column index + direction); default: keep the given row order */
  initialSort?: { col: number; dir: SortDir };
  /** show this many rows first, then a "더 보기" button */
  pageSize?: number;
  /** accessible table caption (visually hidden) */
  caption?: string;
  /** column index rendered as the row <Link> (default 0 — use 1 when column 0 is a rank number) */
  linkCol?: number;
  emptyText?: string;
  /** extra classes for <table>, e.g. "min-w-0" for narrow tables */
  tableClassName?: string;
  className?: string;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<{ col: number; dir: SortDir } | null>(initialSort ?? null);
  const [visible, setVisible] = useState<number>(pageSize && pageSize > 0 ? pageSize : Number.POSITIVE_INFINITY);

  const sorted = sort ? sortRows(rows, sort.col, sort.dir) : rows;
  // Rows past `visible` stay in the HTML (hidden) so crawlers still see every row and link.
  const remaining = Math.max(0, sorted.length - visible);
  const paged = typeof pageSize === "number" && pageSize > 0;
  const step = paged ? (pageSize as number) : sorted.length;
  const canCollapse = paged && remaining <= 0 && sorted.length > (pageSize as number);

  function onSort(col: number) {
    setSort((prev) =>
      prev && prev.col === col ? { col, dir: prev.dir === "asc" ? "desc" : "asc" } : { col, dir: headers[col]?.align === "right" ? "desc" : "asc" },
    );
  }

  function onRowClick(e: MouseEvent<HTMLTableRowElement>, href?: string) {
    if (!href || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((e.target as HTMLElement).closest("a,button,input,select,textarea,label")) return;
    router.push(href);
  }

  const hideCls = (i: number) => (headers[i]?.hideOnMobile ? "hidden sm:table-cell" : "");

  return (
    <div className={className}>
      <div className="table-scroll">
        <table className={`data-table ${tableClassName}`}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {headers.map((h, i) => {
                const right = h.align === "right";
                const active = sort?.col === i ? sort.dir : null;
                return (
                  <th
                    key={i}
                    scope="col"
                    aria-sort={h.sortable ? (active === "asc" ? "ascending" : active === "desc" ? "descending" : "none") : undefined}
                    className={`${right ? "text-right" : "text-left"} ${hideCls(i)}`}
                  >
                    {h.sortable ? (
                      <button
                        type="button"
                        onClick={() => onSort(i)}
                        className={`inline-flex items-center gap-1 rounded hover:text-ink ${right ? "flex-row-reverse" : ""} ${active ? "text-ink" : ""}`}
                      >
                        <SortIcon dir={active} />
                        <span>{h.label}</span>
                      </button>
                    ) : (
                      h.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr>
                <td colSpan={headers.length} className="py-8 text-center text-sm text-muted">
                  {emptyText}
                </td>
              </tr>
            )}
            {sorted.map((row, idx) => (
              <tr
                key={row.key}
                hidden={idx >= visible}
                onClick={row.href ? (e) => onRowClick(e, row.href) : undefined}
                className={row.href ? "cursor-pointer transition-colors hover:bg-bg/80" : undefined}
              >
                {headers.map((h, ci) => {
                  const c = row.cells[ci];
                  const right = h.align === "right";
                  if (!c) return <td key={ci} className={hideCls(ci)} />;
                  const content = (
                    <span className={`inline-flex items-center gap-2 ${right ? "justify-end" : ""}`}>
                      {c.image && <Image src={c.image} alt="" width={20} height={20} unoptimized className="h-5 w-5 shrink-0 rounded-full bg-bg" />}
                      <span className="min-w-0">
                        <span className={`block ${c.tone ? `font-semibold ${TONE_CLASS[c.tone]}` : ci === linkCol ? "font-semibold text-ink" : "text-ink"}`}>
                          {c.text}
                          {c.badge && (
                            <span className="ml-1 inline-flex rounded border border-amber-200 bg-amber-50 px-1 py-px align-middle text-[10px] font-semibold text-amber-700">
                              {c.badge}
                            </span>
                          )}
                        </span>
                        {c.sub && <span className="block text-[11px] font-normal text-muted">{c.sub}</span>}
                      </span>
                    </span>
                  );
                  return (
                    <td key={ci} className={`${right ? "num text-right" : ""} ${hideCls(ci)}`}>
                      {ci === linkCol && row.href ? (
                        <Link href={row.href} className="hover:underline">
                          {content}
                        </Link>
                      ) : (
                        content
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(remaining > 0 || canCollapse) && (
        <div className="mt-3 flex justify-center gap-2">
          {remaining > 0 && (
            <button type="button" className="btn-ghost w-full sm:w-auto" onClick={() => setVisible((v) => v + step)}>
              더 보기 <span className="num text-muted">({remaining}개 남음)</span>
            </button>
          )}
          {canCollapse && (
            <button type="button" className="btn-ghost w-full sm:w-auto" onClick={() => setVisible(step)}>
              접기
            </button>
          )}
        </div>
      )}
    </div>
  );
}
