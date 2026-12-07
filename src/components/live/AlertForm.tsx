"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import type { ChartAssetId } from "@/lib/analysis/chart/contracts";
import { isNum } from "@/lib/format";
import { trackEvent } from "@/components/layout/Analytics";
import { MAX_ALERTS, describeAlert, type AlertDraft, type AlertKind } from "./alertEngine";
import { useLive } from "./LiveProvider";
import { fmtBandTa, fmtLive } from "./format";
import { addAlert, useAlerts } from "./stores";
import { taHref, type QuotesPayload } from "./types";

const KIND_LABEL: Record<AlertKind, string> = {
  above: "가격이 이 값 이상이 되면",
  below: "가격이 이 값 이하가 되면",
  move: "오늘 등락폭이 ±이 % 이상이면",
  kimchi: "비트코인 김프가 이 % 이상이면",
  zone: "가까운 지지·저항 구간에 들어오면",
  bias: "차트 구조 진단(상승·하락 우위)이 바뀌면",
};
const KINDS: AlertKind[] = ["above", "below", "move", "kimchi", "zone", "bias"];

function quoteOptions(data: QuotesPayload | null): Array<{ key: string; label: string }> {
  if (!data) return [];
  return Object.entries(data.q)
    .filter(([k]) => k !== "kimchi:btc")
    .map(([k, q]) => ({
      key: k,
      label: `${q.n}${k.startsWith("coin:") ? " (업비트 원화)" : ""}${q.sfx && k.startsWith("fx:") ? ` ${q.sfx}` : ""}${k === "gold:intl" ? " (달러/온스)" : ""}`,
    }));
}

function defaultValue(kind: AlertKind, data: QuotesPayload | null, key: string): string {
  if (kind === "move") return "3";
  if (kind === "kimchi") {
    const k = data?.q["kimchi:btc"]?.p;
    return isNum(k) ? String(Math.ceil(k + 1)) : "5";
  }
  const p = data?.q[key]?.p;
  if ((kind === "above" || kind === "below") && isNum(p)) {
    const step = p >= 1e6 ? 1e5 : p >= 1e4 ? 100 : p >= 100 ? 1 : 0.01;
    const target = kind === "above" ? Math.ceil((p * 1.02) / step) * step : Math.floor((p * 0.98) / step) * step;
    return String(Math.round(target * 100) / 100);
  }
  return "";
}

/**
 * Create one browser alert. `initialKey` / `initialTa` pre-select an asset (from a market or analysis page).
 * Calls `onSaved` after saving (the caller then explains / asks for notification permission).
 */
