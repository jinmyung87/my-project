import { arrowOf, fmtPct, fmtSigned, toneClass, toneOf } from "@/lib/format";

/**
 * Korean-convention change text: ▲ red for up, ▼ blue for down.
 * <ChangeText pct={-1.23} /> → "▼ 1.23%" in blue; with `value` → "▼ 120 (-1.23%)".
 */
export function ChangeText({
  value,
  pct,
  currency = "KRW",
  className = "",
  showArrow = true,
  digits = 2,
}: {
  value?: number;
  pct?: number;
  currency?: string;
  className?: string;
  showArrow?: boolean;
  digits?: number;
}) {
  const basis = pct ?? value;
  const tone = toneOf(basis);
  const arrow = "";
  let text: string;
  if (value !== undefined && pct !== undefined) {
    text = `${arrow}${fmtSigned(Math.abs(value), currency).replace(/^\+/, "")} (${fmtPct(pct, digits)})`;
  } else if (pct !== undefined) {
    text = `${arrow}${fmtPct(Math.abs(pct), digits, false)}`;
  } else if (value !== undefined) {
    text = `${arrow}${fmtSigned(Math.abs(value), currency).replace(/^\+/, "")}`;
  } else {
    text = "-";
  }
  // The ▲/▼ glyph is decorative; screen readers get the word instead ("상승 1.23%").
  const word = tone === "up" ? "상승" : tone === "down" ? "하락" : "보합";
  return (
    <span className={`num font-semibold ${toneClass(tone)} ${className}`}>
      {showArrow && basis !== undefined && (
        <>
          <span aria-hidden="true">{arrowOf(basis)} </span>
          <span className="sr-only">{word} </span>
        </>
      )}
      {text}
    </span>
  );
}

/** Plain signed percent with color, e.g. "+3.21%" (for tables). */
export function PctText({ pct, className = "", digits = 2 }: { pct?: number | null; className?: string; digits?: number }) {
  if (pct === undefined || pct === null || !Number.isFinite(pct)) return <span className="text-muted">-</span>;
  return <span className={`num ${toneClass(toneOf(pct))} ${className}`}>{fmtPct(pct, digits)}</span>;
}
