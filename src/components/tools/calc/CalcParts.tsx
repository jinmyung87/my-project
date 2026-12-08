/**
 * Building blocks shared by the /calculators client components. No directive of its own: import only from
 * "use client" files in this folder (components take callback props).
 */
import { useId, type ChangeEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ShareButton } from "@/components/retention/ShareButton";
import { isNum } from "@/lib/format";
import { mapCaret, parseAmount } from "../calc";
import { formatNumField } from "./useUrlState";

/** "-1,234.5" → -1234.5; "" → NaN. */
export function num(v: string): number {
  const n = parseAmount(v);
  return v.trim().startsWith("-") ? -n : n;
}

/** Korean market colors for signed money: + red, − blue. */
export function signTone(n: number | null | undefined): string {
  if (!isNum(n) || Math.abs(n) < 0.005) return "text-ink";
  return n > 0 ? "text-up" : "text-down";
}

export function NumField({
  label,
  value,
  onValueChange,
  suffix,
  hint,
  dec = 0,
  neg = false,
  size = "md",
  className = "",
}: {
  label: ReactNode;
  value: string;
  onValueChange: (next: string) => void;
  suffix?: ReactNode;
  hint?: ReactNode;
  dec?: number;
  neg?: boolean;
  size?: "md" | "lg";
  className?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const raw = el.value;
    const caret = el.selectionStart ?? raw.length;
    const next = formatNumField(raw, dec, neg);
    if (next === raw) {
      onValueChange(next);
      return;
    }
    flushSync(() => onValueChange(next));
    if (document.activeElement === el) {
      const lead = next.startsWith("-") ? 1 : 0;
      const pos = Math.max(lead, mapCaret(raw, caret, next));
      el.setSelectionRange(pos, pos);
    }
  }

  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="block text-xs font-semibold text-sub">
        {label}
      </label>
      <div className="relative mt-1.5">
        <input
          id={id}
          type="text"
          inputMode={neg ? "text" : "decimal"}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          value={value}
          onChange={handleChange}
          placeholder="0"
          aria-describedby={hint ? hintId : undefined}
          className={`num block w-full rounded-xl border border-line bg-surface pl-3.5 font-bold text-ink outline-none transition-colors placeholder:font-semibold placeholder:text-muted/50 focus:border-brand-2 focus:ring-2 focus:ring-brand-2/15 ${
            suffix ? "pr-14" : "pr-3.5"
          } ${size === "lg" ? "h-14 text-xl" : "h-12 text-base"}`}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm font-semibold text-muted">{suffix}</span>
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

/** Big headline number inside a ResultPanel. */
export function Headline({ label, value, sub, valueClassName = "text-ink", tag }: { label: ReactNode; value: ReactNode; sub?: ReactNode; valueClassName?: string; tag?: ReactNode }) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-sub">
        <span>{label}</span>
        {tag}
      </p>
      <p className={`num mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl ${valueClassName}`}>{value}</p>
      {sub && <p className="num mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}

/** "초기화" + "계산 결과 공유" (copies the current URL with the inputs). */
export function CalcActions({ onReset, title }: { onReset: () => void; title: string }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
      <button type="button" onClick={onReset} className="btn-ghost px-3 py-1.5 text-xs">
        초기화
      </button>
      <ShareButton title={title} label="계산 결과 공유" />
    </div>
  );
}

/** Message shown when the inputs cannot produce a result. */
export function EmptyResult({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}
