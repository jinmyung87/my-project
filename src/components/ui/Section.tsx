import type { ReactNode } from "react";

/** Titled content block. `id` makes it linkable from the page TOC. */
export function Section({
  id,
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  id?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={`scroll-mt-20 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-end justify-between gap-3">
          {/* min-w-0: long Korean subtitles wrap instead of pushing the action link off-screen */}
          <div className="min-w-0">
            {title && <h2 className="text-lg font-bold tracking-tight text-ink sm:text-xl">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0 text-sm">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
