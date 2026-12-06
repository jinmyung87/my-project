import type { TrendSignal } from "@/lib/analysis/signal";
import { toneClass } from "@/lib/format";

/**
 * "추세 진단" card: gauge from −100 (강한 하락) to +100 (강한 상승), summary sentence and factor list.
 * Descriptive only — always shows the not-advice note.
 */
export function SignalCard({ signal, title = "추세 진단", compact = false }: { signal: TrendSignal; title?: string; compact?: boolean }) {
  const pos = ((signal.score + 100) / 200) * 100;
  return (
    <div className="card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-muted">{title}</p>
          <p className={`mt-1 text-xl font-bold ${toneClass(signal.tone)}`}>
            {signal.label}
            {signal.enoughData && (
              <span className="num ml-2 text-base font-semibold">
                {signal.score > 0 ? "+" : ""}
                {signal.score}
              </span>
            )}
          </p>
        </div>
        <span className="chip shrink-0">추세 점수 −100 ~ +100</span>
      </div>

      {signal.enoughData && (
        <div className="mt-3" aria-hidden="true">
          <div className="relative h-2.5 rounded-full bg-gradient-to-r from-down via-line to-up">
            <span
              className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-ink shadow"
              style={{ left: `${pos}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted">
            <span>강한 하락</span>
            <span>중립</span>
            <span>강한 상승</span>
          </div>
        </div>
      )}

      <p className="mt-3 text-sm leading-6 text-sub">{signal.summary}</p>

      {!compact && signal.factors.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {signal.factors.map((f) => (
            <li key={f.key} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-ink">{f.label}</p>
                <p className="truncate text-xs text-muted">{f.note}</p>
              </div>
              <span className={`num shrink-0 font-semibold ${f.score > 0.15 ? "text-up" : f.score < -0.15 ? "text-down" : "text-sub"}`}>{f.value}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] text-muted">이동평균·모멘텀으로 계산한 현재 추세의 진단이며, 미래 가격 예측이나 투자 권유가 아닙니다.</p>
    </div>
  );
}
