"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { NAV } from "@/lib/site";

type Variant = "desktop" | "mobile";

/** "/exchange/jpy" belongs to "/exchange"; "/crypto/bitcoin" stays under "/crypto" (only exact "/bitcoin" is 비트코인). */
function isActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavList({ variant, pathname }: { variant: Variant; pathname: string | null }) {
  const mobile = variant === "mobile";
  return (
    <ul className={mobile ? "flex items-center gap-0.5 px-2 text-[13px] font-medium" : "flex items-center gap-1 text-sm font-medium"}>
      {NAV.map((n) => {
        const active = isActive(pathname, n.href);
        return (
          <li key={n.href}>
            <Link
              href={n.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center whitespace-nowrap transition-colors ${
                mobile ? "min-h-11 border-b-2 px-2.5" : "min-h-9 rounded-lg px-2.5"
              } ${
                active
                  ? mobile
                    ? "border-accent font-bold text-white"
                    : "bg-white/15 font-bold text-white"
                  : `${mobile ? "border-transparent" : ""} text-white/85 hover:bg-white/10 hover:text-white`
              }`}
            >
              {n.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ActiveNavList({ variant }: { variant: Variant }) {
  return <NavList variant={variant} pathname={usePathname()} />;
}

/**
 * Header navigation with the current section marked (aria-current + visual state).
 * usePathname() can suspend on routes with runtime params under Cache Components, so it sits in its own
 * Suspense boundary whose fallback is the same list without a marked item: the links are always in the HTML.
 */
export function HeaderNav({ variant }: { variant: Variant }) {
  return (
    <Suspense fallback={<NavList variant={variant} pathname={null} />}>
      <ActiveNavList variant={variant} />
    </Suspense>
  );
}
