import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Toc } from "@/components/ui/Toc";
import { pageMetadata } from "@/lib/seo";
import { SITE } from "@/lib/site";
import { EFFECTIVE_DATE_PLACEHOLDER, josa, LegalDraftNote, LegalHeader, LegalLinks, LegalSection, LegalTable, OperatorInfo } from "../terms/_shared/legal";

export const metadata: Metadata = pageMetadata({
  title: "개인정보처리방침",
  description: `${SITE.name} 개인정보처리방침(초안). 수집 항목(이메일, 웹 푸시 구독 정보, 쿠키·로컬 저장소, 접속 로그), 이용 목적, 보유 기간, 처리 위탁, 파기, 정보주체의 권리, 광고·분석 쿠키 거부 방법을 안내합니다.`,
  path: "/privacy",
  keywords: ["개인정보처리방침", "쿠키 안내", "광고 쿠키 거부", "뉴스레터 수신 동의"],
});

/** Operator-specific values that are not known yet — rendered visibly as placeholders. */
const TBD = {
  officer: "[개인정보 보호책임자 성명·직책: 지정 후 기재]",
  host: "[호스팅 업체명·이전 국가: 확정 후 기재]",
  mailer: "[이메일 발송 대행 업체명: 계약 후 기재]",
  pg: "[결제대행사(PG) 업체명: 계약 후 기재]",
  logRetention: "[접속 로그 보관 기간: 호스팅 설정 확인 후 기재]",
};

