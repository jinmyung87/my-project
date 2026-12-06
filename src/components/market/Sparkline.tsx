import type { Tone } from "@/lib/types";

const STROKE: Record<Tone, string> = { up: "var(--color-up)", down: "var(--color-down)", flat: "var(--color-flat)" };

/**
 * Tiny SVG trend line (server-renderable). Color follows first→last change unless `tone` is given.
 */
export function Sparkline({
  values,
  width = 96,
  height = 32,
  tone,
  fill = true,
  className = "",
  label,
}: {
  values: number[] | undefined;
  width?: number;
  height?: number;
  tone?: Tone;
  fill?: boolean;
  className?: string;
  /** accessible description, e.g. "최근 7일 가격 추이" */
  label?: string;
}) {
  const v = (values ?? []).filter((x) => Number.isFinite(x));
  if (v.length < 2) return <svg width={width} height={height} className={className} aria-hidden="true" />;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const span = max - min || 1;
  const pad = 2;
  const x = (i: number) => (i / (v.length - 1)) * width;
  const y = (val: number) => pad + (1 - (val - min) / span) * (height - pad * 2);
  const d = v.map((val, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(val).toFixed(1)}`).join("");
  const t: Tone = tone ?? (v[v.length - 1] > v[0] ? "up" : v[v.length - 1] < v[0] ? "down" : "flat");
  const color = STROKE[t];
  const area = `${d}L${width},${height}L0,${height}Z`;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {fill && <path d={area} fill={color} opacity={0.08} />}
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
