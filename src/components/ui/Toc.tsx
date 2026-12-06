export interface TocItem {
  /** id of the target section (Section `id`) */
  id: string;
  label: string;
}

/**
 * "바로가기" chip row linking to sections on the same page (horizontal scroll on mobile).
 * Sections already have `scroll-mt-20` so the sticky header does not cover the heading.
 */
export function Toc({ items, title = "바로가기", className = "" }: { items: TocItem[]; title?: string; className?: string }) {
  if (!items.length) return null;
  return (
    <nav aria-label={title} className={`no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 ${className}`}>
      <ul className="flex items-center gap-1.5 whitespace-nowrap">
        <li aria-hidden="true" className="mr-0.5 text-xs font-semibold text-muted">
          {title}
        </li>
        {items.map((it) => (
          <li key={it.id}>
            <a href={`#${it.id}`} className="chip hover:border-brand-2/40 hover:text-ink">
              {it.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
