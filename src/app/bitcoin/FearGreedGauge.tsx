import type { FearGreed } from "@/lib/types";
import { fmtKstDay, fmtNum } from "@/lib/format";
import { Sparkline } from "@/components/market/Sparkline";

const ZONES = [
  { to: 25, label: "극단적 공포", bar: "bg-slate-600" },
  { to: 45, label: "공포", bar: "bg-slate-400" },
  { to: 55, label: "중립", bar: "bg-slate-300" },
  { to: 75, label: "탐욕", bar: "bg-amber-300" },
  { to: 100, label: "극단적 탐욕", bar: "bg-amber-500" },
] as const;

const DAY = 86400;

/** As-of value `days` before the last history point. */
function valueDaysAgo(history: FearGreed["history"], days: number): number | undefined {
  const end = history.at(-1);
  if (!end) return undefined;
  const target = end[0] - days * DAY;
  let v: number | undefined;
  for (const p of history) {
    if (p[0] <= target) v = p[1];
    else break;
  }
  return v;
}

/**
 * Crypto Fear & Greed gauge: value 0–100 with its Korean label, a zone bar with a marker,
 * and a 30-day mini sparkline. Sentiment is not price direction, so it uses slate/amber instead of red/blue.
 * Server Component — everything comes from `fearGreed` (no clock).
 */
export function FearGreedGauge({ fearGreed, className = "" }: { fearGreed: FearGreed | null | undefined; className?: string }) {
  if (!fearGreed || !Number.isFinite(fearGreed.value)) {
    return (
      <div className={`card text-sm text-muted ${className}`}>공포탐욕지수 데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</div>
    );
  }
  const value = Math.min(100, Math.max(0, fearGreed.value));
  const last = fearGreed.history.at(-1);
  const month = last ? fearGreed.history.filter((p) => p[0] >= last[0] - 30 * DAY) : [];
  const monthValues = month.map((p) => p[1]);
  const hi = monthValues.length ? Math.max(...monthValues) : undefined;
  const lo = monthValues.length ? Math.min(...monthValues) : undefined;
  const avg = monthValues.length ? monthValues.reduce((s, x) => s + x, 0) / monthValues.length : undefined;
  const ago = [
    { label: "어제", v: valueDaysAgo(fearGreed.history, 1) },
    { label: "7일 전", v: valueDaysAgo(fearGreed.history, 7) },
    { label: "30일 전", v: valueDaysAgo(fearGreed.history, 30) },
  ].filter((x): x is { label: string; v: number } => x.v !== undefined);

  return (
    <div className={`card ${className}`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs text-muted">암호화폐 공포탐욕지수</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="num text-4xl font-extrabold tracking-tight text-ink">{fmtNum(value)}</span>
            <span className="text-base font-bold text-ink">{fearGreed.labelKo}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted">0 = 극단적 공포 · 100 = 극단적 탐욕</p>
        </div>
        {monthValues.length > 1 && (
          <div className="shrink-0 text-right">
            <Sparkline values={monthValues} width={120} height={40} tone="flat" label="최근 30일 공포탐욕지수 추이" />
            <p className="mt-0.5 text-[11px] text-muted">최근 30일</p>
          </div>
        )}
      </div>

      <div className="mt-4" role="img" aria-label={`공포탐욕지수 ${fmtNum(value)}, ${fearGreed.labelKo}`}>
        <div className="relative pt-3">
          <span
            aria-hidden="true"
            className="absolute top-0 h-0 w-0 -translate-x-1/2 border-x-[6px] border-t-[8px] border-x-transparent border-t-ink"
            style={{ left: `${value}%` }}
          />
          <div className="flex h-2.5 overflow-hidden rounded-full">
            {ZONES.map((z, i) => (
              <span key={z.label} className={z.bar} style={{ width: `${z.to - (i ? ZONES[i - 1].to : 0)}%` }} />
            ))}
          </div>
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-muted">
          <span>공포</span>
          <span>중립</span>
          <span>탐욕</span>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
        {ago.map((a) => (
          <div key={a.label} className="rounded-xl bg-bg px-2 py-2">
            <dt className="text-[11px] text-muted">{a.label}</dt>
            <dd className="num text-sm font-semibold text-ink">{fmtNum(a.v)}</dd>
          </div>
        ))}
        {hi !== undefined && lo !== undefined && avg !== undefined && (
          <>
            <div className="rounded-xl bg-bg px-2 py-2">
              <dt className="text-[11px] text-muted">30일 최고</dt>
              <dd className="num text-sm font-semibold text-ink">{fmtNum(hi)}</dd>
            </div>
            <div className="rounded-xl bg-bg px-2 py-2">
              <dt className="text-[11px] text-muted">30일 최저</dt>
              <dd className="num text-sm font-semibold text-ink">{fmtNum(lo)}</dd>
            </div>
            <div className="rounded-xl bg-bg px-2 py-2">
              <dt className="text-[11px] text-muted">30일 평균</dt>
              <dd className="num text-sm font-semibold text-ink">{fmtNum(avg)}</dd>
            </div>
          </>
        )}
      </dl>

      <p className="mt-3 text-xs leading-5 text-muted">
        출처: alternative.me Crypto Fear &amp; Greed Index{last ? ` · ${fmtKstDay(last[0])} 값` : ""} · 하루 한 번 갱신. 시장 심리를 요약한 참고 지표이며 가격 방향을
        알려 주지 않습니다.
      </p>
    </div>
  );
}
