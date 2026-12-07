import Link from "next/link";
import { SITE } from "@/lib/site";
import { HeaderNav } from "./HeaderNav";

/** Sticky top bar: logo, keyword navigation (horizontal scroll on mobile), premium CTA. */
export function Header() {
  return (
    <header className="on-dark sticky top-0 z-40 border-b border-white/10 bg-brand text-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
        <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2 font-extrabold tracking-tight" aria-label={`${SITE.name} 홈`}>
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="#c9a227" />
            <path d="M7 21l6-6 4 4 8-9" fill="none" stroke="#0f1b33" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="25" cy="10" r="2.2" fill="#0f1b33" />
          </svg>
          <span className="text-[17px]">{SITE.name}</span>
        </Link>
        <nav aria-label="주요 시세" className="no-scrollbar -mr-2 hidden flex-1 overflow-x-auto md:block">
          <HeaderNav variant="desktop" />
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Link href="/premium" className="flex min-h-9 items-center rounded-lg bg-accent px-3 text-sm font-bold text-brand hover:brightness-95">
            프리미엄
          </Link>
        </div>
      </div>
      {/* Mobile: one swipeable row; the right-edge fade hints that it scrolls. */}
      <div className="relative border-t border-white/10 md:hidden">
        <nav aria-label="주요 시세 (모바일)" className="no-scrollbar overflow-x-auto">
          <HeaderNav variant="mobile" />
        </nav>
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-brand to-transparent" />
      </div>
    </header>
  );
}
