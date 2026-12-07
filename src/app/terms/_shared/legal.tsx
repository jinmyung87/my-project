import type { ReactNode } from "react";
import Link from "next/link";
import { Callout } from "@/components/ui/Callout";
import { SITE } from "@/lib/site";

/**
 * Shared pieces for the legal pages (/terms, /privacy, /disclaimer) and the policy sections of /about, /premium.
 * Update LEGAL_UPDATED whenever the legal copy changes — it is shown on the pages and used as sitemap lastModified.
 */
export const LEGAL_UPDATED = "2026-12-07";
export const LEGAL_UPDATED_LABEL = "2026년 12월 7일";

/** Placeholder that the operator must fill in before launch (rendered visibly so it cannot be missed). */
export const SIMILAR_ADVISORY_PLACEHOLDER = "[유사투자자문업 신고번호: 신고 후 기재]";
export const EFFECTIVE_DATE_PLACEHOLDER = "[시행일: 서비스 개시일 확정 후 기재]";

/** Visible "draft" banner — every legal page starts with it. */
export function LegalDraftNote({ children }: { children?: ReactNode }) {
  return (
    <Callout tone="warn" title="초안 — 서비스 개시 전 법률 검토 필요">
      {children ?? "이 문서는 서비스 준비 단계의 초안입니다. 법률 전문가 검토와 사업자 정보 확정 후 내용이 바뀔 수 있습니다."} (초안 작성일{" "}
      {LEGAL_UPDATED_LABEL})
    </Callout>
  );
}

export function LegalHeader({ title, lead }: { title: string; lead: ReactNode }) {
  return (
    <header>
      <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{title}</h1>
      <p className="mt-2 text-sm leading-6 text-sub">{lead}</p>
    </header>
  );
}

/** One numbered article / section of a legal document. */
export function LegalSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-28">
      <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-7 text-sub [&_a]:text-brand-2 [&_a]:underline-offset-2 hover:[&_a]:underline [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

/** Simple responsive table for legal pages (scrolls horizontally on mobile). */
export function LegalTable({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="table-scroll">
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className="!whitespace-normal align-top text-[13px] leading-6 text-sub">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Operator info from SITE.company (placeholders until the env values are set). */
export function OperatorInfo() {
  const c = SITE.company;
  const rows: Array<[string, string]> = [
    ["상호", c.name],
    ["대표자", c.ceo],
    ["사업자등록번호", c.bizNo],
    ["통신판매업 신고번호", c.mailOrderNo],
    ["주소", c.address],
    ["이메일", SITE.contactEmail],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px] leading-6">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-medium text-ink">{k}</dt>
          <dd className="text-sub">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Cross links between the legal / trust pages. */
export function LegalLinks({ current }: { current: string }) {
  const links = [
    { href: "/terms", label: "이용약관" },
    { href: "/privacy", label: "개인정보처리방침" },
    { href: "/disclaimer", label: "투자 유의사항·광고 고지" },
    { href: "/about", label: "서비스 소개·데이터 출처" },
    { href: "/premium", label: "프리미엄 멤버십" },
  ].filter((l) => l.href !== current);
  return (
    <nav aria-label="관련 문서" className="flex flex-wrap gap-2">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className="chip hover:border-brand-2/40 hover:text-ink">
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Attach the right Korean particle to a word (brand names change — never hard-code "는/은").
 * josa("시세나침반", "은/는") → "시세나침반은". Non-Hangul endings fall back to the no-batchim form.
 */
export function josa(word: string, pair: "은/는" | "이/가" | "을/를" | "과/와"): string {
  const [withBatchim, without] = pair.split("/");
  const code = word.charCodeAt(word.length - 1);
  const isHangul = code >= 0xac00 && code <= 0xd7a3;
  const hasBatchim = isHangul && (code - 0xac00) % 28 !== 0;
  return word + (hasBatchim ? withBatchim : without);
}
