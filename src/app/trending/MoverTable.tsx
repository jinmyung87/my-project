import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { PctText } from "@/components/market/ChangeText";

export interface MoverRow {
  key: string;
  name: string;
  /** symbol / code shown under the name */
  sub?: string;
  /** internal link (only when the detail page exists) */
  href?: string;
  /** pre-formatted price */
  price: string;
  /** % change shown with up = red / down = blue */
  pct?: number;
  /** pre-formatted 거래대금 or 거래량 */
  volume?: string;
  /** data-only "왜 핫한가" string from content/trending.ts */
  reason: string;
  /** e.g. "유의" */
  badge?: string;
}

/**
 * Ranked list with a numbers-only "왜 핫한가" column. Server Component; scrolls horizontally on phones.
 * The reason text is generated from data fields only (see src/lib/analysis/content/trending.ts).
 */
export function MoverTable({
  caption,
  rows,
  pctLabel = "등락률",
  volumeLabel,
  emptyText = "데이터를 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요.",
}: {
  caption: string;
  rows: MoverRow[];
  pctLabel?: string;
  /** omit to hide the volume column */
  volumeLabel?: string;
  emptyText?: string;
}) {
  if (!rows.length) return <p className="card text-sm text-muted">{emptyText}</p>;
  return (
    <div className="card p-0 sm:p-0">
      <div className="overflow-x-auto">
        <table className="data-table min-w-[640px]">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" className="w-10 pl-4 text-right">
                #
              </th>
              <th scope="col">종목</th>
              <th scope="col" className="text-right">
                현재가
              </th>
              <th scope="col" className="text-right">
                {pctLabel}
              </th>
              {volumeLabel && (
                <th scope="col" className="text-right">
                  {volumeLabel}
                </th>
              )}
              <th scope="col" className="pr-4">
                왜 핫한가 (데이터)
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key}>
                <td className="num pl-4 text-right text-muted">{i + 1}</td>
                <td>
                  <span className="flex items-center gap-1.5">
                    {r.href ? (
                      <Link href={r.href} className="font-semibold text-ink hover:text-brand-2 hover:underline">
                        {r.name}
                      </Link>
                    ) : (
                      <span className="font-semibold text-ink">{r.name}</span>
                    )}
                    {r.badge && <Badge variant="warn">{r.badge}</Badge>}
                  </span>
                  {r.sub && <span className="block text-[11px] text-muted">{r.sub}</span>}
                </td>
                <td className="num text-right text-ink">{r.price}</td>
                <td className="text-right">
                  <PctText pct={r.pct} />
                </td>
                {volumeLabel && <td className="num text-right text-sub">{r.volume ?? "-"}</td>}
                <td className="min-w-[15rem] pr-4 text-xs leading-5 whitespace-normal text-sub">{r.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
