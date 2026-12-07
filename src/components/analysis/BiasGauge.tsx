import type { StructureBias } from "@/lib/analysis/chart/contracts";
import { clamp } from "./chartGeometry";

const CX = 100;
const CY = 96;
const R = 78;

/** Needle angle in degrees for a −100…100 score (−90 = far left / 하락, +90 = far right / 상승). */
export function gaugeAngle(score: number): number {
  return clamp(Number.isFinite(score) ? score : 0, -100, 100) * 0.9;
}

export function biasToneClass(side: StructureBias["side"]): string {
  return side === "up" ? "text-up" : side === "down" ? "text-down" : "text-muted";
}

export function fmtScore(score: number): string {
  const s = Math.round(score);
  return `${s > 0 ? "+" : ""}${s}`;
}

/**
 * Semicircle gauge −100 (하락 우위, blue) … +100 (상승 우위, red). Plain SVG, no hooks.
 * `settled=false` parks the needle at 0; flipping it to true swings the needle to the score (CSS transition).
 */
export function BiasGauge({
  bias,
  settled = true,
  size = 200,
  id,
}: {
  bias: StructureBias;
  settled?: boolean;
  size?: number;
  /** unique id prefix for the gradient */
  id: string;
}) {
  const angle = settled ? gaugeAngle(bias.score) : 0;
  const needleColor = bias.side === "up" ? "var(--color-up)" : bias.side === "down" ? "var(--color-down)" : "var(--color-flat)";
  const ticks = [-100, -50, 0, 50, 100];
  return (
    <svg viewBox="0 0 200 118" width={size} height={(size * 118) / 200} aria-hidden="true" className="block">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="var(--color-down)" />
          <stop offset="0.5" stopColor="#cbd5e1" />
          <stop offset="1" stopColor="var(--color-up)" />
        </linearGradient>
      </defs>
      <path
        d={`M${CX - R},${CY} A${R},${R} 0 0 1 ${CX + R},${CY}`}
        fill="none"
        stroke={`url(#${id}-g)`}
        strokeWidth="12"
        strokeLinecap="round"
      />
      {ticks.map((v) => {
        const a = ((gaugeAngle(v) - 90) * Math.PI) / 180;
        const x1 = CX + Math.cos(a) * (R - 12);
        const y1 = CY + Math.sin(a) * (R - 12);
        const x2 = CX + Math.cos(a) * (R - 18);
        const y2 = CY + Math.sin(a) * (R - 18);
        return <line key={v} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />;
      })}
      <text x={CX - R} y={CY + 18} textAnchor="middle" fontSize="11" fill="var(--color-down)" fontWeight="700">
        하락
      </text>
      <text x={CX + R} y={CY + 18} textAnchor="middle" fontSize="11" fill="var(--color-up)" fontWeight="700">
        상승
      </text>
      <text x={CX} y={CY + 18} textAnchor="middle" fontSize="10" fill="var(--color-muted)">
        중립
      </text>
      <g
        style={{
          transform: `rotate(${angle}deg)`,
          transformOrigin: `${CX}px ${CY}px`,
          transition: "transform 1100ms cubic-bezier(0.34, 1.56, 0.64, 1)",
        }}
      >
        <path d={`M${CX - 4},${CY} L${CX},${CY - R + 16} L${CX + 4},${CY} Z`} fill={needleColor} />
      </g>
      <circle cx={CX} cy={CY} r="7" fill={needleColor} />
      <circle cx={CX} cy={CY} r="3" fill="#fff" />
    </svg>
  );
}
