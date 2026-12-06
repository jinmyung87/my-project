"use client";

import { Fragment, useEffect, useState } from "react";
import type { AnalogHorizon, AnalogResult } from "@/lib/analysis/contracts";
import type { DataStatus, LongHistoryKey, Tone } from "@/lib/types";
import { fmtKstDate, fmtNum, fmtPct, toneOf } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { PremiumTeaser } from "./PremiumTeaser";
import { usePremium } from "./PremiumProvider";

type AnalogPayload = AnalogResult & { status?: DataStatus };

type Loaded = { key: string; ok: true; data: AnalogPayload } | { key: string; ok: false; code: number };

const TONE_TEXT: Record<Tone, string> = { up: "text-up", down: "text-down", flat: "text-sub" };

function isAnalogPayload(x: unknown): x is AnalogPayload {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return Array.isArray(o.horizons) && Array.isArray(o.baseline) && Array.isArray(o.conditions) && Array.isArray(o.episodes) && typeof o.asOf === "number";
}

function Pct({ v, digits = 1, className = "" }: { v: number | undefined; digits?: number; className?: string }) {
  if (typeof v !== "number" || !Number.isFinite(v)) return <span className="text-muted">-</span>;
  return <span className={`num font-semibold ${TONE_TEXT[toneOf(v, 0.05)]} ${className}`}>{fmtPct(v, digits)}</span>;
}

function teaserBullets(assetName: string, dayWord: string): string[] {
  return [
    `${assetName}의 지금 지표 상태(이동평균 대비 위치·RSI·최근 수익률·변동성)와 가장 비슷했던 과거 시점을 최근 10년 데이터에서 찾습니다`,
    `그 뒤 5·20·60${dayWord} 동안의 수익률 분포 — 평균·중앙값·상승 비율·하위 10%~상위 10%`,
    "같은 기간 전체 평균과 나란히 비교해 지금 국면의 특징을 확인합니다",
    `최근 유사 사례의 날짜와 이후 20${dayWord} 결과`,
  ];
}

