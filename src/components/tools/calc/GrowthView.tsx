/**
 * Yearly growth bar chart (SVG, stacked 납입 원금 + 수익) and table for 복리 / 적립식 calculators.
 * Plain presentational components (no hooks), safe in client trees.
 */
import { fmtKoUnit, fmtNum } from "@/lib/format";
import type { GrowthRow } from "@/lib/analysis/calculators/math";

function man(n: number): string {
  return `${fmtKoUnit(n, 1)}원`;
}

export function GrowthChart({ rows }: { rows: GrowthRow[] }) {
  if (!rows.length) return null;
  const W = 640;
  const H = 220;
  const padL = 8;
  const padB = 22;
  const padT = 10;
  const max = Math.max(...rows.map((r) => Math.max(r.value, r.contributed)), 1);
  const slot = (W - padL * 2) / rows.length;
  const bw = Math.max(2, Math.min(36, slot * 0.7));
  const y = (v: number) => padT + (H - padT - padB) * (1 - Math.max(0, v) / max);
  const labelEvery = rows.length <= 10 ? 1 : rows.length <= 20 ? 2 : 5;
  const last = rows[rows.length - 1];
  return (
    <figure className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`연도별 평가액 그래프: ${last.year}년 뒤 ${man(last.value)}`}>
        <line x1={padL} x2={W - padL} y1={H - padB} y2={H - padB} className="stroke-line" strokeWidth="1" />
        {rows.map((r, i) => {
          const cx = padL + slot * i + slot / 2;
          const base = Math.min(r.contributed, r.value);
          const yBase = y(base);
          const yTop = y(r.value);
          return (
            <g key={r.year}>
              <title>{`${r.year}년: 평가액 ${man(r.value)} · 납입 ${man(r.contributed)}`}</title>
              <rect x={cx - bw / 2} y={yBase} width={bw} height={Math.max(0, H - padB - yBase)} className="fill-brand-2/35" rx="1.5" />
              {r.value > r.contributed && <rect x={cx - bw / 2} y={yTop} width={bw} height={Math.max(0, yBase - yTop)} className="fill-accent" rx="1.5" />}
              {(r.year % labelEvery === 0 || i === 0) && (
                <text x={cx} y={H - 6} textAnchor="middle" className="fill-muted text-[11px]">
                  {r.year}년
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm bg-brand-2/35" />
          납입 원금
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm bg-accent" />
          수익(이자)
        </span>
      </figcaption>
    </figure>
  );
}

export function GrowthTable({ rows }: { rows: GrowthRow[] }) {
  if (!rows.length) return null;
  return (
    <details className="mt-4 rounded-xl border border-line bg-surface">
      <summary className="cursor-pointer px-3.5 py-2.5 text-sm font-semibold text-ink">연도별 금액표 보기 ({rows.length}년)</summary>
      <div className="table-scroll px-2 pb-2">
        <table className="data-table">
          <caption className="sr-only">연도별 납입 원금과 평가액</caption>
          <thead>
            <tr>
              <th scope="col">연차</th>
              <th scope="col" className="text-right">
                납입 원금
              </th>
              <th scope="col" className="text-right">
                수익
              </th>
              <th scope="col" className="text-right">
                평가액
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.year}>
                <td className="num">{r.year}년</td>
                <td className="num text-right text-sub">{fmtNum(Math.round(r.contributed))}</td>
                <td className={`num text-right ${r.gain < 0 ? "text-down" : "text-sub"}`}>{fmtNum(Math.round(r.gain))}</td>
                <td className="num text-right font-semibold text-ink">{fmtNum(Math.round(r.value))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