export default function PrivacyPage() {
  const name = SITE.name;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Breadcrumbs items={[{ name: "개인정보처리방침", href: "/privacy" }]} />
      <LegalHeader
        title="개인정보처리방침"
        lead={`${josa(name, "은/는")} 서비스 제공에 필요한 최소한의 개인정보만 처리합니다. 어떤 정보를 왜, 얼마 동안 처리하는지 안내합니다.`}
      />
      <LegalDraftNote>
        이 방침은 초안입니다. 위탁 업체명, 보호책임자, 시행일 등 대괄호([ ])로 표시된 항목은 확정 후 기재하며, 법률 검토 후 내용이 바뀔 수 있습니다.
      </LegalDraftNote>
      <Toc
        items={[
          { id: "items", label: "처리 항목·목적" },
          { id: "retention", label: "보유 기간·파기" },
          { id: "outsourcing", label: "제공·위탁" },
          { id: "rights", label: "정보주체 권리" },
          { id: "cookies", label: "쿠키·광고" },
          { id: "marketing", label: "광고성 정보" },
          { id: "officer", label: "보호책임자" },
        ]}
      />

      <LegalSection id="items" title="1. 처리하는 개인정보 항목과 목적">
        <LegalTable
          caption="개인정보 처리 항목과 목적"
          head={["구분", "항목", "목적", "처리 근거"]}
          rows={[
            [
              <strong key="k">시장 브리핑 신청</strong>,
              "이메일 주소, 신청 경로(페이지), 신청 일시, 광고성 정보 수신 동의 여부와 동의 일시",
              "브리핑 이메일 발송, 수신 동의 내역 관리",
              "이용자의 동의",
            ],
            [
              <strong key="k">브라우저 저장 정보</strong>,
              "관심자산 목록, 데모(체험) 상태와 만료 시각 — 이용자 기기의 로컬 저장소와 쿠키(st_premium)에 저장",
              "관심자산 표시, 데모 기간 중 유료 기능 표시",
              "서비스 제공에 필요 (이메일 등 식별 정보와 연결하지 않음)",
            ],
            [
              <strong key="k">자동 수집 정보</strong>,
              "IP 주소, 접속 일시, 브라우저·기기 정보, 방문 페이지, 쿠키·광고 식별자",
              "서비스 운영·보안, 접속 통계 분석, 광고 게재",
              "서비스 제공에 필요 / 분석·광고 쿠키는 5번 항목 참고",
            ],
            [
              <strong key="k">유료 결제 (예정)</strong>,
              "결제 식별자, 결제 일시·금액, 환불 내역 — 카드번호 등 결제 수단 정보는 결제대행사가 처리하며 서비스에 저장하지 않을 예정",
              "유료 서비스 제공, 결제·환불 처리",
              "계약의 이행 (결제 연동 시 이 방침을 개정해 고지)",
            ],
            [
              <strong key="k">웹 푸시 알림 (선택)</strong>,
              "브라우저 푸시 구독 정보(푸시 서비스가 발급한 수신 주소와 암호화 키), 이용자가 정한 알림 조건과 알림 발송 상태, 등록·갱신·마지막 발송 일시 — 이름·이메일·전화번호 등 개인을 식별하는 정보는 받지 않음",
              "'브라우저를 닫아도 받기'를 켠 이용자에게 조건이 맞을 때 알림 발송",
              "이용자의 요청(설정을 켤 때) — 끄면 즉시 삭제",
            ],
            [
              <strong key="k">회원 가입 (예정)</strong>,
              "이메일 또는 간편 로그인 식별자",
              "회원 식별",
              "계약의 이행·동의 (기능 제공 시 이 방침을 개정해 고지)",
            ],
          ]}
        />
        <ul>
          <li>브리핑 신청 시 이메일 수집·이용 동의는 필수이며, 동의하지 않으면 브리핑 이메일을 받을 수 없습니다. 그 밖의 서비스는 그대로 이용할 수 있습니다.</li>
          <li>이메일 저장 기능이 연결되지 않은 시범 운영 기간에는 신청 화면에 &lsquo;이메일이 저장되지 않았습니다&rsquo;라고 안내하며 실제로 저장하지 않습니다.</li>
          <li>만 14세 미만 아동의 개인정보는 수집하지 않습니다.</li>
          <li>주민등록번호, 계좌번호, 투자 내역 등 민감하거나 불필요한 정보는 수집하지 않습니다.</li>
        </ul>
      </LegalSection>

      <LegalSection id="retention" title="2. 보유 기간과 파기">
        <ul>
          <li>
            <strong>브리핑 신청 이메일</strong>: 수신 거부(구독 해지) 시까지 보유하고, 해지하면 지체 없이 파기합니다. 광고성 정보 수신 동의 내역은 동의 사실
            확인을 위해 필요한 기간 동안 보관할 수 있습니다.
          </li>
          <li>
            <strong>브라우저 저장 정보</strong>: 이용자 기기에만 있으며 서버에 보관하지 않습니다(데모 쿠키는 브라우저가 요청과 함께 보내며, 유료 기능 표시 여부를 확인하는 데만 쓰고 저장하지 않습니다).
            데모 상태는 7일 뒤 자동 만료되고, 브라우저의 사이트 데이터 삭제로 언제든 지울 수 있습니다.
          </li>
          <li>
            <strong>웹 푸시 구독 정보·알림 조건</strong>: 이용자가 &lsquo;브라우저를 닫아도 받기&rsquo;를 끄면(구독 해지) 즉시 삭제합니다. 90일 동안 사이트를
            이용하지 않아 갱신되지 않은 구독, 브라우저나 푸시 서비스가 더 이상 유효하지 않다고 알려 온 구독도 자동으로 삭제합니다.
          </li>
          <li>
            <strong>접속 로그</strong>: <span className="num">{TBD.logRetention}</span>
          </li>
          <li>
            <strong>결제·계약 기록(예정)</strong>: 전자상거래법 등 법령이 정한 기간(계약·청약철회 기록 5년, 대금 결제·재화 공급 기록 5년, 소비자 불만·분쟁
            처리 기록 3년) 동안 보관합니다.
          </li>
          <li>파기 방법: 전자 파일은 복구할 수 없는 방법으로 삭제하고, 출력물이 있으면 분쇄하거나 소각합니다.</li>
        </ul>
      </LegalSection>

      <LegalSection id="outsourcing" title="3. 제3자 제공 · 처리 위탁 · 국외 이전">
        <p>
          {josa(name, "은/는")} 이용자의 개인정보를 <strong>제3자에게 제공하지 않습니다.</strong> 법령에 따른 요청이 있거나 이용자가 따로 동의한 경우만
          예외입니다. 서비스 운영을 위해 아래 업무를 외부에 맡기거나 맡길 예정입니다.
        </p>
        <LegalTable
          caption="개인정보 처리 위탁 현황"
          head={["수탁자", "위탁 업무", "상태"]}
          rows={[
            [<span key="h" className="num">{TBD.host}</span>, "웹 서비스 호스팅, 접속 로그 보관", "운영 중 — 업체 정보 기재 필요"],
            [<span key="m" className="num">{TBD.mailer}</span>, "브리핑 이메일(뉴스레터) 발송 대행", "예정"],
            ["Upstash, Inc.", "웹 푸시 구독 정보·알림 조건 저장(데이터베이스)", "웹 푸시 운영 시 — 저장 지역은 설정 후 기재"],
            [
              "브라우저 푸시 서비스 제공자 (Google FCM, Mozilla, Apple, Microsoft 등 이용자 브라우저에 따라 결정)",
              "웹 푸시 알림 전달 (알림 문구는 암호화되어 전달)",
              "웹 푸시 운영 시",
            ],
            [<span key="p" className="num">{TBD.pg}</span>, "유료 서비스 결제·환불 처리", "예정 (결제 연동 준비 중)"],
          ]}
        />
        <p>
          해외에 서버를 둔 업체를 이용하는 경우에는 이전되는 국가, 업체, 항목, 시기·방법, 보유 기간과 거부 방법을 이 항목에 기재합니다. 위탁 업체가 바뀌면
          이 방침을 개정해 알립니다.
        </p>
      </LegalSection>

      <LegalSection id="rights" title="4. 정보주체의 권리와 행사 방법">
        <ul>
          <li>이용자는 언제든지 자신의 개인정보에 대한 열람, 정정, 삭제, 처리 정지, 동의 철회를 요청할 수 있습니다.</li>
          <li>
            요청은 {SITE.contactEmail} 로 보내 주십시오. 본인 확인 후 지체 없이(늦어도 10일 이내) 처리하고 결과를 알려 드립니다. 브리핑 이메일은 메일
            하단의 수신 거부 링크로도 바로 해지할 수 있습니다.
          </li>
          <li>관심자산과 데모 상태는 이용자 브라우저에서 직접 삭제할 수 있습니다(관심자산 해제, 데모 종료, 사이트 데이터 삭제).</li>
          <li>웹 푸시는 내 알림 화면에서 &lsquo;브라우저를 닫아도 받기&rsquo;를 끄면 서버에 저장된 구독 정보와 알림 조건이 바로 삭제됩니다. 브라우저 설정에서 이 사이트의 알림 권한을 꺼도 더 이상 알림이 오지 않습니다.</li>
          <li>권리 행사는 법정대리인이나 위임받은 사람을 통해서도 할 수 있습니다.</li>
        </ul>
      </LegalSection>

      <LegalSection id="cookies" title="5. 쿠키 · 로컬 저장소 · 광고 식별자 · 애널리틱스">
        <ul>
          <li>
            <strong>기능용 저장소</strong>: 관심자산 목록(st_watchlist), 알림 조건(st_alerts)과 웹 푸시 설정(st_push), 데모 상태(st_plan, st_premium 쿠키)를 이용자 기기에 저장합니다. 서비스 기능에만
            쓰이며 광고에 사용하지 않습니다.
          </li>
          <li>
            <strong>분석 쿠키</strong>: 방문 통계를 위해 Google 애널리틱스(GA4)와 네이버 애널리틱스를 사용할 수 있습니다. 이들 도구는 쿠키로 방문 페이지,
            체류 시간 등 이용 행태를 수집합니다(운영자가 설정한 경우에만 동작).
          </li>
          <li>
            <strong>광고 쿠키·광고 식별자</strong>: 광고 게재를 위해 Google 애드센스와 카카오 애드핏을 사용할 수 있습니다. Google을 포함한 제3자 광고
            사업자는 쿠키와 광고 식별자를 사용해 이용자의 이 사이트 및 다른 사이트 방문 기록을 바탕으로 맞춤형 광고를 게재할 수 있습니다.
          </li>
          <li>
            <strong>거부 방법</strong>: 브라우저 설정에서 쿠키 저장을 거부하거나 삭제할 수 있습니다. Google 맞춤 광고는{" "}
            <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer nofollow">
              Google 광고 설정
            </a>
            에서, 제3자 광고 사업자의 맞춤 광고는{" "}
            <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer nofollow">
              aboutads.info
            </a>
            에서 해제할 수 있습니다. 쿠키를 거부해도 시세 조회 등 기본 기능은 이용할 수 있으나, 관심자산처럼 저장이 필요한 기능은 제한될 수 있습니다.
          </li>
          <li>{josa(name, "은/는")} 수집한 이메일을 광고 사업자에게 제공하거나 광고 식별자와 결합하지 않습니다.</li>
        </ul>
      </LegalSection>

      <LegalSection id="marketing" title="6. 브리핑·알림과 광고성 정보 수신">
        <ul>
          <li>시장 브리핑과 가격 알림은 이용자가 신청한 정보를 보내는 <strong>정보성 메시지</strong>입니다.</li>
          <li>
            할인·이벤트·제휴사 광고 같은 <strong>광고성 정보</strong>는 선택 항목인 수신 동의를 한 이용자에게만 보냅니다. 동의하지 않아도 브리핑은 그대로
            받을 수 있습니다. 동의 체크박스는 미리 선택해 두지 않습니다.
          </li>
          <li>광고성 메시지에는 제목에 &lsquo;(광고)&rsquo;와 보내는 사람, 수신 거부 방법을 표시합니다.</li>
          <li>오후 9시~다음 날 오전 8시의 광고성 알림은 야간 수신에 따로 동의한 경우에만 보냅니다.</li>
          <li>광고성 정보 수신 동의는 받은 날부터 2년마다 동의 사실을 안내해 다시 확인합니다.</li>
        </ul>
      </LegalSection>

      <LegalSection id="security" title="7. 안전성 확보 조치">
        <ul>
          <li>전송 구간 암호화(HTTPS), 접근 권한 최소화, 접근 기록 관리</li>
          <li>이메일 등 개인정보를 다루는 외부 서비스의 접근 키는 서버에만 보관하고 코드 저장소에 올리지 않습니다.</li>
          <li>개인정보 유출 사고가 확인되면 관련 법령에 따라 이용자와 관계 기관에 지체 없이 알립니다.</li>
        </ul>
      </LegalSection>

      <LegalSection id="officer" title="8. 개인정보 보호책임자와 권익침해 구제">
        <p className="num rounded-xl border border-dashed border-line bg-bg px-3 py-2 font-medium text-ink">{TBD.officer}</p>
        <p>개인정보 관련 문의·불만·피해 구제 요청: {SITE.contactEmail}</p>
        <OperatorInfo />
        <p>아래 기관에도 상담이나 분쟁 조정을 신청할 수 있습니다.</p>
        <ul className="num">
          <li>개인정보침해 신고센터 (privacy.kisa.or.kr, 국번 없이 118)</li>
          <li>개인정보 분쟁조정위원회 (www.kopico.go.kr, 1833-6972)</li>
          <li>대검찰청 사이버수사과 (www.spo.go.kr, 국번 없이 1301)</li>
          <li>경찰청 사이버수사국 (ecrm.police.go.kr, 국번 없이 182)</li>
        </ul>
      </LegalSection>

      <LegalSection id="history" title="9. 시행일과 변경 이력">
        <p className="num">{EFFECTIVE_DATE_PLACEHOLDER}</p>
        <p>이 방침을 변경할 때는 변경 내용과 적용일을 적용일 7일 전부터 서비스 화면에 공지합니다.</p>
      </LegalSection>

      <LegalLinks current="/privacy" />
    </div>
  );
}
