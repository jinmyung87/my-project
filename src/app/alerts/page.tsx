import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { AlertsManager } from "@/components/live/AlertsManager";
import { isPushConfigured } from "@/lib/push/config";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "내 알림 — 비트코인·환율·금값 가격 알림 설정",
  description:
    "비트코인·코인·원/달러 환율·금 1돈·코스피 가격이 정한 값에 닿거나, 하루 등락폭·김치 프리미엄이 기준을 넘거나, 차트 분석의 지지·저항 구간에 들어오면 브라우저 알림으로 알려 드립니다. 가입 없이 무료.",
  path: "/alerts",
  keywords: ["가격 알림", "비트코인 가격 알림", "환율 알림", "금값 알림", "김프 알림", "코인 알림"],
});

const FAQ_TAB_ONLY = [
  {
    q: "브라우저를 닫아도 알림이 오나요?",
    a: "아니요. 알림은 이 사이트 탭이 열려 있는 동안 브라우저가 약 1분마다 시세를 확인해 보내 드립니다. 탭을 닫거나 브라우저를 종료하면 알림이 오지 않습니다. 탭을 고정해 두거나 홈 화면에 앱으로 설치해 두면 편합니다.",
  },
  {
    q: "알림 조건은 어디에 저장되나요?",
    a: "이 기기 브라우저(localStorage)에만 저장되며 서버로 전송하지 않습니다. 다른 기기나 브라우저에서는 보이지 않고, 브라우저 데이터를 지우면 함께 사라집니다.",
  },
];

const FAQ_WITH_PUSH = [
  {
    q: "브라우저를 닫아도 알림이 오나요?",
    a: "'브라우저를 닫아도 받기 (웹 푸시)'를 켜면 브라우저를 완전히 닫아도 알림이 옵니다. 서버가 약 10분마다 조건을 확인하므로 탭이 열려 있을 때(약 1분)보다 늦을 수 있습니다. 휴대폰은 크롬(안드로이드) 또는 홈 화면에 추가한 사파리(iOS 16.4 이상)에서 됩니다. 켜지 않으면 이 사이트 탭이 열려 있을 때만 알려 드립니다.",
  },
  {
    q: "알림 조건은 어디에 저장되나요?",
    a: "기본은 이 기기 브라우저(localStorage)에만 저장됩니다. 웹 푸시를 켜면 알림 조건과 이 브라우저의 푸시 수신 주소가 서버에도 저장됩니다(이름·이메일 등 개인 식별 정보는 받지 않음). 웹 푸시를 끄면 바로 삭제되고, 90일 동안 사이트를 쓰지 않아도 자동 삭제됩니다.",
  },
];

const FAQ_COMMON = [
  {
    q: "같은 알림이 계속 반복되지 않나요?",
    a: "조건이 처음 맞을 때 한 번만 알립니다. 값이 조건 밖으로 조금 벗어났다가 다시 조건에 닿으면 그때 다시 알리고, 같은 알림은 최소 5분 간격을 둡니다.",
  },
  {
    q: "지지·저항 구간 알림은 무엇을 기준으로 하나요?",
    a: "차트 분석 페이지의 일봉 종가 기반 자동 분석에서 현재 가격과 가장 가까운 지지·저항 구간을 씁니다. 과거에 가격이 방향을 바꾼 구간을 보여 줄 뿐, 앞으로의 방향을 보장하지 않습니다.",
  },
];

export default function AlertsPage() {
  const faq = [...(isPushConfigured() ? FAQ_WITH_PUSH : FAQ_TAB_ONLY), ...FAQ_COMMON];
  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "내 알림", href: "/alerts" }]} />
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">내 알림 · 가격 알림 설정</h1>
        <p className="mt-2 max-w-3xl text-[15px] leading-6 text-sub">
          원하는 가격·등락폭·김프·차트 구간을 정해 두면, 조건이 맞을 때 브라우저 알림으로 알려 드리고 알림을 누르면 해당 시세·분석 페이지로 바로 이동합니다. 가입이
          필요 없습니다.
        </p>
      </header>
      <AlertsManager />
      <Faq items={faq} />
      <RelatedLinks current="/alerts" limit={6} />
      <Disclaimer extra="알림은 지연될 수 있는 시세 데이터를 기준으로 하며, 거래 판단의 근거로 쓰지 마세요." />
    </div>
  );
}
