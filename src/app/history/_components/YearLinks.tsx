import Link from "next/link";

/** Chip row of year links ("2017년" …), newest first. */
export function YearLinks({ years, href, current, label }: { years: number[]; href: (y: number) => string; current?: number; label?: (y: number) => string }) {
  const list = [...years].sort((a, b) => b - a);
  return (
    <ul className="flex flex-wrap gap-2">
      {list.map((y) => (
        <li key={y}>
          {y === current ? (
            <span aria-current="page" className="chip border-brand-2 bg-brand-2/10 text-brand-2">
              {label ? label(y) : `${y}년`}
            </span>
          ) : (
            <Link href={href(y)} className="chip hover:border-brand-2/40 hover:text-ink">
              {label ? label(y) : `${y}년`}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
