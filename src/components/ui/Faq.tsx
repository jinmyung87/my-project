import type { FaqItem } from "@/lib/analysis/contracts";
import { JsonLd } from "@/components/seo/JsonLd";
import { faqJsonLd } from "@/lib/seo";
import { Section } from "./Section";

/**
 * Accessible FAQ accordion (<details>/<summary>, works without JS) + FAQPage JSON-LD.
 * Answers may contain "\n" — each line becomes a paragraph.
 * Pass `title=""` to render without the section heading.
 */
export function Faq({
  items,
  title = "자주 묻는 질문",
  subtitle,
  id = "faq",
  jsonLd = true,
  defaultOpen = 0,
  className = "",
}: {
  items: FaqItem[];
  title?: string;
  subtitle?: string;
  /** anchor id for the section */
  id?: string;
  /** emit FAQPage JSON-LD (only one FAQPage per page — disable for secondary FAQ blocks) */
  jsonLd?: boolean;
  /** how many items start expanded (default: none) */
  defaultOpen?: number;
  className?: string;
}) {
  const list = items.filter((f) => f.q.trim() && f.a.trim());
  if (!list.length) return null;
  return (
    <Section id={id} title={title || undefined} subtitle={subtitle} className={className}>
      <div className="card divide-y divide-line p-0 sm:p-0">
        {list.map((f, i) => (
          <details key={i} className="group px-4 sm:px-5" open={i < defaultOpen}>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-3 py-3.5 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
              <span className="flex gap-2">
                <span aria-hidden="true" className="shrink-0 text-brand-2">
                  Q.
                </span>
                <span>{f.q}</span>
              </span>
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                className="mt-0.5 h-5 w-5 shrink-0 text-muted transition-transform group-open:rotate-180"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <div className="-mt-1 space-y-2 pb-4 pl-6 text-sm leading-6 text-sub">
              {f.a
                .split(/\n+/)
                .filter(Boolean)
                .map((line, k) => (
                  <p key={k}>{line}</p>
                ))}
            </div>
          </details>
        ))}
      </div>
      {jsonLd && <JsonLd data={faqJsonLd(list)} />}
    </Section>
  );
}
