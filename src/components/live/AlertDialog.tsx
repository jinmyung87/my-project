"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ChartAssetId } from "@/lib/analysis/chart/contracts";
import type { AlertKind } from "./alertEngine";
import { AlertForm } from "./AlertForm";
import { useWebPushOn } from "./push";
import { PUSH_NOTE, PushToggle } from "./PushToggle";
import { askPermission, useNotifyPermission } from "./usePermission";

export const HONEST_NOTE = "이 사이트 탭이 열려 있을 때 알려 드립니다 (브라우저를 닫으면 알림이 오지 않습니다).";

/** Native <dialog> (focus trap, Esc to close) opened while `open` is true. */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // backdrop click
      }}
      aria-label={title}
      className="m-auto w-[min(100%-1.5rem,28rem)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
    >
      <div className="max-h-[85vh] overflow-y-auto p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-bold tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="-m-2 flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-bg hover:text-ink"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {open && <div className="mt-3">{children}</div>}
      </div>
    </dialog>
  );
}

/**
 * Explains browser notifications BEFORE the browser's own prompt; the prompt is only triggered by the
 * "알림 허용하기" click. Shows what happens when permission is denied / unsupported.
 */
export function PermissionExplainer({ onDone }: { onDone?: () => void }) {
  const perm = useNotifyPermission();
  const pushOn = useWebPushOn();
  const note = pushOn ? PUSH_NOTE : HONEST_NOTE;
  const [asking, setAsking] = useState(false);
  if (perm === "granted") {
    return (
      <div className="rounded-xl bg-bg p-3 text-sm leading-6 text-sub">
        <p className="font-semibold text-ink">브라우저 알림이 켜져 있습니다.</p>
        <p>조건이 맞으면 화면 구석에 알림이 뜨고, 누르면 해당 페이지로 이동합니다. {note}</p>
        {onDone && (
          <button type="button" className="btn-ghost mt-2 w-full" onClick={onDone}>
            확인
          </button>
        )}
      </div>
    );
  }
  if (perm === "denied" || perm === "unsupported") {
    return (
      <div className="rounded-xl bg-accent-soft p-3 text-sm leading-6 text-ink">
        <p className="font-semibold">{perm === "denied" ? "이 브라우저에서 알림이 차단되어 있어요." : "이 브라우저는 알림을 지원하지 않아요."}</p>
        <p className="text-sub">
          대신 이 탭을 보고 있을 때 화면 아래에 메시지로 알려 드립니다.
          {perm === "denied" && " 주소창 왼쪽 자물쇠(사이트 설정)에서 알림을 '허용'으로 바꾸면 OS 알림도 받을 수 있어요."}
        </p>
        {onDone && (
          <button type="button" className="btn-ghost mt-2 w-full" onClick={onDone}>
            확인
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="rounded-xl bg-bg p-3 text-sm leading-6 text-sub">
      <p className="font-semibold text-ink">브라우저 알림을 허용할까요?</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        <li>조건이 맞으면 OS 알림으로 알려 드리고, 누르면 해당 시세·분석 페이지가 열립니다.</li>
        <li>{note}</li>
        <li>
          {pushOn
            ? "웹 푸시를 켜 두어 알림 조건이 서버에도 저장되어 있습니다(끄면 삭제)."
            : "알림 조건은 이 기기 브라우저에만 저장되며 서버로 보내지 않습니다."}
        </li>
      </ul>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="btn-primary flex-1"
          disabled={asking}
          onClick={async () => {
            setAsking(true);
            await askPermission();
            setAsking(false);
          }}
        >
          알림 허용하기
        </button>
        {onDone && (
          <button type="button" className="btn-ghost" onClick={onDone}>
            나중에
          </button>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">허용하지 않아도 이 탭을 보고 있을 때는 화면 안 메시지로 알려 드립니다.</p>
    </div>
  );
}

/** Dialog: create an alert, then (if needed) explain & request notification permission. */
export function AlertDialog({
  open,
  onClose,
  title = "알림 받기",
  initialKey,
  initialTa,
  initialKind,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  initialKey?: string;
  initialTa?: ChartAssetId;
  initialKind?: AlertKind;
}) {
  const [step, setStep] = useState<"form" | "perm">("form");
  const pushOn = useWebPushOn();
  const close = () => {
    setStep("form");
    onClose();
  };
  return (
    <Modal open={open} onClose={close} title={title}>
      {step === "form" ? (
        <>
          <AlertForm initialKey={initialKey} initialTa={initialTa} initialKind={initialKind} onSaved={() => setStep("perm")} />
          <PushToggle className="mt-3" />
          {!pushOn && <p className="mt-3 text-xs leading-5 text-muted">{HONEST_NOTE}</p>}
        </>
      ) : (
        <PermissionExplainer onDone={close} />
      )}
      <p className="mt-3 text-xs">
        <Link href="/alerts" className="link font-semibold" onClick={close}>
          내 알림 전체 보기·관리 →
        </Link>
      </p>
    </Modal>
  );
}
