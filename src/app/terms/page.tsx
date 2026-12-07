import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Toc } from "@/components/ui/Toc";
import { fmtNum } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { PLANS, SITE } from "@/lib/site";
import { EFFECTIVE_DATE_PLACEHOLDER, josa, LegalDraftNote, LegalHeader, LegalLinks, LegalSection, LegalTable, OperatorInfo } from "./_shared/legal";

export const metadata: Metadata = pageMetadata({
  title: "이용약관",
  description: `${SITE.name} 이용약관(초안). 서비스의 성격(정보 제공, 투자 자문 아님), 유료 서비스의 요금·자동 갱신·해지·청약철회·환불 정책, 금지 행위, 책임 제한을 안내합니다.`,
  path: "/terms",
  keywords: ["이용약관", "환불 정책", "청약철회", "구독 해지"],
});

export default function TermsPage() {
  const name = SITE.name;
  const paid = PLANS.filter((p) => p.priceMonthly > 0);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Breadcrumbs items={[{ name: "이용약관", href: "/terms" }]} />
      <LegalHeader title="이용약관" lead={`${name} 서비스 이용 조건과 유료 서비스(준비 중)의 결제·해지·환불 정책 초안입니다.`} />
      <LegalDraftNote>
        이 약관은 초안입니다. 유료 결제는 아직 제공되지 않으며, 결제·환불 조항은 결제 연동과 법률 검토를 거쳐 확정된 뒤 시행됩니다.
      </LegalDraftNote>
      <Toc
        items={[
          { id: "nature", label: "서비스의 성격" },
          { id: "paid", label: "유료 서비스" },
          { id: "refund", label: "해지·환불" },
          { id: "notice", label: "알림·광고성 정보" },
          { id: "prohibited", label: "금지 행위" },
          { id: "liability", label: "책임 제한" },
        ]}
      />

      <LegalSection id="purpose" title="제1조 (목적과 정의)">
        <p>
          이 약관은 {SITE.company.name}(이하 &ldquo;회사&rdquo;)가 운영하는 {name}(이하 &ldquo;서비스&rdquo;)의 이용 조건과 절차, 회사와 이용자의 권리·의무를
          정합니다.
        </p>
        <ul>
          <li>&ldquo;이용자&rdquo;란 서비스에 접속해 이 약관에 따라 서비스를 이용하는 사람을 말합니다.</li>
          <li>&ldquo;유료 서비스&rdquo;란 회사가 유료로 제공하는 멤버십(프리미엄·프로)과 그에 포함된 기능을 말합니다.</li>
          <li>&ldquo;데모&rdquo;란 결제 없이 유료 기능을 일정 기간 체험하는 기능을 말합니다.</li>
        </ul>
      </LegalSection>

      <LegalSection id="changes" title="제2조 (약관의 게시와 변경)">
        <ol>
          <li>회사는 이 약관을 서비스 화면에 게시합니다.</li>
          <li>
            약관을 변경할 때는 적용일과 변경 사유를 적용일 7일 전부터 공지합니다. 이용자에게 불리하거나 중요한 변경은 <strong>30일 전</strong>부터
            공지하고, 연락처를 제공한 이용자에게는 이메일 등으로 따로 알립니다.
          </li>
          <li>변경에 동의하지 않는 이용자는 이용을 중단하고 유료 서비스를 해지할 수 있습니다.</li>
        </ol>
      </LegalSection>

      <LegalSection id="nature" title="제3조 (서비스의 성격)">
        <ol>
          <li>
            서비스는 공개 데이터를 가공한 시세, 추세 진단, 통계, 계산 도구를 제공하는 <strong>정보 제공 서비스</strong>입니다. 투자자문·투자일임·매매
            중개가 아니며, 회사는 투자자문업자·금융회사가 아닙니다.
          </li>
          <li>서비스의 어떤 내용도 특정 자산의 매수·매도·보유를 권유하거나 수익을 보장하지 않습니다.</li>
          <li>회사는 종목 추천, 1:1 투자 상담, 유료 단체 대화방, 자금 운용을 제공하지 않습니다.</li>
          <li>주식·ETF·주가지수에 관한 정보는 유료로 판매하지 않습니다.</li>
          <li>
            자세한 내용은 <Link href="/disclaimer">투자 유의사항·광고 고지</Link>를 따릅니다.
          </li>
        </ol>
      </LegalSection>

      <LegalSection id="account" title="제4조 (회원 가입과 탈퇴)">
        <ol>
          <li>현재 서비스는 가입 없이 이용할 수 있습니다. 관심자산과 데모 상태는 이용자의 브라우저에만 저장됩니다.</li>
          <li>회원 가입 기능(무료 회원 — 알림·브리핑 이메일)은 준비 중이며, 제공 시점에 이 조항을 보완합니다.</li>
          <li>
            회원 탈퇴와 유료 서비스 해지는 <strong>가입·결제와 같은 경로에서 같은 수준의 절차</strong>로 할 수 있게 제공합니다. 탈퇴·해지를 위해 전화나
            상담을 요구하거나 설문을 강제하지 않습니다.
          </li>
        </ol>
      </LegalSection>

      <LegalSection id="paid" title="제5조 (유료 서비스: 요금·결제·자동 갱신)">
        <p>
          <strong>유료 결제는 아직 제공되지 않습니다(결제 연동 준비 중).</strong> 아래는 결제 개시 시 적용할 정책 초안입니다.
        </p>
        <LegalTable
          caption="유료 멤버십 요금"
          head={["멤버십", "월간 결제", "연간 결제", "갱신 주기"]}
          rows={paid.map((p) => [
            <span key="n" className="font-medium text-ink">
              {p.name}
            </span>,
            <span key="m" className="num">
              월 {fmtNum(p.priceMonthly)}원 (부가세 포함)
            </span>,
            <span key="y" className="num">
              {p.priceYearly ? `연 ${fmtNum(p.priceYearly)}원 (부가세 포함)` : "—"}
            </span>,
            "월간은 매월, 연간은 매년 결제일에 같은 금액으로 자동 결제",
          ])}
        />
        <ol>
          <li>표시 가격은 부가가치세를 포함한 총액이며, 결제 단계에서 추가되는 금액은 없습니다.</li>
          <li>정기결제는 이용자가 해지하기 전까지 위 주기로 자동 갱신됩니다. 결제 화면에서 결제 금액, 다음 결제일, 해지 방법을 결제 버튼 바로 위에 안내합니다.</li>
          <li>연간 결제는 갱신 7일 전에 금액·결제일·해지 방법을 이메일로 안내합니다.</li>
          <li>
            <strong>요금 인상 또는 무료에서 유료로의 전환</strong>은 전환일(인상일) 30일 전부터 알리고, 이용자의 <strong>명시적 동의</strong>를 받은 경우에만
            적용합니다. 동의하지 않으면 유료 전환·인상 없이 종료되거나 기존 조건이 끝나는 시점에 해지됩니다.
          </li>
          <li>
            데모(무료 체험)는 결제 수단을 받지 않으며, <strong>기간이 끝나면 자동으로 무료 플랜으로 돌아갑니다.</strong> 유료로 자동 전환되지 않습니다.
          </li>
          <li>유료 서비스는 만 19세 이상만 결제할 수 있습니다.</li>
        </ol>
      </LegalSection>

      <LegalSection id="refund" title="제6조 (해지·청약철회·환불)">
        <p>아래 내용은 전자상거래법과 소비자분쟁해결기준을 참고한 정책 초안이며 법률 검토 후 확정합니다.</p>
        <ol>
          <li>
            <strong>언제든 해지할 수 있습니다.</strong> 해지는 [내 정보 &gt; 구독 관리]에서 즉시 할 수 있게 제공할 예정이며, 해지 방법은 두 가지입니다.
            <ul>
              <li>
                <strong>일반 해지</strong>: 다음 결제일부터 결제가 중단되고, 이미 결제한 기간이 끝날 때까지 유료 기능을 이용합니다.
              </li>
              <li>
                <strong>중도 해지</strong>: 즉시 이용을 끝내고, 이용한 기간의 요금(일할 계산)과 남은 기간 요금의 10%를 뺀 금액을 환불받습니다. 연간 결제도
                같은 방식(연간 요금 기준 일할 계산)으로 계산합니다.
              </li>
            </ul>
          </li>
          <li>
            <strong>청약철회</strong>: 결제 후 7일 이내이고 유료 전용 기능을 이용하지 않았다면 전액 환불합니다. 유료 기능을 이용한 뒤에는 위 중도 해지 기준을
            적용합니다.
          </li>
          <li>회사의 책임 있는 사유로 서비스를 이용하지 못한 경우에는 이용하지 못한 기간의 요금을 환불하며, 관련 법령과 소비자분쟁해결기준을 따릅니다.</li>
          <li>환불은 청약철회·해지 의사를 확인한 날부터 3영업일 이내에 결제한 수단으로 처리합니다.</li>
          <li>해지·환불 문의: {SITE.contactEmail}</li>
        </ol>
      </LegalSection>

      <LegalSection id="notice" title="제7조 (브리핑·알림과 광고성 정보)">
        <ol>
          <li>이용자가 신청한 시장 브리핑·가격 알림은 신청한 내용을 보내는 정보성 메시지입니다. 메일의 수신 거부 링크나 문의 메일로 언제든 중단할 수 있습니다.</li>
          <li>
            할인·이벤트·제휴사 광고 등 <strong>광고성 정보</strong>는 별도의 수신 동의를 받은 이용자에게만 보내며, 제목에 &lsquo;(광고)&rsquo;를 표시하고
            수신 거부 방법을 함께 안내합니다.
          </li>
          <li>오후 9시부터 다음 날 오전 8시까지의 광고성 알림은 야간 수신에 따로 동의한 이용자에게만 보냅니다.</li>
          <li>광고성 정보 수신 동의는 2년마다 동의 사실을 다시 안내해 확인합니다.</li>
        </ol>
      </LegalSection>

      <LegalSection id="prohibited" title="제8조 (금지 행위)">
        <ul>
          <li>자동화된 수단으로 서비스의 데이터를 무단 수집(크롤링)하거나 대량으로 내려받는 행위</li>
          <li>서비스의 시세·지표·통계를 재배포하거나 상업적으로 이용하는 행위 (원천 데이터에는 각 제공처의 이용 조건이 적용됩니다)</li>
          <li>유료 계정이나 데모 상태를 다른 사람과 공유하거나 우회하는 행위</li>
          <li>서비스 운영을 방해하거나 보안을 침해하는 행위, 법령에 위반되는 행위</li>
        </ul>
      </LegalSection>

      <LegalSection id="ip" title="제9조 (지식재산권)">
        <p>
          서비스가 자체 산출한 지표(추세 진단 점수 등), 해설 문장, 화면 구성에 대한 권리는 회사에 있습니다. 원천 시세 데이터에 대한 권리는 각 데이터
          제공처에 있으며, 출처는 <Link href="/about#data-sources">서비스 소개·데이터 출처</Link>에 표시합니다.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="제10조 (책임의 제한)">
        <ol>
          <li>
            회사는 <strong>회사의 고의 또는 중대한 과실이 없는 한</strong>, 서비스가 제공한 정보를 이용한 투자 결과나 데이터 제공처의 지연·오류로 생긴
            손해에 대하여 책임을 지지 않습니다.
          </li>
          <li>천재지변, 데이터 제공처·통신사업자의 장애 등 회사가 통제할 수 없는 사유로 서비스를 제공하지 못한 경우 회사의 책임은 관련 법령이 허용하는 범위에서 제한됩니다.</li>
          <li>이 조항은 관련 법령상 소비자에게 보장되는 권리를 제한하지 않습니다.</li>
        </ol>
      </LegalSection>

      <LegalSection id="service-change" title="제11조 (서비스의 변경·중단)">
        <p>
          회사는 데이터 제공처의 정책 변경, 설비 점검 등 운영상 필요가 있을 때 서비스의 전부 또는 일부를 변경하거나 중단할 수 있으며, 미리 공지합니다.
          유료 서비스가 중단되어 이용하지 못한 기간이 생기면 제6조에 따라 환불합니다.
        </p>
      </LegalSection>

      <LegalSection id="dispute" title="제12조 (분쟁 해결과 관할)">
        <p>
          이 약관은 대한민국 법률에 따라 해석합니다. 서비스 이용과 관련한 분쟁은 먼저 {SITE.contactEmail} 로 접수해 협의하며, 소송이 필요한 경우 관할은
          민사소송법 등 관련 법령에 따릅니다. 이용자는 한국소비자원, 전자거래분쟁조정위원회 등에 분쟁 조정을 신청할 수 있습니다.
        </p>
      </LegalSection>

      <LegalSection id="operator" title="사업자 정보 · 부칙">
        <OperatorInfo />
        <p className="num">{EFFECTIVE_DATE_PLACEHOLDER}</p>
        <p className="text-xs text-muted">{josa(name, "은/는")} 사업자 정보와 시행일이 확정되면 이 자리에 기재합니다.</p>
      </LegalSection>

      <LegalLinks current="/terms" />
    </div>
  );
}
