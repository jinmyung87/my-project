/**
 * Internal building blocks shared by the calculators. Import ONLY from the "use client" calculator files
 * (this module has no directive of its own and its components take callback props).
 */
import { useId, type ChangeEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { fmtKstDateTime, isoOf } from "@/lib/format";
import { formatAmountInput, mapCaret } from "./calc";

/* ───────────────────────────── Shell ───────────────────────────── */

export function ToolShell({
  title,
  description,
  asOf,
  className = "",
  children,
}: {
  /** rendered as <h3> (pages wrap calculators in an <h2> Section) */
  title?: string;
  description?: ReactNode;
  /** unix seconds of the prices used */
  asOf?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`card ${className}`}>
      {(title || description) && (
        <div className="mb-4">
          {title && <h3 className="text-base font-bold tracking-tight text-ink sm:text-lg">{title}</h3>}
          {description && <p className="mt-0.5 text-sm leading-6 text-muted">{description}</p>}
        </div>
      )}
      {children}
      {asOf ? (
        <p className="mt-3 text-[11px] text-muted">
          시세 기준: <time dateTime={isoOf(asOf)}>{fmtKstDateTime(asOf)}</time> (KST)
        </p>
      ) : null}
    </div>
  );
}

/* ───────────────────────────── Inputs ───────────────────────────── */

export function FieldLabel({ htmlFor, id, children }: { htmlFor?: string; id?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} id={id} className="block text-xs font-semibold text-sub">
      {children}
    </label>
  );
}

/**
 * Numeric text field with live thousands separators (caret kept in place), mobile decimal keypad
 * and an optional unit suffix ("원", "USD", "%").
 */
