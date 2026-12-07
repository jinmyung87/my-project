import type { Metadata } from "next";
import Link from "next/link";
import { DataStatusNote } from "@/components/market/DataStatusNote";
import { AdSlot } from "@/components/monetization/AdSlot";
import { PremiumTeaser } from "@/components/premium/PremiumTeaser";
import { ShareButton } from "@/components/retention/ShareButton";
import { SubscribeBox } from "@/components/retention/SubscribeBox";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { SummaryLines } from "@/components/ui/SummaryLines";
import { JsonLd } from "@/components/seo/JsonLd";
import type { Briefing, BriefingSection, FaqItem } from "@/lib/analysis/contracts";
import { fmtKstDateTime, fmtKstDay } from "@/lib/format";
import { articleJsonLd, pageMetadata } from "@/lib/seo";
import { FREE_WATCHLIST_LIMIT, SITE } from "@/lib/site";
import type { DataStatus } from "@/lib/types";
import { briefingTitle, loadBriefing } from "./_lib/load";

const DESCRIPTION_FALLBACK = "원/달러 환율, 금 1돈, 비트코인, 코스피·S&P 500의 오늘 움직임과 추세 진단을 3줄 요약과 숫자로 정리한 데일리 시장 브리핑입니다.";

export async function generateMetadata(): Promise<Metadata> {
  const { briefing } = await loadBriefing();
  const hasData = briefing.sections.length > 0;
  return pageMetadata({
    title: `${briefingTitle(briefing)} — 환율·금·비트코인·증시 3줄 요약`,
    description: hasData ? `${briefing.date > 0 ? `${fmtKstDay(briefing.date)} ` : ""}${briefing.summary[0]} ${briefing.summary[1]}`.slice(0, 180) : DESCRIPTION_FALLBACK,
    path: "/briefing",
    keywords: ["오늘의 시장 브리핑", "시장 브리핑", "오늘 증시", "오늘 환율", "오늘 금시세", "비트코인 시세", "데일리 브리핑"],
    type: "article",
    modifiedAt: briefing.date > 0 ? briefing.date : undefined,
  });
}

const SECTION_LINK: Record<BriefingSection["key"], { label: string; more: Array<{ href: string; label: string }> }> = {
  fx: { label: "달러 환율 자세히 보기", more: [{ href: "/exchange/jpy", label: "엔화 환율" }, { href: "/exchange/eur", label: "유로 환율" }] },
  gold: { label: "오늘 금시세 자세히 보기", more: [] },
  crypto: { label: "비트코인 시세 자세히 보기", more: [{ href: "/crypto", label: "코인 시세 순위" }, { href: "/trending", label: "등락률·거래대금 상위" }] },
  stocks: { label: "주식 시세 자세히 보기", more: [{ href: "/market-cap", label: "시가총액 순위" }] },
};

const TONE_BORDER = { up: "border-l-up", down: "border-l-down", flat: "border-l-line" } as const;
const TONE_WORD = { up: "상승", down: "하락", flat: "보합" } as const;
const TONE_TEXT = { up: "text-up", down: "text-down", flat: "text-muted" } as const;

function briefingFaq(b: Briefing): FaqItem[] {
  return [
    {
      q: "시장 브리핑은 언제 갱신되나요?",
      a: `이 페이지는 약 1분 간격으로 새 데이터를 받아 다시 만들어지므로 하루 중 언제 열어도 그 시점의 숫자가 반영됩니다.${b.date > 0 ? ` 지금 내용의 데이터 기준 시각은 ${fmtKstDateTime(b.date)}(KST)입니다.` : ""}\n주가지수와 환율은 제공처 사정으로 수 분에서 수십 분 지연될 수 있고, 휴장일에는 마지막 종가를 기준으로 합니다.`,
    },
    {
      q: "브리핑 문장은 누가 쓰나요?",
      a: "사람이 쓰거나 생성형 AI가 쓰는 글이 아니라, 정해진 규칙이 시세 데이터의 숫자를 문장 틀에 넣어 자동으로 만듭니다. 뉴스나 소문은 반영하지 않으며, 가격이 움직인 이유를 추측해서 쓰지 않습니다. 자동 생성이므로 오류가 있을 수 있습니다.",
    },
    {
      q: "'평소 변동폭의 몇 배'는 어떻게 계산하나요?",
      a: "오늘의 등락률을 그 자산의 최근 약 60일간 하루 등락률 표준편차로 나눈 값입니다. 비트코인처럼 원래 많이 움직이는 자산의 2%와 환율의 2%는 의미가 다르기 때문에, 자산마다 자기 변동성에 비춰 얼마나 이례적인 움직임인지 비교하려는 값입니다. 헤드라인은 이 값이 가장 큰 자산을 고릅니다.",
    },
    {
      q: "추세 진단 점수는 무엇인가요?",
      a: "가격이 20일·60일·200일 이동평균보다 위인지 아래인지, 최근 20거래일 수익률, 이동평균의 배열을 합산한 -100~+100 사이의 값입니다. +20 이상이면 상승 쪽, -20 이하면 하락 쪽, 그 사이는 중립·횡보로 분류합니다. 지금까지의 흐름을 설명할 뿐 앞으로의 가격을 예측하지 않습니다.",
    },
    {
      q: "브리핑을 매일 받아볼 수 있나요?",
      a: `이 페이지의 이메일 신청란에 주소를 남기면 됩니다. RSS 리더를 쓰신다면 ${SITE.url}/rss.xml 주소를 등록해 같은 내용을 받아볼 수 있습니다.`,
    },
    {
      q: "브리핑 내용을 투자 판단에 그대로 써도 되나요?",
      a: `브리핑은 공개 시세를 요약한 참고 자료이며 매수·매도 권유가 아닙니다. ${SITE.name}은 투자자문업자가 아니고 개별 상담을 제공하지 않습니다. 거래 전에는 실제 거래처의 가격과 조건을 직접 확인해 주세요.`,
    },
  ];
}

