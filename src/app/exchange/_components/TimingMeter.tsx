import type { RangeMeter } from "@/lib/analysis/content/fx";
import { fmtKstDate } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";

/**
 * "환전 타이밍 미터": where today's value sits inside its last-1-year low–high range, plus the trend label.
 * Descriptive only — the footnote says it is not advice to exchange now or wait.
 * Pass pre-formatted low / high / current strings (Server Component, plain data).
 */
export function TimingMeter({
  meter,
  title = "환전 타이밍 미터",
  subject,
  current,
  low,
  high,
  trendLabel,
  note = "최근 1년 범위 안에서의 위치와 현재 추세를 설명한 것으로, 지금 환전하라거나 기다리라는 권유가 아닙니다. 과거 범위가 앞으로도 유지된다는 보장은 없습니다.",
}: {
  meter: RangeMeter | null;
  title?: string;
  /** e.g. "원/달러 환율", "엔화 환율(100엔)" */
  subject: string;
  current: string;
  low?: string;
  high?: string;
  /** TrendSignal.label when there is enough data */
  trendLabel?: string;
  note?: string;
}) {
  if (!meter) {
    return (
      <div className="card">
        <p className="text-xs font-semibold text-muted">{title}</p>
        <p className="mt-2 text-sm leading-6 text-sub">
          {subject}의 1년치 일별 가격 이력을 불러오지 못해 1년 범위 내 위치를 계산할 수 없습니다. 현재 값은 <span className="num font-semibold text-ink">{current}</span>입니다.
        </p>
      </div>
    );
  }
  const pos = Math.min(100, Math.max(0, meter.position));
  return (
    <div className="card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted">{title}</p>
          <p className="mt-1 text-lg font-bold leading-snug text-ink">{meter.headline}</p>
        </div>
        {trendLabel && <Badge variant="neutral">추세 진단: {trendLabel}</Badge>}
      </div>

      <div className="mt-5" role="img" aria-label={`${subject} ${meter.where}. 1년 최저 ${low ?? ""}, 최고 ${high ?? ""}, 현재 ${current}`}>
        <div className="relative h-2.5 rounded-full bg-gradient-to-r from-line via-brand-2/30 to-brand-2/70">
          <span
            className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-ink shadow"
            style={{ left: `${pos}%` }}
          />
        </div>
        <div className="mt-2 flex justify-between gap-3 text-[11px] leading-4 text-muted">
          <span>
            1년 최저
            <br />
            <span className="num text-xs font-semibold text-sub">{low}</span>
            <br />
            {fmtKstDate(meter.lowAt)}
          </span>
          <span className="text-center">
            현재
            <br />
            <span className="num text-xs font-semibold text-ink">{current}</span>
          </span>
          <span className="text-right">
            1년 최고
            <br />
            <span className="num text-xs font-semibold text-sub">{high}</span>
            <br />
            {fmtKstDate(meter.highAt)}
          </span>
        </div>
      </div>

      <p className="mt-3 text-sm leading-6 text-sub">{meter.detail}</p>
      <p className="mt-2 text-xs leading-5 text-muted">{note}</p>
    </div>
  );
}
