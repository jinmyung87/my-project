import { fmtPct, toneClass, toneOf } from "@/lib/format";

export interface DecompositionPart {
  label: string;
  /** contribution in %p */
  value: number;
  /** small gray text under the label, e.g. "달러인덱스 +0.31%" or "+1,230원" */
  sub?: string;
}

/**
 * "왜 움직였나" 분해 카드: total change = part + part (+ …), each with a signed bar.
 * Bars grow right (red) for + and left (blue) for −, scaled to the largest absolute value.
 */
export function DecompositionCard({
  title = "왜 움직였나",
  headline,
  totalLabel,
  total,
  totalSub,
  parts,
  body,
  footnote,
}: {
  title?: string;
  headline: string;
  totalLabel: string;
  /** total change in % */
  total: number;
  totalSub?: string;
  parts: DecompositionPart[];
  body?: string;
  footnote?: string;
}) {
  const rows = [{ label: totalLabel, value: total, sub: totalSub, isTotal: true }, ...parts.map((p) => ({ ...p, isTotal: false }))];
  const max = Math.max(0.01, ...rows.map((r) => Math.abs(r.value)));
  return (
    <div className="card">
      <p className="text-xs font-semibold text-muted">{title}</p>
      <p className="mt-1 text-lg font-bold leading-snug text-ink">{headline}</p>
      <ul className="mt-4 space-y-3">
        {rows.map((r, i) => {
          const tone = toneOf(r.value);
          const width = (Math.abs(r.value) / max) * 50;
          return (
            <li key={i} className={r.isTotal ? "border-b border-line pb-3" : ""}>
              <div className="flex items-baseline justify-between gap-3">
                <span className={`text-sm ${r.isTotal ? "font-bold text-ink" : "font-medium text-sub"}`}>
                  {!r.isTotal && <span className="mr-1 text-muted">{i === 1 ? "=" : "+"}</span>}
                  {r.label}
                  {r.sub && <span className="num ml-1.5 text-xs font-normal text-muted">{r.sub}</span>}
                </span>
                <span className={`num shrink-0 text-sm font-bold ${toneClass(tone)}`}>
                  {fmtPct(r.value)}
                  {!r.isTotal && "p"}
                </span>
              </div>
              <div className="relative mt-1.5 h-2 rounded-full bg-bg" aria-hidden="true">
                <span className="absolute left-1/2 top-0 h-full w-px bg-line" />
                {tone !== "flat" && (
                  <span
                    className={`absolute top-0 h-full rounded-full ${tone === "up" ? "bg-up" : "bg-down"}`}
                    style={tone === "up" ? { left: "50%", width: `${width}%` } : { right: "50%", width: `${width}%` }}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {body && <p className="mt-4 text-sm leading-6 text-sub">{body}</p>}
      {footnote && <p className="mt-2 text-xs leading-5 text-muted">{footnote}</p>}
    </div>
  );
}
