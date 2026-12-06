import Link from "next/link";
import { NAV, SITE } from "@/lib/site";

/** Sticky top bar: logo, keyword navigation (horizontal scroll on mobile), premium CTA. */
export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-brand text-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-extrabold tracking-tight" aria-label={`${SITE.name} 홈`}>
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="#c9a227" />
            <path d="M7 21l6-6 4 4 8-9" fill="none" stroke="#0f1b33" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="25" cy="10" r="2.2" fill="#0f1b33" />
          </svg>
          <span className="text-[17px]">{SITE.name}</span>
        </Link>
        <nav aria-label="주요 시세" className="no-scrollbar -mr-2 hidden flex-1 overflow-x-auto md:block">
          <ul className="flex items-center gap-1 text-sm font-medium">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className="block rounded-lg px-2.5 py-1.5 whitespace-nowrap text-white/85 hover:bg-white/10 hover:text-white">
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Link href="/premium" className="rounded-lg bg-accent px-3 py-1.5 text-sm font-bold text-brand hover:brightness-95">
            프리미엄
          </Link>
        </div>
      </div>
      <nav aria-label="주요 시세 (모바일)" className="no-scrollbar overflow-x-auto border-t border-white/10 md:hidden">
        <ul className="flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className="block rounded-lg px-2.5 py-1 whitespace-nowrap text-white/85 hover:bg-white/10">
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