export function AlertForm({
  initialKey = "coin:bitcoin",
  initialTa,
  initialKind,
  onSaved,
  className = "",
}: {
  initialKey?: string;
  initialTa?: ChartAssetId;
  initialKind?: AlertKind;
  onSaved?: (draft: AlertDraft) => void;
  className?: string;
}) {
  const uid = useId();
  const { data } = useLive();
  const { alerts } = useAlerts();
  const [kind, setKind] = useState<AlertKind>(initialKind ?? (initialTa && !initialKey ? "zone" : "above"));
  const [key, setKey] = useState(initialKey);
  const [ta, setTa] = useState<ChartAssetId>(initialTa ?? "bitcoin");
  const [value, setValue] = useState<string | null>(null); // null = use the suggested default
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const options = quoteOptions(data);
  const taOptions = data ? (Object.entries(data.ta) as Array<[ChartAssetId, NonNullable<QuotesPayload["ta"][ChartAssetId]>]>) : [];
  const needsKey = kind === "above" || kind === "below" || kind === "move";
  const needsTa = kind === "zone" || kind === "bias";
  const needsValue = kind === "above" || kind === "below" || kind === "move" || kind === "kimchi";
  const shownValue = value ?? defaultValue(kind, data, key);
  const full = alerts.length >= MAX_ALERTS;
  const q = data?.q[key];
  const taEntry = data?.ta[ta];

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const n = Number(String(shownValue).replace(/,/g, ""));
    if (!data) return setMsg({ ok: false, text: "시세를 불러온 뒤 다시 시도해 주세요." });
    if (needsKey && !data.q[key]) return setMsg({ ok: false, text: "이 자산은 아직 실시간 알림을 지원하지 않습니다. 목록에서 골라 주세요." });
    if (needsTa && !data.ta[ta]) return setMsg({ ok: false, text: "이 자산의 차트 분석 데이터가 없습니다." });
    let draft: AlertDraft;
    if (kind === "above" || kind === "below") {
      if (!isNum(n) || n <= 0) return setMsg({ ok: false, text: "0보다 큰 값을 입력해 주세요." });
      draft = { kind, key, value: n };
    } else if (kind === "move") {
      if (!isNum(n) || n <= 0 || n > 100) return setMsg({ ok: false, text: "0~100 사이의 %를 입력해 주세요." });
      draft = { kind, key, pct: n };
    } else if (kind === "kimchi") {
      if (!isNum(n) || Math.abs(n) > 100) return setMsg({ ok: false, text: "-100~100 사이의 %를 입력해 주세요." });
      draft = { kind, pct: n };
    } else {
      draft = { kind, asset: ta };
    }
    if (!addAlert(draft, data)) return setMsg({ ok: false, text: `알림은 최대 ${MAX_ALERTS}개까지 저장할 수 있어요. 안 쓰는 알림을 지워 주세요.` });
    trackEvent("alert_create", { kind });
    setMsg({ ok: true, text: `저장했습니다: ${describeAlert(draft, data)}` });
    setValue(null);
    onSaved?.(draft);
  }

  const selectCls = "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink";
  return (
    <form onSubmit={onSubmit} className={`space-y-3 ${className}`} noValidate>
      <div>
        <label htmlFor={`${uid}-kind`} className="mb-1 block text-xs font-semibold text-sub">
          알림 조건
        </label>
        <select
          id={`${uid}-kind`}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as AlertKind);
            setValue(null);
            setMsg(null);
          }}
          className={selectCls}
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </div>

      {needsKey && (
        <div>
          <label htmlFor={`${uid}-key`} className="mb-1 block text-xs font-semibold text-sub">
            자산
          </label>
          <select
            id={`${uid}-key`}
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setValue(null);
            }}
            className={selectCls}
            disabled={!options.length}
          >
            {!options.length && <option value={key}>시세 불러오는 중…</option>}
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          {q && (
            <p className="mt-1 text-xs text-muted">
              현재 <span className="num font-semibold text-ink">{fmtLive(q)}</span>
              {isNum(q.c) && (
                <span className="num">
                  {" "}
                  · 오늘 {q.c > 0 ? "+" : ""}
                  {q.c.toFixed(2)}%
                </span>
              )}
            </p>
          )}
        </div>
      )}

      {needsTa && (
        <div>
          <label htmlFor={`${uid}-ta`} className="mb-1 block text-xs font-semibold text-sub">
            차트 분석 자산
          </label>
          <select
            id={`${uid}-ta`}
            value={ta}
            onChange={(e) => setTa(e.target.value as ChartAssetId)}
            className={selectCls}
            disabled={!taOptions.length}
          >
            {!taOptions.length && <option value={ta}>분석 불러오는 중…</option>}
            {taOptions.map(([id, t]) => (
              <option key={id} value={id}>
                {t.n}
              </option>
            ))}
          </select>
          {taEntry && (
            <p className="mt-1 text-xs leading-5 text-muted">
              지금 <span className="font-semibold text-ink">{taEntry.b}</span>
              {kind === "zone" && (
                <>
                  {" "}
                  · 가까운 지지 <span className="num">{taEntry.sup ? fmtBandTa(taEntry.sup, taEntry) : "없음"}</span> · 가까운 저항{" "}
                  <span className="num">{taEntry.res ? fmtBandTa(taEntry.res, taEntry) : "없음"}</span>
                </>
              )}
              {" · "}
              <Link href={taHref(ta)} className="link">
                분석 보기
              </Link>
            </p>
          )}
        </div>
      )}

      {needsValue && (
        <div>
          <label htmlFor={`${uid}-value`} className="mb-1 block text-xs font-semibold text-sub">
            {kind === "move" || kind === "kimchi"
              ? "기준 (%)"
              : `기준 가격${q ? ` (${q.cur === "KRW" ? "원" : q.cur === "USD" ? "달러" : q.cur === "pt" ? "포인트" : "값"})` : ""}`}
          </label>
          <input
            id={`${uid}-value`}
            inputMode="decimal"
            value={shownValue}
            onChange={(e) => setValue(e.target.value)}
            className="num min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
            autoComplete="off"
          />
        </div>
      )}

      <button type="submit" className="btn-primary w-full" disabled={full}>
        {full ? `알림 ${MAX_ALERTS}개 가득 참` : "알림 저장"}
      </button>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-ink" : "text-up"}`}>
          {msg.text}
        </p>
      )}
    </form>
  );
}