/** p10~p90 range bars (analog vs all days) on a shared scale with a 0 line. */
function RangeBars({ horizons, baseline, dayWord }: { horizons: AnalogHorizon[]; baseline: AnalogHorizon[]; dayWord: string }) {
  const vals = [0, ...horizons.flatMap((h) => [h.p10, h.p90]), ...baseline.flatMap((b) => [b.p10, b.p90])].filter((v) => Number.isFinite(v));
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const pos = (v: number) => `${(((v - lo) / span) * 100).toFixed(2)}%`;
  const width = (a: number, b: number) => `${Math.max(0.8, ((b - a) / span) * 100).toFixed(2)}%`;
  return (
    <div className="space-y-3" aria-hidden="true">
      {horizons.map((h) => {
        const b = baseline.find((x) => x.days === h.days);
        return (
          <div key={h.days} className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
            <span className="text-xs font-semibold text-sub">
              {h.days}
              {dayWord} 후
            </span>
            <div className="relative h-7">
              <span className="absolute top-0 bottom-0 w-px border-l border-dashed border-muted/60" style={{ left: pos(0) }} />
              <span className="absolute top-1 h-2.5 rounded-full bg-accent/70" style={{ left: pos(h.p10), width: width(h.p10, h.p90) }} />
              <span className="absolute top-0.5 h-3.5 w-1 -translate-x-1/2 rounded-full bg-ink" style={{ left: pos(h.median) }} />
              {b && (
                <>
                  <span className="absolute bottom-1 h-2 rounded-full bg-line" style={{ left: pos(b.p10), width: width(b.p10, b.p90) }} />
                  <span className="absolute bottom-0.5 h-3 w-1 -translate-x-1/2 rounded-full bg-muted" style={{ left: pos(b.median) }} />
                </>
              )}
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-[5rem] text-[11px] text-muted">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-4 rounded-full bg-accent/70" /> 유사 국면 (하위 10%~상위 10%)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-4 rounded-full bg-line" /> 전체 기간
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-1 rounded-full bg-ink" /> 중앙값
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-px border-l border-dashed border-muted" /> 0%
        </span>
      </div>
    </div>
  );
}

function ResultView({ data, title, dayWord, id, className }: { data: AnalogPayload; title: string; dayWord: string; id?: string; className: string }) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={`card scroll-mt-20 border-accent/40 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="premium">PREMIUM</Badge>
        <span className="text-xs font-semibold text-premium">과거 유사 국면 통계</span>
      </div>
      <h3 id={headingId} className="mt-2 text-lg leading-7 font-bold tracking-tight text-ink">
        {data.assetName} · {title}
      </h3>
      <p className="mt-0.5 text-xs text-muted">
        <span className="num">{fmtKstDate(data.asOf)}</span> 기준 · 최근 <span className="num">{fmtNum(data.years, Number.isInteger(Math.round(data.years * 10) / 10) ? 0 : 1)}</span>년 일별 데이터 · 비슷했던 시점{" "}
        <span className="num font-semibold text-sub">{data.matches}</span>회
      </p>

      {data.conditions.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-sub">지금의 지표 상태</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {data.conditions.map((c, i) => (
              <li key={i} className="chip num">
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5">
        <p className="mb-1.5 text-xs font-semibold text-sub">이후 수익률 분포 (유사 국면 vs 전체 기간)</p>
        <div className="table-scroll">
          <table className="data-table min-w-[540px]">
            <caption className="sr-only">유사 국면 이후 수익률 분포와 전체 기간 비교</caption>
            <thead>
              <tr>
                <th scope="col">기간</th>
                <th scope="col" className="text-right">
                  표본
                </th>
                <th scope="col" className="text-right">
                  평균
                </th>
                <th scope="col" className="text-right">
                  중앙값
                </th>
                <th scope="col" className="text-right">
                  상승 비율
                </th>
                <th scope="col" className="text-right">
                  하위 10% ~ 상위 10%
                </th>
              </tr>
            </thead>
            <tbody>
              {data.horizons.map((h) => {
                const b = data.baseline.find((x) => x.days === h.days);
                return (
                  <Fragment key={h.days}>
                    <tr>
                      <th scope="row" className="text-left font-semibold text-ink">
                        {h.days}
                        {dayWord} 후 <span className="ml-1 text-[11px] font-medium text-premium">유사 국면</span>
                      </th>
                      <td className="num text-right">{fmtNum(h.samples)}</td>
                      <td className="text-right">
                        <Pct v={h.mean} />
                      </td>
                      <td className="text-right">
                        <Pct v={h.median} />
                      </td>
                      <td className="num text-right font-semibold text-ink">{fmtNum(h.winRate, 0)}%</td>
                      <td className="text-right">
                        <Pct v={h.p10} /> <span className="text-muted">~</span> <Pct v={h.p90} />
                      </td>
                    </tr>
                    {b && (
                      <tr className="bg-bg/60 text-xs">
                        <th scope="row" className="pl-4 text-left font-normal text-muted">
                          └ 전체 기간
                        </th>
                        <td className="num text-right text-muted">{fmtNum(b.samples)}</td>
                        <td className="text-right">
                          <Pct v={b.mean} className="font-normal opacity-80" />
                        </td>
                        <td className="text-right">
                          <Pct v={b.median} className="font-normal opacity-80" />
                        </td>
                        <td className="num text-right text-muted">{fmtNum(b.winRate, 0)}%</td>
                        <td className="text-right">
                          <Pct v={b.p10} className="font-normal opacity-80" /> <span className="text-muted">~</span>{" "}
                          <Pct v={b.p90} className="font-normal opacity-80" />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-1.5 text-[11px] leading-5 text-muted">
          상승 비율 = 비슷했던 과거 시점 중 해당 기간 뒤 가격이 올라 있던 비율(과거 집계값이며 앞으로의 확률이 아닙니다).
        </p>
      </div>

      {data.horizons.length > 0 && (
        <div className="mt-5 rounded-xl bg-bg/60 p-3">
          <p className="mb-2 text-xs font-semibold text-sub">범위 한눈에 보기</p>
          <RangeBars horizons={data.horizons} baseline={data.baseline} dayWord={dayWord} />
        </div>
      )}

      {data.episodes.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-semibold text-sub">
            최근의 비슷했던 시점과 20{dayWord} 뒤 결과
          </p>
          <ul className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {data.episodes.map((e) => (
              <li key={e.date} className="flex items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs">
                <span className="num text-sub">{fmtKstDate(e.date)}</span>
                {typeof e.ret20 === "number" ? <Pct v={e.ret20} /> : <span className="text-muted">집계 전</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="group mt-5 text-xs text-sub">
        <summary className="cursor-pointer font-semibold text-sub hover:text-ink">어떻게 계산하나요?</summary>
        <p className="mt-1.5 leading-5">
          매일의 이동평균 대비 위치, RSI(14), 최근 20{dayWord} 수익률, 변동성 비율을 표준화해 오늘과의 거리를 잰 뒤, 가장 가까운 과거 시점들을
          고릅니다(서로 가까운 날짜는 하나로 묶고, 결과가 오늘과 겹치는 최근 구간은 제외). 그 시점들 이후의 실제 가격 변화를 단순 집계한 값입니다.
        </p>
      </details>

      <p className="mt-4 rounded-xl bg-accent-soft/60 p-3 text-[11px] leading-5 text-sub">{data.note}</p>
      <p className="mt-2 text-[11px] leading-5 text-muted">자동 계산된 통계로 데이터 지연·오류가 있을 수 있으며, 매수·매도 권유가 아닙니다.</p>
      {data.status && <DataStatusNote status={data.status} className="mt-2" />}
    </section>
  );
}

function LoadingView({ id, className }: { id?: string; className: string }) {
  return (
    <div id={id} className={`card scroll-mt-20 border-accent/40 ${className}`} role="status" aria-live="polite">
      <span className="sr-only">과거 유사 국면 통계를 계산하는 중입니다…</span>
      <div aria-hidden="true" className="animate-pulse">
        <div className="h-4 w-24 rounded bg-accent-soft" />
        <div className="mt-3 h-5 w-3/4 rounded bg-line" />
        <div className="mt-2 h-3 w-1/2 rounded bg-bg" />
        <div className="mt-4 flex flex-wrap gap-1.5">
          {[20, 28, 24, 18, 26].map((w, i) => (
            <div key={i} className="h-6 rounded-full bg-bg" style={{ width: `${w * 4}px` }} />
          ))}
        </div>
        <div className="mt-5 space-y-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-7 rounded bg-bg" />
          ))}
        </div>
        <div className="mt-5 h-24 rounded-xl bg-bg" />
      </div>
    </div>
  );
}

/**
 * Premium "과거 유사 국면" panel. Free users see a <PremiumTeaser>; premium users get the statistics from
 * GET /api/premium/analogs?asset=… (cookie-gated, 402 when not premium).
 */
export function AnalogsPanel({
  asset,
  assetName,
  title = "과거 10년, 지금과 비슷했던 순간들",
  id = "analogs",
  className = "",
}: {
  asset: LongHistoryKey;
  /** Korean name for headings, e.g. "비트코인" */
  assetName: string;
  title?: string;
  id?: string;
  className?: string;
}) {
  const { ready, isPremium, plan, startDemo } = usePremium();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const active = ready && isPremium;
  const reqKey = `${asset}#${attempt}`;
  const dayWord = asset === "btc" ? "일" : "거래일";

  useEffect(() => {
    if (!active) return;
    const ctrl = new AbortController();
    fetch(`/api/premium/analogs?asset=${encodeURIComponent(asset)}`, {
      credentials: "same-origin",
      headers: { accept: "application/json" },
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const body: unknown = await res.json().catch(() => null);
        if (ctrl.signal.aborted) return;
        if (!res.ok) setLoaded({ key: reqKey, ok: false, code: res.status });
        else if (!isAnalogPayload(body)) setLoaded({ key: reqKey, ok: false, code: 500 });
        else setLoaded({ key: reqKey, ok: true, data: body });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLoaded({ key: reqKey, ok: false, code: 0 });
      });
    return () => ctrl.abort();
  }, [active, asset, reqKey]);

  if (!active) {
    return <PremiumTeaser id={id} className={className} title={title} bullets={teaserBullets(assetName, dayWord)} />;
  }

  const current = loaded && loaded.key === reqKey ? loaded : null;
  if (!current) return <LoadingView id={id} className={className} />;
  if (current.ok) return <ResultView data={current.data} title={title} dayWord={dayWord} id={id} className={className} />;

  const retry = () => setAttempt((a) => a + 1);
  const message =
    current.code === 402
      ? "프리미엄 이용 정보가 확인되지 않았습니다. 데모를 다시 시작하면 바로 볼 수 있습니다."
      : current.code === 503
        ? "지금은 과거 데이터를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요."
        : current.code === 400
          ? "이 자산은 아직 유사 국면 통계를 지원하지 않습니다."
          : "통계를 불러오지 못했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.";
  return (
    <div id={id} role="alert" className={`card scroll-mt-20 border-accent/40 ${className}`}>
      <div className="flex items-center gap-2">
        <Badge variant="premium">PREMIUM</Badge>
        <span className="text-sm font-semibold text-ink">
          {assetName} · {title}
        </span>
      </div>
      <p className="mt-2 text-sm text-sub">{message}</p>
      {current.code !== 400 && (
        <button
          type="button"
          className="btn-ghost mt-3"
          onClick={() => {
            if (current.code === 402) startDemo(plan === "pro" ? "pro" : "premium");
            retry();
          }}
        >
          {current.code === 402 ? "데모 다시 시작" : "다시 시도"}
        </button>
      )}
    </div>
  );
}
