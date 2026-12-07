"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { CHANNELS } from "@/lib/site";
import { trackEvent } from "@/components/layout/Analytics";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Status = { kind: "idle" } | { kind: "submitting" } | { kind: "done"; demo: boolean } | { kind: "error"; message: string };

/**
 * Newsletter sign-up: "매일 아침 3줄 시장 브리핑".
 * Required 개인정보 수집·이용 동의 (not pre-checked) + optional 광고성 정보 수신 동의 (정보통신망법 제50조), POST /api/subscribe.
 * Shows 카카오톡 채널 / 텔레그램 buttons when CHANNELS urls are set.
 */
export function SubscribeBox({
  source = "unknown",
  title = "매일 아침 3줄 시장 브리핑",
  description = "금·환율·코인·주식이 밤사이 얼마나 움직였는지와 지금 추세를 3줄로 정리해 이메일로 보내드립니다. 무료이며 메일의 링크로 언제든 해지할 수 있습니다.",
  className = "",
}: {
  /** where the form is placed, for analytics, e.g. "home" | "gold" | "briefing" */
  source?: string;
  title?: string;
  description?: string;
  className?: string;
}) {
  const uid = useId();
  const [email, setEmail] = useState("");
  const [privacy, setPrivacy] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [hp, setHp] = useState(""); // honeypot (bots fill every field)
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const emailOk = EMAIL_RE.test(email.trim());
  const emailErr = touched && !emailOk ? "올바른 이메일 주소를 입력해 주세요." : "";
  const privacyErr = touched && !privacy ? "개인정보 수집·이용에 동의해야 구독할 수 있습니다." : "";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched(true);
    if (!emailOk || !privacy || status.kind === "submitting") return;
    setStatus({ kind: "submitting" });
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), privacyConsent: true, marketingConsent: marketing, source, hp }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; mode?: string; message?: string } | null;
      if (!res.ok || !data?.ok) {
        setStatus({ kind: "error", message: data?.message || "잠시 후 다시 시도해 주세요." });
        return;
      }
      setStatus({ kind: "done", demo: data.mode === "demo" });
      trackEvent("subscribe", { source, marketing });
    } catch {
      setStatus({ kind: "error", message: "네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." });
    }
  }

  const hasChannels = Boolean(CHANNELS.kakaoChannelUrl || CHANNELS.telegramUrl);

  return (
    <section aria-labelledby={`${uid}-title`} className={`card border-brand/10 ${className}`}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-accent">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
            <path d="M4.5 7l7.5 6 7.5-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <div className="min-w-0">
          <h2 id={`${uid}-title`} className="text-base font-bold tracking-tight text-ink sm:text-lg">
            {title}
          </h2>
          <p className="mt-0.5 text-sm leading-6 text-sub">{description}</p>
        </div>
      </div>

      {status.kind === "done" ? (
        <div role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
          {status.demo ? (
            <>
              <p className="font-semibold">신청 내용을 확인했어요.</p>
              <p>지금은 시범 운영 중이라 이메일이 저장되지 않았습니다. 정식 발송이 시작되면 이 페이지에서 다시 안내할게요.</p>
            </>
          ) : (
            <>
              <p className="font-semibold">구독 신청이 완료됐어요.</p>
              <p>다음 발송일 아침부터 브리핑을 보내드립니다. 메일 하단 링크로 언제든 해지할 수 있어요.</p>
            </>
          )}
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="min-w-0 flex-1">
              <label htmlFor={`${uid}-email`} className="sr-only">
                이메일 주소
              </label>
              <input
                id={`${uid}-email`}
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="이메일 주소"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => email && setTouched(true)}
                aria-invalid={Boolean(emailErr)}
                aria-describedby={emailErr ? `${uid}-email-err` : undefined}
                maxLength={254}
                required
                className={`min-h-11 w-full rounded-xl border bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted focus:border-brand-2 ${
                  emailErr ? "border-up" : "border-line"
                }`}
              />
            </div>
            <button type="submit" className="btn-primary shrink-0 disabled:opacity-60" disabled={status.kind === "submitting"}>
              {status.kind === "submitting" ? "신청 중…" : "브리핑 받기"}
            </button>
          </div>
          {emailErr && (
            <p id={`${uid}-email-err`} className="text-xs text-up">
              {emailErr}
            </p>
          )}

          {/* honeypot: hidden from people and assistive tech; generic label so browser autofill leaves it empty */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              이 칸은 비워 두세요
              <input type="text" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
            </label>
          </div>

          <div className="rounded-xl bg-bg px-3 py-2.5">
            <div className="flex items-start gap-2">
              <input
                id={`${uid}-privacy`}
                type="checkbox"
                checked={privacy}
                onChange={(e) => setPrivacy(e.target.checked)}
                aria-invalid={Boolean(privacyErr)}
                aria-describedby={`${uid}-privacy-detail${privacyErr ? ` ${uid}-privacy-err` : ""}`}
                required
                className="mt-0.5 h-5 w-5 shrink-0 accent-brand"
              />
              <label htmlFor={`${uid}-privacy`} className="-my-1.5 flex-1 py-1.5 text-sm leading-6 text-ink">
                <span className="font-semibold">[필수]</span> 개인정보 수집·이용에 동의합니다
              </label>
            </div>
            <ul id={`${uid}-privacy-detail`} className="mt-1 ml-6 space-y-0.5 text-xs leading-5 text-sub">
              <li>· 수집 항목: 이메일 주소, 신청한 페이지와 일시</li>
              <li>· 이용 목적: 시장 브리핑 이메일 발송 및 구독 관리</li>
              <li>· 보유 기간: 구독 해지 시까지 (해지하면 지체 없이 파기)</li>
              <li>
                · 동의를 거부할 수 있으며, 거부하면 브리핑을 받을 수 없습니다.{" "}
                <Link href="/privacy" className="font-medium text-brand-2 underline underline-offset-2">
                  개인정보처리방침
                </Link>
              </li>
            </ul>
            {privacyErr && (
              <p id={`${uid}-privacy-err`} className="mt-1 ml-6 text-xs text-up">
                {privacyErr}
              </p>
            )}

            <div className="mt-2.5 flex items-start gap-2 border-t border-line pt-2.5">
              <input
                id={`${uid}-marketing`}
                type="checkbox"
                checked={marketing}
                onChange={(e) => setMarketing(e.target.checked)}
                aria-describedby={`${uid}-marketing-detail`}
                className="mt-0.5 h-5 w-5 shrink-0 accent-brand"
              />
              <div className="min-w-0 flex-1">
                <label htmlFor={`${uid}-marketing`} className="-my-1.5 block py-1.5 text-sm leading-6 text-ink">
                  <span className="font-semibold text-sub">[선택]</span> 광고성 정보 수신에 동의합니다
                </label>
                <p id={`${uid}-marketing-detail`} className="text-xs leading-5 text-sub">
                  이벤트·제휴 안내 같은 광고성 정보를 이메일로 받습니다. 제목에 &lsquo;(광고)&rsquo;를 표시하고 야간(21시~08시)에는 보내지 않습니다. 동의하지
                  않아도 브리핑은 받을 수 있고, 언제든 철회할 수 있습니다.
                </p>
              </div>
            </div>
          </div>

          {status.kind === "error" && (
            <p role="alert" className="text-sm text-up">
              {status.message}
            </p>
          )}
        </form>
      )}

      {hasChannels && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-xs text-muted">메신저로 알림 받기 (무료 · 단방향 알림 채널)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {CHANNELS.kakaoChannelUrl && (
              <a
                href={CHANNELS.kakaoChannelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn bg-[#FEE500] text-[#191919] hover:brightness-95"
                onClick={() => trackEvent("channel_click", { channel: "kakao", source })}
              >
                카카오톡 채널 추가
              </a>
            )}
            {CHANNELS.telegramUrl && (
              <a
                href={CHANNELS.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn bg-[#229ED9] text-white hover:brightness-95"
                onClick={() => trackEvent("channel_click", { channel: "telegram", source })}
              >
                텔레그램 알림
              </a>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
