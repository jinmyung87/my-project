"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fmtKstDateTime } from "@/lib/format";
import { MAX_ALERTS, describeAlert, type AlertCondition } from "./alertEngine";
import { AlertForm } from "./AlertForm";
import { HONEST_NOTE, Modal, PermissionExplainer } from "./AlertDialog";
import { useLive } from "./LiveProvider";
import { showNotification } from "./notify";
import { useWebPushOn } from "./push";
import { PushToggle } from "./PushToggle";
import { removeAlert, setLivePref, toggleAlert, useAlerts, useLivePrefs, useMounted } from "./stores";
import { useNotifyPermission } from "./usePermission";

function statusOf(a: AlertCondition): string {
  if (!a.enabled) return "꺼짐";
  if (a.kind === "bias") return a.label ? `감시 중 · 지금 '${a.label}'` : "감시 시작 대기";
  if (a.armed === undefined) return "감시 시작 대기";
  return a.armed ? "감시 중" : "조건 충족 중 · 벗어났다가 다시 오면 알림";
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

/** "탭 고정 / 앱으로 설치" tip (dismissible). Uses the browser's install prompt when it is offered. */
export function InstallTip() {
  const { tipDismissed } = useLivePrefs();
  const mounted = useMounted();
  const [installEvt, setInstallEvt] = useState<InstallPromptEvent | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  if (!mounted || tipDismissed) return null;
  return (
    <aside aria-label="알림을 놓치지 않는 팁" className="flex items-start gap-3 rounded-2xl border border-line bg-accent-soft p-3 sm:p-4">
      <div className="min-w-0 flex-1 text-sm leading-6 text-ink">
        <p className="font-semibold">알림을 놓치지 않으려면</p>
        <p className="text-sub">
          이 탭을 <b className="text-ink">고정</b>해 두세요 (PC: 탭을 오른쪽 클릭 → &lsquo;고정&rsquo;). 홈 화면에 <b className="text-ink">앱으로 설치</b>하면 창을 따로
          띄워 둘 수 있어요 (모바일: 공유·메뉴 → &lsquo;홈 화면에 추가&rsquo;).
        </p>
        {installEvt && (
          <button
            type="button"
            className="btn-primary mt-2"
            onClick={async () => {
              await installEvt.prompt().catch(() => {});
              setInstallEvt(null);
            }}
          >
            앱으로 설치하기
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => setLivePref("tipDismissed", true)}
        aria-label="팁 닫기"
        className="-m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" strokeLinecap="round" />
        </svg>
      </button>
    </aside>
  );
}

/** /alerts — "내 알림": list, create, permission, tab-title toggle, test notification. */
export function AlertsManager() {
  const { alerts, ready } = useAlerts();
  const { data, toast } = useLive();
  const prefs = useLivePrefs();
  const perm = useNotifyPermission();
  const mounted = useMounted();
  const [permOpen, setPermOpen] = useState(false);
  const pushOn = useWebPushOn();

  async function testNotify() {
    const fire = {
      id: "test",
      tag: "st-alert-test",
      title: "시세나침반 알림 테스트",
      body: "알림이 이렇게 표시됩니다. 누르면 내 알림 페이지로 이동합니다.",
      href: "/alerts",
    };
    const shown = await showNotification(fire, (href) => window.location.assign(href));
    if (!shown) toast({ title: fire.title, body: "OS 알림을 보낼 수 없어 화면 안 메시지로 대신 알려 드립니다." });
  }

  return (
    <div className="space-y-5">
      <section className="card" aria-labelledby="alert-perm-title">
        <h2 id="alert-perm-title" className="text-base font-bold tracking-tight text-ink">
          알림 상태
        </h2>
        {!pushOn && <p className="mt-1 text-sm leading-6 text-sub">{HONEST_NOTE}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="chip min-h-9">
            브라우저 알림:{" "}
            <b className="text-ink">
              {!mounted ? "확인 중" : perm === "granted" ? "허용됨" : perm === "denied" ? "차단됨" : perm === "unsupported" ? "지원 안 함" : "아직 묻지 않음"}
            </b>
          </span>
          {mounted && perm !== "granted" && perm !== "unsupported" && (
            <button type="button" className="btn-primary" onClick={() => setPermOpen(true)}>
              브라우저 알림 켜기
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={testNotify}>
            테스트 알림 보내기
          </button>
        </div>
        <PushToggle className="mt-3" />
        <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            className="h-5 w-5 accent-brand"
            checked={prefs.tabTitle}
            onChange={(e) => setLivePref("tabTitle", e.target.checked)}
          />
          시세 페이지에서 브라우저 탭 제목에 실시간 가격 표시 (예: &lsquo;₩64,500,000 ▲1.2% · 비트코인 시세&rsquo;)
        </label>
      </section>

      <InstallTip />

      <section className="card" aria-labelledby="alert-list-title">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="alert-list-title" className="text-base font-bold tracking-tight text-ink">
            저장된 알림 {ready && <span className="num text-sm font-medium text-muted">{alerts.length}/{MAX_ALERTS}</span>}
          </h2>
          <p className="text-[11px] text-muted">{pushOn ? "이 브라우저와 서버(웹 푸시용)에 저장됩니다" : "이 기기 브라우저에만 저장됩니다"}</p>
        </div>
        {!ready ? (
          <div aria-hidden="true" className="mt-3 h-16 animate-pulse rounded-xl bg-bg" />
        ) : alerts.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-3 text-sm leading-6 text-sub">
            아직 알림이 없어요. 아래에서 조건을 만들거나, 시세·차트 분석 페이지의 <b className="text-ink">알림 받기</b> 버튼을 눌러 보세요.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {alerts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-semibold ${a.enabled ? "text-ink" : "text-muted line-through"}`}>{describeAlert(a, data)}</p>
                  <p className="text-xs text-muted">
                    {statusOf(a)}
                    {a.fireCount ? ` · ${a.fireCount}회 알림` : ""}
                    {a.lastFiredAt ? ` · 마지막 ${fmtKstDateTime(Math.floor(a.lastFiredAt / 1000))}` : ""}
                  </p>
                </div>
                <button type="button" className="btn-ghost px-3" onClick={() => toggleAlert(a.id)} aria-pressed={a.enabled}>
                  {a.enabled ? "끄기" : "켜기"}
                </button>
                <button type="button" className="btn-ghost px-3 text-up" onClick={() => removeAlert(a.id)} aria-label={`${describeAlert(a, data)} 알림 삭제`}>
                  삭제
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="alert-new-title">
        <h2 id="alert-new-title" className="text-base font-bold tracking-tight text-ink">
          새 알림 만들기
        </h2>
        <p className="mt-1 text-xs leading-5 text-muted">
          조건이 처음 맞을 때 한 번 알리고, 값이 다시 조건 밖으로 벗어났다가 돌아오면 다시 알립니다. 이미 조건이 맞는 상태에서 저장하면 한 번 벗어난 뒤부터
          알립니다.
        </p>
        <AlertForm
          className="mt-3"
          onSaved={() => {
            if (perm === "default") setPermOpen(true);
          }}
        />
      </section>

      <Modal open={permOpen} onClose={() => setPermOpen(false)} title="브라우저 알림 켜기">
        <PermissionExplainer onDone={() => setPermOpen(false)} />
      </Modal>

      <p className="text-xs leading-5 text-muted">
        알림은 시세 데이터(약 1분 주기, 원천에 따라 지연 가능)를 기준으로 하며, 시세 변화를 알려 드리는 기능이며 투자 권유가 아닙니다. 지지·저항 구간과 구조 진단은{" "}
        <Link href="/analysis" className="link">
          차트 분석
        </Link>
        의 일봉 종가 기반 자동 분석입니다.
      </p>
    </div>
  );
}
