import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbJsonLd } from "@/lib/seo";

export interface BreadcrumbItem {
  /** visible label, e.g. "환율" */
  name: string;
  /** path starting with '/', e.g. "/exchange" */
  href: string;
}

/**
 * Visible breadcrumb trail ("홈 › 환율 › 엔화 환율") + BreadcrumbList JSON-LD.
 * Do NOT include 홈 in `items` — it is prepended automatically. The last item is the current page.
 */
export function Breadcrumbs({ items, className = "" }: { items: BreadcrumbItem[]; className?: string }) {
  if (!items.length) return null;
  const trail: BreadcrumbItem[] = [{ name: "홈", href: "/" }, ...items];
  return (
    <>
      <nav aria-label="현재 위치" className={`no-scrollbar overflow-x-auto ${className}`}>
        <ol className="flex items-center gap-1 text-xs whitespace-nowrap text-muted">
          {trail.map((it, i) => {
            const last = i === trail.length - 1;
            return (
              <li key={`${it.href}-${i}`} className="flex items-center gap-1">
                {i > 0 && (
                  <span aria-hidden="true" className="text-line">
                    ›
                  </span>
                )}
                {last ? (
                  <span aria-current="page" className="font-medium text-sub">
                    {it.name}
                  </span>
                ) : (
                  <Link href={it.href} className="hover:text-ink hover:underline">
                    {it.name}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <JsonLd data={breadcrumbJsonLd(items.map((it) => ({ name: it.name, path: it.href })))} />
    </>
  );
}
