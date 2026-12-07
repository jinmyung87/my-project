import Link from "next/link";
import { DISCLAIMER } from "@/lib/site";

/**
 * Investment disclaimer box (투자 유의사항) — put at the bottom of every market page.
 * `extra` adds page-specific notes, e.g. "금 소매가격은 업체 공제율을 반영한 추정치입니다."
 */
export function Disclaimer({ extra, className = "" }: { extra?: string | string[]; className?: string }) {
  const notes = (Array.isArray(extra) ? extra : extra ? [extra] : []).filter(Boolean);
  return (
    <aside aria-label="투자 유의사항" className={`rounded-2xl border border-line bg-bg/70 p-4 text-xs leading-5 text-muted ${className}`}>
      <p className="mb-1 flex items-center gap-1.5 font-semibold text-sub">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="10" cy="10" r="7.5" />
          <path d="M10 6.2v4.6M10 13.6v.2" strokeLinecap="round" />
        </svg>
        투자 유의사항
      </p>
      <p>{DISCLAIMER}</p>
      {notes.map((n, i) => (
        <p key={i} className="mt-1">
          {n}
        </p>
      ))}
      <p className="mt-1">
        <Link href="/disclaimer" className="inline-flex min-h-11 items-center font-medium text-sub underline underline-offset-2 hover:text-ink">
          투자 유의사항·광고 고지 전문 보기 →
        </Link>
      </p>
    </aside>
  );
}
