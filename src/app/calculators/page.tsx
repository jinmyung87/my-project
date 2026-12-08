import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import {
  CALCULATORS,
  CALCULATOR_GROUPS,
  CALCULATOR_HUB_PATH,
  EMBEDDED_CALCULATOR_LINKS,
  calculatorPath,
  type CalculatorGroup,
} from "@/lib/analysis/calculators";
import { HUB_FAQ } from "@/lib/analysis/calculators/content";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { AdSlot } from "@/components/monetization/AdSlot";
import { CalculatorCards } from "./_components/CalculatorCards";

export const metadata: Metadata = pageMetadata({
  title: "투자 계산기 모음 - 물타기·평단가·복리·배당금·수익률 계산기",
  description:
    "물타기·평단가, 주식 수익률, 미국주식 손익(환차손익·양도세), 복리, 적립식, 배당금(세후 월배당), 수수료, 손실 복구, 레버리지 청산가 계산기를 한곳에 모았습니다. 입력값은 저장하지 않고 링크로 공유할 수 있습니다.",
  path: CALCULATOR_HUB_PATH,
  keywords: ["투자 계산기", "주식 계산기", "물타기 계산기", "평단가 계산기", "복리 계산기", "배당금 계산기", "수익률 계산기", "코인 계산기"],
});

const GROUP_ORDER: CalculatorGroup[] = ["stock", "growth", "cost", "risk"];

export default function CalculatorsHubPage() {
  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "투자 계산기", href: CALCULATOR_HUB_PATH }]} />
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">투자 계산기 종합센터</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-sub sm:text-[15px]">
          평단가·물타기부터 복리, 배당금, 미국주식 세금까지 투자할 때 자주 하는 계산을 한곳에 모았습니다. 숫자만 넣으면 계산식과 함께 결과가 바로 나오고, 입력값은
          서버에 저장하지 않으며 링크로 공유할 수 있습니다.
        </p>
      </header>

      <AdSlot slot="top" />

      {GROUP_ORDER.map((g) => {
        const links = CALCULATORS.filter((c) => c.group === g).map((c) => ({ href: calculatorPath(c.slug), label: c.name, desc: c.desc }));
        if (!links.length) return null;
        return (
          <Section key={g} id={g} title={`${CALCULATOR_GROUPS[g].label} 계산기`} subtitle={CALCULATOR_GROUPS[g].desc}>
            <CalculatorCards links={links} cols={3} />
          </Section>
        );
      })}

      <Section id="live" title="실시간 시세로 계산하는 도구" subtitle="각 시세 페이지 안에서 현재 시세로 미리 채워져 있습니다">
        <CalculatorCards links={EMBEDDED_CALCULATOR_LINKS} cols={3} />
      </Section>

      <AdSlot slot="middle" />
      <Faq items={HUB_FAQ} />

      <RelatedLinks current={CALCULATOR_HUB_PATH} />
      <Disclaimer extra="계산기의 세율·수수료·수익률 기본값은 예시이며, 결과는 입력값과 가정에 따른 참고용 수치입니다." />
    </div>
  );
}
