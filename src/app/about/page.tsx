import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Toc } from "@/components/ui/Toc";
import { ANALOG_DEFAULTS } from "@/lib/analysis/analogs";
import { CURRENCIES, DON_GRAMS, GOLD_ABOVE_GROUND_TONNES, GOLD_RETAIL, SILVER_ABOVE_GROUND_TONNES } from "@/lib/data/universe";
import { fmtNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { SITE } from "@/lib/site";
import { josa, LEGAL_UPDATED_LABEL, LegalLinks, LegalSection, LegalTable, OperatorInfo } from "../terms/_shared/legal";
import { DATA_SOURCES } from "./_lib/sources";

export const metadata: Metadata = pageMetadata({
  title: "서비스 소개 · 데이터 출처와 계산 방법",
  description: `${SITE.name}의 데이터 출처와 갱신 주기, 금 1돈 환산·김치 프리미엄·은행 환율 추정 계산식, 추세 진단 점수와 과거 유사 국면 통계의 산출 방법, 편집 원칙을 공개합니다.`,
  path: "/about",
  keywords: ["데이터 출처", "추세 진단 방법", "금 1돈 계산", "김치 프리미엄 계산", "편집 원칙"],
});

/** Weights documented in the header of src/lib/analysis/signal.ts — keep in sync when the model changes. */
const SIGNAL_FACTORS: Array<{ name: string; weight: number; how: string }> = [
  { name: "단기", weight: 25, how: "현재가가 20일 이동평균보다 얼마나 위·아래인지 (변동성으로 나눠 표준화)" },
  { name: "중기", weight: 25, how: "현재가가 60일 이동평균보다 얼마나 위·아래인지" },
  { name: "장기", weight: 20, how: "현재가가 200일 이동평균보다 얼마나 위·아래인지 (데이터가 짧으면 120일)" },
  { name: "모멘텀", weight: 15, how: "최근 20거래일 수익률 (변동성으로 나눠 표준화)" },
  { name: "이동평균 배열", weight: 15, how: "20일 > 60일 > 200일 순서면 정배열(+1), 반대면 역배열(−1), 그 밖은 0" },
];

const SIGNAL_LABELS: Array<[string, string]> = [
  ["+50 이상", "강한 상승 추세"],
  ["+20 ~ +50", "상승 우위"],
  ["−20 ~ +20", "중립·횡보"],
  ["−50 ~ −20", "하락 우위"],
  ["−50 이하", "강한 하락 추세"],
];

function Formula({ children }: { children: React.ReactNode }) {
  return <p className="num overflow-x-auto rounded-xl bg-bg px-3 py-2 text-[13px] font-medium whitespace-nowrap text-ink">{children}</p>;
}

const pct = (ratio: number, digits = 0) => `${fmtNum(ratio * 100, digits)}%`;

export default function AboutPage() {
  const name = SITE.name;
  const spreads = CURRENCIES.map((c) => c.cashSpread);
  const usd = CURRENCIES.find((c) => c.code === "USD");
  const [h1, h2, h3] = ANALOG_DEFAULTS.horizons;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Breadcrumbs items={[{ name: "서비스 소개·데이터 출처", href: "/about" }]} />
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{name} 소개 · 데이터 출처와 계산 방법</h1>
        <p className="mt-2 text-sm leading-6 text-sub">
          {SITE.tagline}. {josa(name, "은/는")} 금시세·환율·비트코인·코인·주식 시세를 한곳에 모으고, 숫자마다 &lsquo;왜 움직였나 · 지금 어떤 추세인가 ·
          내게 어떤 영향인가&rsquo;를 덧붙이는 시장 정보 서비스입니다. 이 페이지에서는 그 숫자와 문장이 어디서 오고 어떻게 계산되는지 공개합니다.
        </p>
      </header>
      <Toc
        items={[
          { id: "service", label: "서비스" },
          { id: "data-sources", label: "데이터 출처" },
          { id: "methodology", label: "계산식" },
          { id: "trend", label: "추세 진단" },
          { id: "analogs", label: "유사 국면 통계" },
          { id: "estimates", label: "추정치" },
          { id: "editorial", label: "편집 원칙" },
          { id: "contact", label: "문의" },
        ]}
      />

      <LegalSection id="service" title="무엇을 제공하나요">
        <ul>
          <li>
            <strong>시세</strong>: <Link href="/gold">금시세</Link>, <Link href="/exchange">환율</Link>, <Link href="/bitcoin">비트코인</Link>,{" "}
            <Link href="/crypto">코인</Link>, <Link href="/stocks">주식·지수</Link>, <Link href="/market-cap">시가총액 순위</Link>,{" "}
            <Link href="/trending">급등·인기 종목</Link>
          </li>
          <li>
            <strong>해설</strong>: 3줄 요약, 움직임의 배경, 추세 진단 점수, &lsquo;내게 미치는 영향&rsquo;, 매일의 <Link href="/briefing">시장 브리핑</Link>
          </li>
          <li>
            <strong>도구</strong>: 환전·금·김치 프리미엄·수익률 계산기, 관심자산
          </li>
          <li>
            <strong>프리미엄(데모 운영 중)</strong>: 과거 유사 국면 통계 등 — <Link href="/premium">프리미엄 멤버십</Link> 참고
          </li>
        </ul>
        <p>
          {josa(name, "은/는")} 정보 제공 서비스이며 투자자문업자·금융회사가 아닙니다. 매수·매도 추천, 목표가, 수익 보장, 1:1 상담은 제공하지 않습니다.
        </p>
      </LegalSection>

      <LegalSection id="data-sources" title="데이터 출처와 갱신 주기">
        <p>
          모든 시세는 아래 공개 데이터 제공처에서 가져옵니다. 서버가 값을 잠시 저장(캐시)해 두고 주기적으로 다시 가져오므로{" "}
          <strong>실시간 체결가가 아닙니다.</strong> 각 페이지의 시세 옆에 출처와 기준 시각(KST)을 표시합니다.
        </p>
        <LegalTable
          caption="데이터 출처와 갱신 주기"
          head={["출처", "제공 데이터", "갱신 주기", "유의점"]}
          rows={DATA_SOURCES.map((s) => [
            <span key="n" className="font-medium text-ink">
              {s.name}
              {s.attribution ? <span className="block text-[11px] font-normal text-muted">{s.attribution}</span> : null}
            </span>,
            s.provides,
            s.cadence,
            s.note,
          ])}
        />
        <ul>
          <li>
            <strong>환율 소스의 차이</strong>: 주요 통화는 약 1분 주기로 갱신되지만, 보조 소스(ExchangeRate-API)만 있는 값은 제공처가 하루 1회 갱신합니다.
          </li>
          <li>
            <strong>제공처 장애 시</strong>: 마지막으로 저장해 둔 값(스냅숏)을 보여 주고 &lsquo;지연 데이터&rsquo; 표시와 저장 시각을 함께 표시합니다.
          </li>
          <li>
            <strong>라이선스 상태</strong>: 현재는 공개 엔드포인트의 데이터를 출처 표시와 함께 사용하고 있으며, 유료 서비스 정식 출시 전에 정식 라이선스
            데이터(거래소·공공 데이터·유료 시세 피드)로 전환할 계획입니다.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="methodology" title="계산식">
        <p>
          <strong>금 1돈 환산가</strong> — 국내 금은방 고시가가 아니라 국제 시세를 원화로 바꾼 값입니다.
        </p>
        <Formula>
          금 1돈(원) = 국제 금(USD/트로이온스) × 원/달러 환율 ÷ 31.1035 × {DON_GRAMS}
        </Formula>
        <p className="text-xs text-muted">1트로이온스 = 31.1035g, 1돈 = {DON_GRAMS}g. 하루 등락률은 국제 금 등락률과 환율 등락률을 함께 반영합니다.</p>

        <p>
          <strong>김치 프리미엄</strong> — 같은 코인의 국내 원화 가격이 해외 가격보다 얼마나 비싼지(또는 싼지)를 나타냅니다.
        </p>
        <Formula>김치 프리미엄(%) = 업비트 원화가 ÷ (글로벌 USD가 × 원/달러 환율) − 1</Formula>
        <p className="text-xs text-muted">글로벌 USD가는 CoinGecko의 거래소 평균가입니다. 두 소스의 갱신 시각 차이만큼 오차가 생길 수 있습니다.</p>

        <p>
          <strong>은행 환율 추정</strong> — 은행 고시 환율이 아니라 기준 환율에 통상적인 스프레드를 적용한 추정입니다.
        </p>
        <Formula>현찰 살 때 = 기준율 × (1 + 스프레드), 현찰 팔 때 = 기준율 × (1 − 스프레드)</Formula>
        <p className="text-xs text-muted">
          스프레드는 통화별 통상 수준을 가정합니다(현찰 {pct(Math.min(...spreads), 2)}~{pct(Math.max(...spreads), 0)}
          {usd ? `, 달러 현찰 ${pct(usd.cashSpread, 2)}·송금 ${pct(usd.wireSpread, 0)}` : ""}). 실제 환율은 은행과 우대율에 따라 다릅니다.
        </p>

        <p>
          <strong>금 소매가 범위(추정)</strong>
        </p>
        <Formula>
          살 때 ≈ 환산가 × {GOLD_RETAIL.buyLow}~{GOLD_RETAIL.buyHigh}, 팔 때 ≈ 환산가 × {GOLD_RETAIL.sellLow}~{GOLD_RETAIL.sellHigh}
        </Formula>
        <p className="text-xs text-muted">살 때는 부가세 10%와 판매 마진, 팔 때는 매입 할인 폭을 통상 수준으로 가정한 값입니다. 거래 전 매장 고시가를 확인하세요.</p>
      </LegalSection>

      <LegalSection id="trend" title="추세 진단 점수는 이렇게 계산합니다">
        <p>
          추세 진단은 <strong>현재 추세의 상태를 설명하는 점수</strong>이며 예측이나 투자 권유가 아닙니다. 일별 종가로 아래 다섯 요소를 각각 −1~+1로
          계산한 뒤 가중 평균해 −100~+100점으로 나타냅니다.
        </p>
        <LegalTable
          caption="추세 진단 점수 구성 요소와 가중치"
          head={["요소", "가중치", "계산 방법"]}
          rows={SIGNAL_FACTORS.map((f) => [
            <span key="n" className="font-medium text-ink">
              {f.name}
            </span>,
            <span key="w" className="num">
              {f.weight}%
            </span>,
            f.how,
          ])}
        />
        <Formula>점수 = 100 × Σ(가중치 × 요소값)</Formula>
        <LegalTable
          caption="추세 진단 점수 구간별 표현"
          head={["점수", "표현"]}
          rows={SIGNAL_LABELS.map(([range, label]) => [
            <span key="r" className="num">
              {range}
            </span>,
            label,
          ])}
        />
        <ul>
          <li>RSI(14일)와 52주 범위 내 위치는 참고 정보로만 보여 주고 점수에는 넣지 않습니다.</li>
          <li>일별 데이터가 30개보다 적으면 점수를 내지 않고 &lsquo;데이터 부족&rsquo;으로 표시합니다.</li>
          <li>모든 자산에 같은 식을 적용하며, 광고주·제휴사와 관계없이 자동으로 계산됩니다.</li>
        </ul>
      </LegalSection>

      <LegalSection id="analogs" title="과거 유사 국면 통계의 방법">
        <ol>
          <li>최근 약 10년의 일별 종가에서 매일의 상태를 여섯 가지 지표로 나타냅니다: 20일·60일·200일 이동평균 대비 위치, RSI(14), 20일 수익률, 단기(20일)÷장기(120일) 변동성 비율.</li>
          <li>지표를 표준화한 뒤, 오늘과 지표 상태가 가장 가까운 과거의 날을 최대 {ANALOG_DEFAULTS.k}개 고릅니다. 서로 {ANALOG_DEFAULTS.minGap}거래일 이내로 붙어 있는 날은 하나만 남깁니다.</li>
          <li>
            그날들 이후 {h1}·{h2}·{h3}일(거래일) 동안의 수익률 분포(표본 수, 평균, 중앙값, 오른 비율, 하위 10%~상위 10% 범위)를 전체 기간 평균과 나란히
            보여 줍니다.
          </li>
          <li>
            미래 정보를 쓰지 않습니다. 각 날의 지표는 그날까지의 데이터로만 계산하고, 최근 {ANALOG_DEFAULTS.excludeRecent}거래일은 결과가 오늘과 겹치므로
            후보에서 뺍니다.
          </li>
        </ol>
        <Callout tone="warn" title="해석할 때 주의할 점">
          과거에 비슷했던 날들의 결과 분포일 뿐이며, 같은 결과가 반복된다는 뜻이 아닙니다. 표본이 적을수록 신뢰도가 낮고(표본 수를 항상 함께 표시), 과거
          통계는 미래 수익을 보장하지 않습니다. 유료로 제공하는 대상은 비트코인·금·원/달러 환율이며, 주식·주가지수는 유료로 제공하지 않습니다.
        </Callout>
      </LegalSection>

      <LegalSection id="estimates" title="추정치로 표시하는 숫자">
        <ul>
          <li>
            <strong>한국 기업 시가총액</strong>: &lsquo;상장주식수(추정) × 현재가&rsquo;로 계산합니다. 주식 수는 보통주 기준의 근사치이며 자사주·증자·감자가
            즉시 반영되지 않을 수 있습니다.
          </li>
          <li>
            <strong>금·은 시가총액</strong>: 지상 재고 추정치(금 약 {fmtNum(GOLD_ABOVE_GROUND_TONNES)}톤, 은 약 {fmtNum(SILVER_ABOVE_GROUND_TONNES)}톤)에
            현재가를 곱한 값입니다. 재고량은 조사 기관마다 차이가 크고, 특히 은은 대략적인 추정입니다.
          </li>
          <li>
            <strong>금 1돈 환산가·소매가 범위, 은행 환율, 김치 프리미엄</strong>: 위 계산식으로 환산한 값으로, 실제 거래 가격과 다릅니다.
          </li>
        </ul>
        <p>이런 숫자에는 화면에서 &lsquo;추정&rsquo; 표시를 붙입니다.</p>
      </LegalSection>

      <LegalSection id="editorial" title="편집 원칙">
        <ol>
          <li>
            <strong>투자 권유를 하지 않습니다.</strong> 매수·매도 추천, 목표가, 수익률 약속, 적중률 홍보를 하지 않습니다. 추세 표현은 과거 가격에 대한
            기술적 상태 설명입니다.
          </li>
          <li>
            <strong>문장은 데이터에서 나옵니다.</strong> 요약과 해설은 규칙에 따라 자동으로 작성되며(생성형 AI 아님), 근거가 되는 숫자를 함께 보여 줍니다.
            자동 작성 문장에는 오류가 있을 수 있습니다.
          </li>
          <li>
            <strong>루머를 다루지 않습니다.</strong> 급등·인기 종목은 가격·거래대금 등 데이터로만 설명하고, 확인되지 않은 소문이나 추측을 싣지 않습니다.
          </li>
          <li>
            <strong>꾸며 낸 숫자를 쓰지 않습니다.</strong> 이용자 수, 후기, 수익 사례를 만들어 내지 않으며, 추정치는 &lsquo;추정&rsquo;으로 표시합니다.
          </li>
          <li>
            <strong>광고와 정보를 분리합니다.</strong> 광고·제휴는 &lsquo;광고&rsquo;로 표시하고, 점수·순위·해설에 영향을 주지 않습니다.{" "}
            <Link href="/disclaimer#ads-policy">광고·제휴 원칙</Link>
          </li>
          <li>
            <strong>정정 원칙</strong>: 데이터나 문장의 오류를 확인하면 지체 없이 바로잡습니다. 계산 방식이나 정책처럼 중요한 내용을 바꾸면 이 페이지에
            반영하고 기준일을 갱신합니다. 오류 제보는 아래 문의처로 보내 주세요.
          </li>
        </ol>
        <p className="text-xs text-muted">이 페이지 기준일: {LEGAL_UPDATED_LABEL}</p>
      </LegalSection>

      <LegalSection id="contact" title="운영자 정보와 문의">
        <OperatorInfo />
        <p>
          데이터 오류 제보, 정정 요청, 광고 표시 누락 신고, 제휴 문의: <strong>{SITE.contactEmail}</strong>
        </p>
        <p className="text-xs text-muted">개별 종목·자산에 대한 투자 상담 요청에는 답변드리지 않습니다.</p>
      </LegalSection>

      <LegalLinks current="/about" />
      <RelatedLinks title="시세 바로가기" limit={8} />
    </div>
  );
}
