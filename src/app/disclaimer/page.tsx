import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Toc } from "@/components/ui/Toc";
import { pageMetadata } from "@/lib/seo";
import { DISCLAIMER, SITE } from "@/lib/site";
import { DATA_SOURCES } from "../about/_lib/sources";
import { josa, LegalDraftNote, LegalHeader, LegalLinks, LegalSection, LegalTable, SIMILAR_ADVISORY_PLACEHOLDER } from "../terms/_shared/legal";

export const metadata: Metadata = pageMetadata({
  title: "투자 유의사항·광고 및 제휴 고지",
  description: `${SITE.name}의 투자 유의사항, 시세 데이터 지연·오류 고지, 광고·제휴 표기 방식과 광고·제휴 원칙을 안내합니다. 추세 진단은 참고 자료이며 투자 권유가 아닙니다.`,
  path: "/disclaimer",
  keywords: ["투자 유의사항", "면책 고지", "광고 고지", "제휴 고지", "광고 제휴 원칙"],
});

export default function DisclaimerPage() {
  const name = SITE.name;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Breadcrumbs items={[{ name: "투자 유의사항·광고 고지", href: "/disclaimer" }]} />
      <LegalHeader
        title="투자 유의사항 · 광고 및 제휴 고지"
        lead={`${josa(name, "이/가")} 제공하는 정보의 성격과 한계, 데이터 지연 가능성, 광고·제휴 표기 방식을 안내합니다.`}
      />
      <LegalDraftNote />
      <Toc
        items={[
          { id: "investment", label: "투자 유의사항" },
          { id: "data", label: "데이터 지연·오류" },
          { id: "estimates", label: "추정치" },
          { id: "ads", label: "광고·제휴 고지" },
          { id: "ads-policy", label: "광고·제휴 원칙" },
          { id: "advisory", label: "유사투자자문업 관련" },
        ]}
      />

      <LegalSection id="summary" title="한 줄 요약">
        <p>{DISCLAIMER}</p>
      </LegalSection>

      <LegalSection id="investment" title="1. 투자 유의사항">
        <ol>
          <li>
            {name}(이하 &ldquo;서비스&rdquo;)가 제공하는 시세, 차트, 추세 진단 점수, &lsquo;왜 움직였나&rsquo; 해설, &lsquo;내게 미치는 영향&rsquo;, 과거 유사 국면
            통계, 계산기 결과는 일반에 공개된 정보를 바탕으로 자동 계산·작성된 <strong>참고 자료</strong>입니다.
          </li>
          <li>
            서비스의 어떤 내용도 특정 금융투자상품·가상자산·금 등의 매수, 매도, 보유를 권유하거나 투자 수익을 보장하지 않습니다. &lsquo;상승 우위&rsquo;,
            &lsquo;하락 우위&rsquo; 같은 표현은 과거 가격 데이터에 대한 기술적 상태 진단이며 미래 가격의 예측이나 약속이 아닙니다.
          </li>
          <li>과거 유사 국면 통계는 과거 데이터의 분포일 뿐이며, 비슷한 국면이 같은 결과로 이어진다는 보장이 없습니다. 표본이 적을수록 신뢰도가 낮습니다.</li>
          <li>
            주식·ETF·가상자산·금 투자는 원금 손실이 발생할 수 있고, 그 손실은 투자자 본인에게 귀속됩니다. 특히 가상자산은 가격 변동성이 매우 크고
            예금자보호 대상이 아닙니다.
          </li>
          <li>
            해설 문장은 정해진 규칙에 따라 자동으로 작성됩니다(생성형 AI가 아닌 규칙 기반). 사실관계나 수치에 오류가 있을 수 있으니 중요한 판단 전에는
            원 데이터와 공시·공식 자료를 확인하십시오.
          </li>
          <li>
            서비스는 투자자문업자·투자일임업자·금융회사가 아니며 이용자 개인의 재무 상황에 맞춘 상담을 제공하지 않습니다. 개별 상담이 필요하면
            금융위원회에 등록된 투자자문업자 또는 금융회사를 이용하십시오.
          </li>
          <li>
            김치 프리미엄은 국내 원화 거래소 가격과 해외 가격을 환율로 환산해 비교한 지표입니다. 해외 거래소 이용이나 차익거래를 위한 해외 송금은
            특정금융정보법·외국환거래법 등 위반 소지가 있으며, 서비스는 이를 권유하거나 안내하지 않습니다.
          </li>
          <li>
            서비스 운영자는 <strong>고의 또는 중대한 과실이 없는 한</strong>, 제공 정보를 이용한 투자 결과에 대하여 책임을 지지 않습니다. 투자 판단과
            그 결과의 책임은 이용자 본인에게 있습니다.
          </li>
        </ol>
      </LegalSection>

      <LegalSection id="data" title="2. 데이터 지연·오류 고지">
        <p>
          시세는 데이터 제공처 사정에 따라 지연·누락·오류가 있을 수 있으며 <strong>실시간 체결가가 아닙니다.</strong> 각 시세 옆에 표시된 출처와 기준
          시각(KST)을 확인하시고, 실제 거래 전에는 거래하려는 금융회사·거래소의 가격을 확인하십시오.
        </p>
        <ul>
          <li>대부분의 시세는 서버에서 약 1분 간격으로 다시 가져옵니다. 일부 환율(보조 소스)은 제공처가 하루 1회만 갱신합니다.</li>
          <li>
            제공처 장애나 접속 제한이 있으면 마지막으로 저장된 값(스냅숏)을 대신 보여 주며, 이때 &lsquo;지연 데이터&rsquo; 표시와 저장 시각이 함께
            나타납니다.
          </li>
          <li>오류를 발견하시면 {SITE.contactEmail} 로 알려 주십시오. 확인 후 정정합니다(정정 원칙은 서비스 소개 페이지 참고).</li>
        </ul>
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
        <p className="text-xs text-muted">
          계산 방식과 방법론은 <Link href="/about#methodology">서비스 소개·데이터 출처</Link>에서 자세히 설명합니다.
        </p>
      </LegalSection>

      <LegalSection id="estimates" title="3. 추정치에 관한 안내">
        <ul>
          <li>
            국내 금 1돈(3.75g) 가격은 국제 금 시세와 원/달러 환율로 환산한 <strong>추정치</strong>이며, 금은방의 살 때·팔 때 가격 범위도 통상적인
            부가세·수수료 수준을 가정한 추정입니다. 실제 매장·거래소 가격과 다릅니다.
          </li>
          <li>은행 환전 환율은 기준 환율에 통상적인 스프레드를 적용한 추정이며, 은행·우대율·시점에 따라 다릅니다.</li>
          <li>국내 기업 시가총액은 &lsquo;상장주식수(추정) × 현재가&rsquo;로 계산한 추정치입니다.</li>
          <li>금·은의 시가총액은 지상 재고량 추정치에 현재가를 곱한 값입니다.</li>
        </ul>
        <p>화면에서 &lsquo;추정&rsquo;으로 표시된 숫자는 모두 위와 같은 가정이 들어간 값입니다.</p>
      </LegalSection>

      <LegalSection id="ads" title="4. 광고·제휴 고지">
        <ul>
          <li>
            디스플레이 광고 영역에는 <strong>&lsquo;광고&rsquo;</strong> 표시를 붙입니다. 광고는 시세·차트 등 갱신되는 영역과 분리된 고정 위치에만 두며,
            자동으로 새로 고치지 않습니다.
          </li>
          <li>
            제휴 카드에는 첫 줄에 <strong>&lsquo;광고 · 제휴&rsquo;</strong> 표시와 함께 대가 관계를 구체적으로 적습니다. 정액 광고는 &ldquo;○○의 유료
            광고입니다&rdquo;, 성과형 제휴는 &ldquo;이 링크로 가입·구매가 이뤄지면 {josa(name, "은/는")} ○○(으)로부터 수수료를 받습니다&rdquo;와 같이 표기합니다.
          </li>
          <li>제휴 링크에는 검색엔진용 표시(rel=&quot;sponsored&quot;)를 넣습니다.</li>
          <li>금융회사의 금융상품 광고는 해당 금융회사가 관련 법령에 따라 심의를 거친 소재만 게재하며, 심의필 번호가 있으면 함께 표시합니다.</li>
          <li>광고에 소개된 상품·서비스의 내용과 거래 조건은 해당 광고주가 제공한 것이며, 가입·구매 전에 광고주의 공식 안내를 확인하십시오.</li>
        </ul>
      </LegalSection>

      <LegalSection id="ads-policy" title={`5. ${name} 광고·제휴 원칙`}>
        <ol>
          <li>{name}의 수익원은 디스플레이 광고, 제휴 링크, 정액 광고, 프리미엄 구독(결제 연동 준비 중)입니다.</li>
          <li>광고와 제휴 링크에는 해당 콘텐츠의 제목 또는 첫 부분에 &lsquo;광고&rsquo; 표시와 대가 관계를 구체적으로 적습니다.</li>
          <li>
            시세·추세 진단 점수·해설·유사 국면 통계는 광고주·제휴사와 관계없이 <strong>같은 계산식으로 자동 산출</strong>됩니다. 광고주와 제휴사는 점수,
            순위, 해설 문구에 관여할 수 없습니다.
          </li>
          <li>
            금융정보분석원(FIU)에 신고하지 않은 가상자산사업자(해외 거래소 등)를 소개하거나 링크하지 않습니다. 추천인 코드·가입 안내를 싣지 않으며,
            가상자산 거래소로부터 거래량에 연동된 수수료를 받지 않습니다.
          </li>
          <li>광고·제휴 카드는 중립적인 비교표·순위표 안에 섞지 않고 분리해서 배치합니다.</li>
          <li>
            운영진은 브리핑·알림에서 다룬 개별 종목·가상자산에 대한 이해상충을 줄이기 위한 내부 기준을 두고, 보유 사실이 콘텐츠와 관련될 때는 그 사실을
            밝힙니다. (세부 기준은 서비스 개시 전 확정)
          </li>
          <li>광고 표시가 빠진 콘텐츠를 발견하시면 {SITE.contactEmail} 로 알려 주십시오.</li>
        </ol>
      </LegalSection>

      <LegalSection id="advisory" title="6. 유사투자자문업 관련 안내">
        <p>
          {josa(name, "은/는")} 현재 유사투자자문업 신고 전 단계이며, 이에 따라 <strong>주식·ETF·주가지수에 관한 어떤 정보도 유료로 판매하지 않습니다.</strong> 종목
          추천, 1:1 투자 상담, 유료 단체 대화방, 자금 운용은 제공하지 않습니다.
        </p>
        <p className="num rounded-xl border border-dashed border-line bg-bg px-3 py-2 font-medium text-ink">{SIMILAR_ADVISORY_PLACEHOLDER}</p>
        <p className="text-xs text-muted">
          신고가 완료되면 신고번호와 함께 법령이 정한 고지 문구(유사투자자문업자라는 사실, 개별 투자 상담·자금 운용 불가, 원금 손실 가능성과 손실의 귀속)를
          이 자리와 관련 화면에 게시합니다.
        </p>
      </LegalSection>

      <LegalLinks current="/disclaimer" />
    </div>
  );
}
