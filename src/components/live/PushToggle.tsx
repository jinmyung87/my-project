"use client";

import { useState } from "react";
import { disablePush, enablePush, isIosBrowserTab, pushSupported, usePushConfig } from "./push";
import { useMounted, usePushPrefs } from "./stores";
import { useNotifyPermission } from "./usePermission";

export const PUSH_NOTE =
  "브라우저를 완전히 닫아도 알림이 옵니다. 휴대폰은 크롬(안드로이드) 또는 홈 화면에 추가한 사파리(iOS 16.4+)에서 됩니다. 확인 주기 약 10분.";

const ERRORS = {
  unsupported: "이 브라우저에서는 웹 푸시를 켤 수 없어요.",
  denied: "알림 권한이 없어 켤 수 없어요. 주소창 왼쪽 자물쇠(사이트 설정)에서 알림을 '허용'으로 바꿔 주세요.",
  disabled: "지금은 웹 푸시를 쓸 수 없어요. 잠시 후 다시 시도해 주세요.",
  failed: "등록하지 못했어요. 잠시 후 다시 시도해 주세요.",
} as const;

/**
 * "브라우저를 닫아도 받기 (웹 푸시)" — shown only when GET /api/push/config says enabled.
 * Turning it on asks for notification permission (click = user gesture), subscribes and sends the conditions.
 */
export function PushToggle({ className = "" }: { className?: string }) {
  const cfg = usePushConfig();
  const prefs = usePushPrefs();
  const perm = useNotifyPermission();
  const mounted = useMounted();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!mounted || !cfg.enabled) return null;

  if (!pushSupported()) {
    return (
      <p className={`rounded-xl bg-bg p-3 text-xs leading-5 text-sub ${className}`}>
        {isIosBrowserTab()
          ? "브라우저를 닫아도 받는 웹 푸시는 iPhone·iPad에서 사파리 공유 버튼 → '홈 화면에 추가'로 설치한 뒤, 그 앱에서 켤 수 있습니다(iOS 16.4 이상)."
          : "이 브라우저는 웹 푸시를 지원하지 않아, 탭이 열려 있을 때만 알려 드립니다."}
      </p>
    );
  }

  const on = prefs.enabled;
  return (
    <div className={`rounded-xl border border-line p-3 ${className}`}>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
        <input
          type="checkbox"
          className="h-5 w-5 accent-brand"
          checked={on}
          disabled={busy || (!on && perm === "denied")}
          onChange={async (e) => {
            setError(null);
            setBusy(true);
            if (e.target.checked) {
              const r = await enablePush();
              if (!r.ok) setError(ERRORS[r.reason]);
            } else {
              await disablePush();
            }
            setBusy(false);
          }}
        />
        브라우저를 닫아도 받기 (웹 푸시)
        {busy && <span className="text-xs font-normal text-muted">처리 중…</span>}
      </label>
      <p className="mt-1 text-xs leading-5 text-sub">{PUSH_NOTE}</p>
      <p className="mt-1 text-xs leading-5 text-muted">
        켜면 알림 조건과 이 브라우저의 푸시 수신 주소가 서버에 저장됩니다(이름·이메일 등은 받지 않음). 끄면 바로 삭제되고, 90일 동안 사이트를 쓰지 않아도
        삭제됩니다.
      </p>
      {!on && perm === "denied" && <p className="mt-1 text-xs leading-5 text-up">{ERRORS.denied}</p>}
      {error && (
        <p role="alert" className="mt-1 text-xs leading-5 text-up">
          {error}
        </p>
      )}
    </div>
  );
}
