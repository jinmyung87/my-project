import Link from "next/link";
import { rangeText, won, type WeightRow } from "@/lib/analysis/content/metals";

/** 무게별 국제시세 환산가 + 살 때·팔 때 추정 범위 표. */
export function WeightTable({ rows, caption, highlight }: { rows: WeightRow[]; caption: string; highlight?: string }) {
  return (
    <div className="table-scroll">
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">무게</th>
            <th scope="col" className="text-right">
              국제시세 환산
            </th>
            <th scope="col" className="text-right">
              팔 때 (추정)
            </th>
            <th scope="col" className="text-right">
              살 때 (추정)
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={r.key === highlight ? "bg-accent-soft/40" : undefined}>
              <th scope="row" className="border-line/70! py-2.5! text-sm! text-ink!">
                {r.href ? (
                  <Link href={r.href} className="link">
                    {r.label}
                  </Link>
                ) : (
                  r.label
                )}
              </th>
              <td className="num text-right font-semibold text-ink">{won(r.intl)}</td>
              <td className="num text-right text-sub">{rangeText(r.retail.sellLow, r.retail.sellHigh)}</td>
              <td className="num text-right text-sub">{rangeText(r.retail.buyLow, r.retail.buyHigh)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