export function AmountField({
  label,
  value,
  onValueChange,
  suffix,
  hint,
  maxDecimals = 0,
  placeholder = "0",
  size = "lg",
  className = "",
}: {
  label: ReactNode;
  /** formatted text, e.g. "1,000,000" */
  value: string;
  onValueChange: (next: string) => void;
  suffix?: ReactNode;
  /** helper line under the field (e.g. "100만원") */
  hint?: ReactNode;
  maxDecimals?: number;
  placeholder?: string;
  size?: "lg" | "md";
  className?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const raw = el.value;
    const caret = el.selectionStart ?? raw.length;
    const next = formatAmountInput(raw, maxDecimals);
    if (next === raw) {
      onValueChange(next);
      return;
    }
    // Commit synchronously, then restore the caret next to the digit the user just typed.
    flushSync(() => onValueChange(next));
    if (document.activeElement === el) {
      const pos = mapCaret(raw, caret, next);
      el.setSelectionRange(pos, pos);
    }
  }

  return (
    <div className={`min-w-0 ${className}`}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative mt-1.5">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          value={value}
          onChange={handleChange}
          placeholder={placeholder}
          aria-describedby={hint ? hintId : undefined}
          className={`num block w-full rounded-xl border border-line bg-surface pl-3.5 font-bold text-ink outline-none transition-colors placeholder:font-semibold placeholder:text-muted/50 focus:border-brand-2 focus:ring-2 focus:ring-brand-2/15 ${
            suffix ? "pr-16" : "pr-3.5"
          } ${size === "lg" ? "h-14 text-xl" : "h-12 text-base"}`}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm font-semibold text-muted">
            {suffix}
          </span>
        )}
      </div>
      {hint && (
        <p id={hintId} className="num mt-1 min-h-4 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function SelectField({
  label,
  value,
  onValueChange,
  options,
  className = "",
}: {
  label: ReactNode;
  value: string;
  onValueChange: (next: string) => void;
  options: Array<{ value: string; label: string }>;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`min-w-0 ${className}`}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative mt-1.5">
        <select
          id={id}
          value={value}
          onChange={(e) => onValueChange(e.currentTarget.value)}
          className="block h-12 w-full appearance-none rounded-xl border border-line bg-surface pr-10 pl-3.5 text-base font-semibold text-ink outline-none transition-colors focus:border-brand-2 focus:ring-2 focus:ring-brand-2/15"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-muted"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}

/* ───────────────────────────── Toggles ───────────────────────────── */

export interface Choice<T extends string> {
  value: T;
  label: ReactNode;
  sub?: ReactNode;
}

const GRID_COLS: Record<number, string> = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" };

/** Segmented control = role="radiogroup" of native radios (arrow keys work out of the box). */
export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onValueChange,
  hideLabel = false,
  size = "md",
  className = "",
}: {
  label: string;
  options: Array<Choice<T>>;
  value: T;
  onValueChange: (next: T) => void;
  hideLabel?: boolean;
  /** "lg" matches the 56px height of a large <AmountField> (for side-by-side unit toggles) */
  size?: "md" | "lg";
  className?: string;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  return (
    <div className={`min-w-0 ${className}`}>
      <p id={labelId} className={hideLabel ? "sr-only" : "text-xs font-semibold text-sub"}>
        {label}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className={`grid gap-1 rounded-xl bg-bg p-1 ${hideLabel ? "" : "mt-1.5"} ${size === "lg" ? "h-14" : ""} ${
          GRID_COLS[options.length] ?? "grid-cols-3"
        }`}
      >
        {options.map((o) => {
          const checked = o.value === value;
          return (
            <label
              key={o.value}
              className={`flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-lg px-1.5 py-1.5 text-center leading-tight font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-2/40 ${
                size === "lg" ? "text-base" : "text-sm"
              } ${checked ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-sub"}`}
            >
              <input
                type="radio"
                name={id}
                value={o.value}
                checked={checked}
                onChange={() => onValueChange(o.value)}
                className="sr-only"
              />
              <span>{o.label}</span>
              {o.sub && <span className="num mt-0.5 text-[11px] font-medium text-muted">{o.sub}</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}

const CHIP_COLS: Record<number, string> = {
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
  6: "grid-cols-6",
};

/**
 * Quick-pick buttons (aria-pressed shows which preset matches the current value).
 * `fill` lays them out as one row of equal columns (no orphan chip on 360px phones).
 */
export function PresetChips({
  label,
  items,
  fill = false,
  className = "",
}: {
  label: string;
  items: Array<{ key: string; label: ReactNode; pressed: boolean; onSelect: () => void }>;
  fill?: boolean;
  className?: string;
}) {
  const layout = fill ? `grid gap-1 ${CHIP_COLS[items.length] ?? "grid-cols-4"}` : "flex flex-wrap gap-1.5";
  return (
    <div role="group" aria-label={label} className={`${layout} ${className}`}>
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          aria-pressed={it.pressed}
          onClick={it.onSelect}
          className={`num min-h-10 rounded-full border text-xs font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-2/40 focus-visible:outline-none ${
            fill ? "px-1" : "px-3.5"
          } ${it.pressed ? "border-brand bg-brand text-white" : "border-line bg-surface text-sub hover:bg-bg"}`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/* ───────────────────────────── Results ───────────────────────────── */

/** Small amber "추정" marker; always pair it with a one-line explanation in <Notes>. */
export function EstimateTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] leading-none font-bold text-amber-700 ${className}`}
    >
      추정
    </span>
  );
}

/** Result area announced to screen readers when it changes. */
export function ResultPanel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div aria-live="polite" className={`mt-4 rounded-2xl bg-bg p-4 ${className}`}>
      {children}
    </div>
  );
}

/**
 * One "label … value" line; use inside <dl>. The optional `sub` line spans the full width under both,
 * so a long formula never squeezes the label on narrow phones.
 */
export function ResultRow({
  label,
  value,
  sub,
  tag,
  valueClassName = "text-ink",
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tag?: ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-2.5">
      <dt className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-sub">
        <span>{label}</span>
        {tag}
      </dt>
      <dd className={`num text-right text-[15px] font-bold ${valueClassName}`}>{value}</dd>
      {sub && <dd className="num col-span-2 mt-0.5 text-right text-xs text-muted">{sub}</dd>}
    </div>
  );
}

/** Footnotes under a calculator (estimates, formulas, cautions). */
export function Notes({ items, className = "" }: { items: ReactNode[]; className?: string }) {
  const list = items.filter(Boolean);
  if (!list.length) return null;
  return (
    <ul className={`mt-3 space-y-1 text-[11px] leading-5 text-muted ${className}`}>
      {list.map((it, i) => (
        <li key={i} className="flex gap-1.5">
          <span aria-hidden="true">·</span>
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}
