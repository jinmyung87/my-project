import type { Metadata } from "next";
import Link from "next/link";
import { AnalogsPanel } from "@/components/premium/AnalogsPanel";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Callout } from "@/components/ui/Callout";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { Faq } from "@/components/ui/Faq";
import { RelatedLinks } from "@/components/ui/RelatedLinks";
import { Section } from "@/components/ui/Section";
import { Toc } from "@/components/ui/Toc";
import type { FaqItem } from "@/lib/analysis/contracts";
import { fmtNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { FREE_WATCHLIST_LIMIT, PLANS, SITE, DEMO_DAYS } from "@/lib/site";
import { josa } from "../terms/_shared/legal";
import { PricingPlans } from "./_components/PricingPlans";

const premium = PLANS.find((p) => p.id === "premium");
const pro = PLANS.find((p) => p.id === "pro");
const won = (n: number | undefined) => (n === undefined ? "—" : `${fmtNum(n)}원`);

/** The sentence required by the compliance rules (유사투자자문업 신고 전). */
const NOT_OFFERED = "주식·ETF 관련 유료 분석, 종목 추천, 1:1 상담, 유료 단톡방은 제공하지 않습니다.";

export const metadata: Metadata = pageMetadata({
  title: "프리미엄 멤버십 — 요금과 포함 기능",
  description: `${SITE.name} 프리미엄 멤버십 안내. 프리미엄 월 ${won(premium?.priceMonthly)}·연 ${won(premium?.priceYearly)}, 프로 월 ${won(pro?.priceMonthly)}·연 ${won(pro?.priceYearly)}(부가세 포함). 결제 연동 준비 중이며 지금은 ${DEMO_DAYS}일 무료 데모로 체험할 수 있습니다. 투자 자문이 아닙니다.`,
  path: "/premium",
  keywords: ["프리미엄 멤버십", "유사 국면 통계", "시세 알림", "광고 제거", "구독 해지", "환불"],
});

type Status = "now" | "soon";
interface CompareRow {
  feature: string;
  note?: string;
  free: string;
  premium: string;
  pro: string;
  status?: Status;
}

const NONE = "—";
const COMPARE: CompareRow[] = [
  { feature: "금·환율·코인·주식 시세", note: "약 1분 주기 갱신, 일부 환율은 하루 단위", free: "포함", premium: "포함", pro: "포함", status: "now" },
  { feature: "추세 진단 점수 · 3줄 요약 · 영향 카드", free: "포함", premium: "포함", pro: "포함", status: "now" },
  { feature: "주식·지수의 52주 위치·추세·변동성 정보", note: "주식·ETF·지수 정보는 유료로 잠그지 않습니다", free: "포함", premium: "포함", pro: "포함", status: "now" },
  { feature: "환전·금·김치 프리미엄 계산기", free: "포함", premium: "포함", pro: "포함", status: "now" },
  { feature: "관심자산", free: `${FREE_WATCHLIST_LIMIT}개`, premium: "무제한", pro: "무제한", status: "now" },
  { feature: "광고·제휴 영역 제거", free: NONE, premium: "포함", pro: "포함", status: "now" },
  { feature: "코인·환율·금 유사 국면 통계", note: "비트코인 · 금 · 원/달러 환율, 최근 약 10년 데이터", free: NONE, premium: "포함", pro: "포함", status: "now" },
  { feature: "가격·김치 프리미엄·공포탐욕 지수 알림", free: NONE, premium: "포함", pro: "무제한 · 우선 발송", status: "soon" },
  { feature: "코인·환율·금 데이터 리포트", note: "이동평균·52주 범위와 지표 상태 정리 (목표가·예측 아님)", free: NONE, premium: "포함", pro: "포함", status: "soon" },
  { feature: "매일 아침 브리핑 이메일", note: "코인 · 환율 · 금 (주식 해설은 무료 브리핑에만)", free: NONE, premium: "포함", pro: "포함", status: "soon" },
  { feature: "지표·시세 데이터 CSV 다운로드", free: NONE, premium: NONE, pro: "포함", status: "soon" },
  { feature: "블로그·카페용 시세 위젯", free: NONE, premium: NONE, pro: "포함", status: "soon" },
  { feature: "종목 추천 · 1:1 투자 상담 · 유료 단톡방", note: "어느 플랜에서도 제공하지 않습니다", free: "제공 안 함", premium: "제공 안 함", pro: "제공 안 함" },
];

const EXAMPLES: Array<{ title: string; status: Status; body: string; points: string[] }> = [
  {
    title: "코인·환율·금 유사 국면 통계",
    status: "now",
    body: "지금과 이동평균 위치·RSI·변동성이 비슷했던 과거의 날들을 찾아, 그 뒤 5·20·60일 동안 가격이 어떻게 움직였는지 분포로 보여 줍니다.",
    points: ["표본 수, 평균·중앙값, 오른 비율, 하위 10%~상위 10% 범위", "전체 기간 평균과 나란히 비교", "대상: 비트코인 · 금 · 원/달러 환율"],
  },
  {
    title: "조건 알림",
    status: "soon",
    body: "직접 정한 조건에 도달하면 알려 주는 기능입니다. 조건은 이용자가 설정하며, 서비스가 매매 시점을 추천하지 않습니다.",
    points: ["가격이 설정한 값에 도달했을 때", "김치 프리미엄이 설정한 범위를 벗어났을 때", "공포·탐욕 지수 구간이 바뀌었을 때"],
  },
  {
    title: "데이터 리포트",
    status: "soon",
    body: "코인·환율·금의 이동평균과 52주 고점·저점, 지표 상태를 한 장에 정리한 자료입니다. 규칙 기반으로 자동 작성되며 목표가나 예측을 담지 않습니다.",
    points: ["현재가와 이동평균·52주 고점·저점 사이의 거리", "지표별 상태와 최근 변화", "대상: 코인 · 환율 · 금 (주식·지수 제외)"],
  },
];

const STEPS: Array<{ name: string; status: string; desc: string }> = [
  { name: "무료 (가입 없음)", status: "이용 가능", desc: `모든 시세, 추세 진단, 영향 카드, 계산기, 관심자산 ${FREE_WATCHLIST_LIMIT}개` },
  { name: "무료 회원 (알림·브리핑 이메일)", status: "준비 중", desc: "이메일로 가입해 기본 알림과 아침 브리핑을 받는 단계입니다. 아직 제공되지 않습니다." },
  { name: "프리미엄 · 프로", status: `결제 준비 중 · ${DEMO_DAYS}일 데모 가능`, desc: "유사 국면 통계, 관심자산 무제한, 광고 제거와 준비 중인 알림·리포트·데이터 도구" },
];

function buildFaq(): FaqItem[] {
  const name = SITE.name;
  return [
    {
      q: "지금 결제할 수 있나요?",
      a: `아직 결제할 수 없습니다. 결제 연동을 준비하고 있으며, 지금은 ${DEMO_DAYS}일 무료 데모로 프리미엄 화면을 체험할 수 있습니다.\n데모는 결제 정보를 받지 않고, 기간이 끝나면 자동으로 무료 플랜으로 돌아갑니다. 유료로 자동 전환되지 않습니다.`,
    },
    {
      q: "해지는 어떻게 하나요?",
      a: "(예정 정책) 결제가 시작되면 [내 정보 > 구독 관리]에서 언제든 즉시 해지할 수 있게 제공합니다. 전화·상담·설문 없이 가입과 같은 수준의 절차로 해지합니다.\n해지 방법은 두 가지입니다. 일반 해지는 다음 결제일부터 결제가 멈추고 남은 기간은 그대로 이용합니다. 중도 해지는 즉시 이용을 끝내고 남은 기간 요금을 아래 환불 기준에 따라 돌려받습니다.",
    },
    {
      q: "환불과 청약철회 기준은 어떻게 되나요?",
      a: "(초안 — 법률 검토 후 확정) 결제 후 7일 이내이고 유료 전용 기능을 이용하지 않았다면 전액 환불합니다.\n이용한 뒤 중도 해지하면 이용한 기간의 요금(일할 계산)과 남은 기간 요금의 10%를 뺀 금액을 환불합니다. 연간 결제도 같은 방식으로 계산합니다.\n환불은 의사를 확인한 날부터 3영업일 이내에 결제한 수단으로 처리합니다. 자세한 내용은 이용약관의 해지·환불 조항을 확인하세요.",
    },
    {
      q: "무료 체험이 끝나면 자동으로 결제되나요?",
      a: `아니요. 현재 데모는 결제 수단을 등록하지 않으므로 자동 결제가 일어날 수 없습니다.\n앞으로 무료 체험이 유료로 전환되거나 요금이 오르는 경우에는 전환일(인상일) 30일 전부터 알리고, 명시적으로 동의한 경우에만 결제합니다. 동의하지 않으면 결제되지 않습니다.`,
    },
    {
      q: "정기결제 금액과 갱신 주기는 어떻게 되나요?",
      a: `프리미엄은 월 ${won(premium?.priceMonthly)} 또는 연 ${won(premium?.priceYearly)}, 프로는 월 ${won(pro?.priceMonthly)} 또는 연 ${won(pro?.priceYearly)}이며 모두 부가세 포함 총액입니다.\n월간은 매월, 연간은 매년 같은 금액으로 자동 갱신됩니다. 연간 결제는 갱신 7일 전에 금액·결제일·해지 방법을 이메일로 안내할 예정입니다.`,
    },
    {
      q: "프리미엄은 투자 자문인가요? 종목을 추천해 주나요?",
      a: `아닙니다. ${josa(name, "은/는")} 투자자문업자가 아니며 프리미엄은 데이터·통계·알림 도구입니다. 매수·매도 추천, 목표가, 수익 보장을 제공하지 않습니다.\n${NOT_OFFERED}\n과거 유사 국면 통계는 과거 데이터의 분포일 뿐 미래 수익을 보장하지 않습니다.`,
    },
    {
      q: "주식 관련 프리미엄 기능은 없나요?",
      a: "없습니다. 주식·ETF·주가지수에 관한 정보(52주 위치, 추세 진단, 변동성 등)는 모두 무료로 제공하며 유료로 잠그지 않습니다. 유료 기능은 도구(광고 제거, 관심자산 무제한, 알림 — 준비 중)와 코인·환율·금의 유사 국면 통계입니다.",
    },
    {
      q: "결제 수단은 무엇을 지원하나요?",
      a: "(예정) 신용·체크카드와 간편결제를 검토하고 있으며, 결제대행사 연동이 끝나면 지원 수단을 이 페이지에 안내합니다. 유료 결제는 만 19세 이상만 할 수 있습니다.",
    },
    {
      q: "준비 중인 기능은 언제 제공되나요?",
      a: "알림, 데이터 리포트, 브리핑 이메일, CSV 다운로드, 위젯은 아직 제공되지 않으며 제공 시점을 약속드리지 않습니다. 결제를 시작할 때는 그 시점에 실제로 제공되는 기능만 요금 안내에 표시합니다.",
    },
  ];
}

function StatusBadge({ status }: { status?: Status }) {
  if (!status) return null;
  return status === "now" ? <Badge variant="positive">데모 제공 중</Badge> : <Badge variant="neutral">준비 중</Badge>;
}

export default function PremiumPage() {
  const name = SITE.name;
  return (
    <div className="space-y-6 sm:space-y-8">
      <Breadcrumbs items={[{ name: "프리미엄 멤버십", href: "/premium" }]} />
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">프리미엄 멤버십</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-sub">
          시세와 추세 진단은 계속 무료입니다. 프리미엄은 그 위에 과거 유사 국면 통계, 관심자산 무제한, 광고 제거 같은 도구를 더합니다.{" "}
          {josa(name, "은/는")} 투자 자문이 아닌 데이터·통계 서비스입니다.
        </p>
      </header>

      <Callout tone="info" title={`결제 연동 준비 중 — 지금은 ${DEMO_DAYS}일 무료 데모로 체험`}>
        아직 결제를 받지 않습니다. 데모는 결제 정보 없이 시작하고, 기간이 끝나면 자동으로 무료 플랜으로 돌아갑니다(유료 자동 전환 없음). 아래 가격은 결제
        개시 시 적용할 예정 요금입니다.
      </Callout>

      <Toc
        items={[
          { id: "plans", label: "요금" },
          { id: "terms-summary", label: "결제·해지 조건" },
          { id: "examples", label: "프리미엄 화면 예시" },
          { id: "compare", label: "기능 비교" },
          { id: "faq", label: "자주 묻는 질문" },
        ]}
      />

      <Section id="plans" title="요금제" subtitle="월간·연간 중 원하는 결제 주기를 선택해 비교해 보세요.">
        <PricingPlans />
      </Section>

      <Section id="terms-summary" title="결제·해지·환불 조건 (예정)">
        <div className="card">
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6 text-sub">
            <li>
              <strong className="text-ink">결제 금액</strong>:{" "}
              <span className="num">
                프리미엄 월 {won(premium?.priceMonthly)} / 연 {won(premium?.priceYearly)}, 프로 월 {won(pro?.priceMonthly)} / 연 {won(pro?.priceYearly)}
              </span>{" "}
              — 모두 부가세 포함 총액이며 결제 단계에서 추가되는 금액이 없습니다.
            </li>
            <li>
              <strong className="text-ink">갱신 주기</strong>: 월간은 매월, 연간은 매년 결제일에 같은 금액으로 자동 결제됩니다.
            </li>
            <li>
              <strong className="text-ink">해지</strong>: 언제든 해지할 수 있고 중도 해지도 가능합니다. 일반 해지는 결제한 기간이 끝날 때까지 이용하고, 중도
              해지는 남은 기간 요금을 환불 기준에 따라 돌려받습니다.
            </li>
            <li>
              <strong className="text-ink">환불</strong>: 결제 후 7일 이내이고 유료 기능을 이용하지 않았다면 전액 환불. 이용 후 중도 해지하면 이용 기간
              요금과 남은 기간 요금의 10%를 뺀 금액을 환불합니다. (초안 — 법률 검토 후 확정)
            </li>
            <li>
              <strong className="text-ink">무료 체험·가격 변경</strong>: 무료 체험에서 유료로 넘어가거나 가격이 오를 때는 30일 전에 알리고 명시적 동의를
              받습니다. 현재 데모는 유료로 자동 전환되지 않습니다.
            </li>
            <li>
              <strong className="text-ink">서비스의 성격</strong>: 프리미엄은 데이터·통계·알림 도구이며 투자 자문이 아닙니다. {NOT_OFFERED}
            </li>
          </ul>
          <p className="mt-3 text-xs text-muted">
            전체 조항은{" "}
            <Link href="/terms#paid" className="link">
              이용약관의 유료 서비스
            </Link>
            {" · "}
            <Link href="/terms#refund" className="link">
              해지·환불
            </Link>{" "}
            조항에서 확인할 수 있습니다.
          </p>
        </div>
      </Section>

      <Section id="steps" title="이용 단계" subtitle="필요한 만큼만 쓰면 됩니다. 무료로 계속 이용해도 시세와 추세 진단은 그대로입니다.">
        <ol className="grid gap-3 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.name} className="card">
              <p className="num text-xs font-semibold text-muted">{i + 1}단계</p>
              <p className="mt-1 font-bold text-ink">{s.name}</p>
              <p className="mt-1">
                <Badge variant={s.status === "이용 가능" ? "positive" : "neutral"}>{s.status}</Badge>
              </p>
              <p className="mt-2 text-sm leading-6 text-sub">{s.desc}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="examples" title="프리미엄에서 보는 화면" subtitle="수익률을 약속하는 기능이 아니라, 판단에 참고할 데이터를 더 깊이 보여 주는 기능입니다.">
        <ul className="grid gap-3 lg:grid-cols-3">
          {EXAMPLES.map((e) => (
            <li key={e.title} className="card">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-ink">{e.title}</h3>
                <StatusBadge status={e.status} />
              </div>
              <p className="mt-2 text-sm leading-6 text-sub">{e.body}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] leading-6 text-sub">
                {e.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <div className="mt-4 space-y-2">
          <p className="text-sm text-sub">
            아래는 실제 비트코인 데이터로 계산되는 유사 국면 통계입니다. 데모를 시작하면 바로 볼 수 있습니다.{" "}
            <Link href="/gold" className="link">
              금시세
            </Link>
            ,{" "}
            <Link href="/exchange/usd" className="link">
              달러 환율
            </Link>
            도 같은 방식으로 계산합니다.
          </p>
          <AnalogsPanel asset="btc" assetName="비트코인" id="analogs-example" />
        </div>
      </Section>

      <Section id="compare" title="무료 · 프리미엄 · 프로 기능 비교">
        <div className="card">
          <div className="table-scroll">
            <table className="data-table min-w-[640px]">
              <caption className="sr-only">플랜별 기능 비교</caption>
              <thead>
                <tr>
                  <th scope="col">기능</th>
                  {PLANS.map((p) => (
                    <th key={p.id} scope="col">
                      {p.name}
                    </th>
                  ))}
                  <th scope="col">제공 상태</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row" className="!text-sm !font-medium !text-ink">
                    요금 (부가세 포함)
                  </th>
                  {PLANS.map((p) => (
                    <td key={p.id} className="num !whitespace-normal text-[13px] text-sub">
                      {p.priceMonthly === 0 ? "0원" : `월 ${won(p.priceMonthly)} / 연 ${won(p.priceYearly)}`}
                    </td>
                  ))}
                  <td className="text-[13px] text-muted">결제 준비 중</td>
                </tr>
                {COMPARE.map((r) => (
                  <tr key={r.feature}>
                    <th scope="row" className="!text-sm !font-medium !whitespace-normal !text-ink">
                      {r.feature}
                      {r.note && <span className="block text-[11px] font-normal text-muted">{r.note}</span>}
                    </th>
                    {[r.free, r.premium, r.pro].map((v, i) => (
                      <td key={i} className={`num text-[13px] ${v === NONE ? "text-muted" : "text-sub"}`}>
                        {v === NONE ? (
                          <>
                            <span aria-hidden="true">—</span>
                            <span className="sr-only">미포함</span>
                          </>
                        ) : (
                          v
                        )}
                      </td>
                    ))}
                    <td>
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs leading-5 text-muted">
            &lsquo;준비 중&rsquo; 기능은 아직 제공되지 않으며 제공 시점을 약속하지 않습니다. &lsquo;데모 제공 중&rsquo; 기능은 {DEMO_DAYS}일 데모에서 바로
            확인할 수 있습니다.
          </p>
        </div>
      </Section>

      <Faq items={buildFaq()} />

      <Callout tone="warn" title="투자 자문이 아닙니다">
        {NOT_OFFERED} 통계와 추세 진단은 과거 데이터에 대한 설명이며 수익을 보장하지 않습니다.{" "}
        <Link href="/disclaimer" className="underline underline-offset-2">
          투자 유의사항 전문
        </Link>
      </Callout>

      <RelatedLinks current="/premium" extra={[{ href: "/about", label: "데이터 출처와 계산 방법", desc: "추세 점수·유사 국면 통계의 산출 방식" }]} limit={8} />
      <Disclaimer />
    </div>
  );
}