export default async function BriefingPage() {
  const { fx, gold, crypto, stocks, briefing } = await loadBriefing();
  const title = briefingTitle(briefing);
  const statuses = [fx?.status, gold?.status, crypto?.status, stocks?.status].filter((s): s is DataStatus => Boolean(s));
  const status: DataStatus | undefined = statuses.length
    ? {
        source: Array.from(new Set(statuses.flatMap((s) => s.source.split(" · ")).filter((s) => s && s !== "-"))).join(" · ") || "-",
        fetchedAt: briefing.date,
        stale: statuses.some((s) => s.stale),
      }
    : undefined;
  const hasData = briefing.sections.length > 0;

  return (
    <article className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "시장 브리핑", href: "/briefing" }]} />
      {briefing.date > 0 && (
        <JsonLd data={articleJsonLd({ headline: `${title}: ${briefing.headline}`.slice(0, 110), description: briefing.summary.join(" "), path: "/briefing", publishedAt: briefing.date, section: "시장 브리핑" })} />
      )}

      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{title}</h1>
        <p className="mt-2 max-w-3xl text-lg leading-7 font-semibold text-ink">{briefing.headline}</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <DataStatusNote status={status} />
          <ShareButton title={title} text={briefing.headline} path="/briefing" />
        </div>
      </header>

      <SummaryLines lines={briefing.summary} asOf={briefing.date} />

      <SubscribeBox source="briefing" title="이 브리핑을 매일 아침 메일로 받기" />

      {hasData ? (
        <Section id="sections" title="자산별 브리핑" subtitle="숫자는 모두 데이터 기준 시각의 값입니다">
          <div className="grid gap-3 lg:grid-cols-2">
            {briefing.sections.map((s) => (
              <section key={s.key} aria-labelledby={`briefing-${s.key}`} className={`card border-l-4 ${TONE_BORDER[s.tone]}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 id={`briefing-${s.key}`} className="text-base font-bold tracking-tight text-ink">
                    {s.title}
                  </h3>
                  <span className={`text-xs font-semibold ${TONE_TEXT[s.tone]}`}>오늘 {TONE_WORD[s.tone]}</span>
                </div>
                <ul className="mt-2.5 space-y-2 text-[15px] leading-6 text-sub">
                  {s.lines.map((line, i) => (
                    <li key={i} className="num">
                      {line}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                  <Link href={s.href} className="link font-semibold">
                    {SECTION_LINK[s.key].label}
                  </Link>
                  {SECTION_LINK[s.key].more.map((m) => (
                    <Link key={m.href} href={m.href} className="link">
                      {m.label}
                    </Link>
                  ))}
                </p>
              </section>
            ))}
          </div>
          <p className="mt-2 px-1 text-xs leading-5 text-muted">규칙에 따라 자동 생성된 해설로, 오류가 있을 수 있습니다. 가격이 움직인 이유를 추측하지 않고 데이터의 숫자만 적습니다.</p>
        </Section>
      ) : (
        <div className="card text-sm leading-6 text-sub">
          <p className="font-semibold text-ink">데이터를 불러오지 못했습니다</p>
          <p className="mt-1">시세 제공처 응답이 지연되고 있습니다. 잠시 후 새로고침하거나, 아래 시세 페이지에서 개별 자산을 확인해 주세요.</p>
        </div>
      )}

      <Section id="watch" title="오늘 주목할 포인트" subtitle="극단 구간에 들어선 지표와 1년 고점·저점에 가까운 자산">
        <ul className="card space-y-3">
          {briefing.watch.map((w, i) => (
            <li key={i} className="flex gap-3 text-[15px] leading-6 text-ink">
              <span aria-hidden="true" className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span className="num">{w}</span>
            </li>
          ))}
        </ul>
        <Callout tone="warn" title="변동성이 큰 구간에서 확인할 것" className="mt-3">
          <ul className="list-disc space-y-1 pl-4">
            <li>하루에 크게 오른 자산은 같은 폭으로 빠르게 내릴 수도 있습니다. 이 페이지의 수치는 상태를 알리는 것이며 매수·매도 시점을 뜻하지 않습니다.</li>
            <li>출처가 확인되지 않는 정보나 수익을 약속하는 권유는 불공정거래·사기일 수 있습니다. 거래 전 금융감독원과 거래소의 공시·유의 안내를 확인해 주세요.</li>
            <li>가상자산은 「가상자산 이용자 보호법」 적용 대상이며 예금자보호 대상이 아닙니다. 가격이 단기간에 크게 변할 수 있습니다.</li>
          </ul>
        </Callout>
      </Section>

      <AdSlot slot="middle" />

      <PremiumTeaser
        title="프리미엄: 코인·환율·금 유사 국면 통계"
        bullets={[
          "지금 볼 수 있는 기능: 비트코인·금·원/달러 환율이 지금과 비슷했던 과거 시점들과 그 뒤의 등락 분포",
          `관심자산 무제한(무료는 ${FREE_WATCHLIST_LIMIT}개)과 광고 제거`,
          "준비 중: 직접 정한 조건의 알림, 코인·환율·금 데이터 리포트 (주식·지수는 유료 대상이 아닙니다)",
        ]}
      />

      <Faq items={briefingFaq(briefing)} />

      <RelatedLinks current="/briefing" />

      <Disclaimer extra="브리핑은 규칙 기반으로 자동 생성되며 뉴스·공시를 반영하지 않습니다. 은행 현찰 환율과 금 소매가는 추정치입니다." />
    </article>
  );
}
