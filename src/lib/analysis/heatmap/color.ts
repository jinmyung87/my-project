/**
 * Diverging color scale for heatmap tiles (Korean convention: 상승 = red, 하락 = blue, 보합 = neutral gray).
 * Intensity grows with |change| up to `maxAbs` (clamped). Text color is chosen for WCAG contrast ≥ 4.5:1.
 * Pure — safe in Server and Client Components.
 */

type RGB = [number, number, number];

/** 보합 (0%) */
export const HEAT_NEUTRAL: RGB = [229, 231, 235];
/** strongest 상승 */
export const HEAT_UP: RGB = [185, 28, 28];
/** strongest 하락 */
export const HEAT_DOWN: RGB = [29, 78, 216];
/** data missing */
export const HEAT_MISSING = "#d1d5db";

const TEXT_DARK = "#000000";
const TEXT_LIGHT = "#ffffff";

/** Default full-intensity change (%) per period — coin moves are much larger than stock moves. */
export const HEAT_SCALE: Record<string, number> = { "1d": 3, "24h": 8, "7d": 15, "30d": 30 };

function hex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function parseHex(h: string): RGB {
  const s = h.replace("#", "");
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

/** WCAG relative luminance of a #rrggbb color. */
export function luminance(color: string): number {
  const [r, g, b] = parseHex(color).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 0 … 1 intensity; sqrt curve so small moves are still visible. */
export function heatIntensity(pct: number, maxAbs: number): number {
  if (!Number.isFinite(pct) || !(maxAbs > 0)) return 0;
  const t = Math.min(1, Math.abs(pct) / maxAbs);
  return Math.sqrt(t);
}

export interface HeatColor {
  bg: string;
  fg: string;
  /** "up" | "down" | "flat" | "none" (no data) */
  tone: "up" | "down" | "flat" | "none";
}

/** Background + readable text color for a percent change. `flatEps` = band treated as 보합. */
export function heatColor(pct: number | null | undefined, maxAbs: number, flatEps = 0.005): HeatColor {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return { bg: HEAT_MISSING, fg: TEXT_DARK, tone: "none" };
  const tone = pct > flatEps ? "up" : pct < -flatEps ? "down" : "flat";
  const t = tone === "flat" ? 0 : heatIntensity(pct, maxAbs);
  const end = tone === "down" ? HEAT_DOWN : HEAT_UP;
  const rgb: RGB = [0, 1, 2].map((i) => HEAT_NEUTRAL[i] + (end[i] - HEAT_NEUTRAL[i]) * t) as RGB;
  const bg = hex(rgb);
  const fg = contrastRatio(bg, TEXT_LIGHT) >= contrastRatio(bg, TEXT_DARK) ? TEXT_LIGHT : TEXT_DARK;
  return { bg, fg, tone };
}
