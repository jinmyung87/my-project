# 나라장터 외 입찰·지원사업 데이터 소스 조사 (2026-12-08 기준)

## 결론
1. **가장 먼저 쓸 소스는 조달청의 "자체전자조달기관 입찰공고 정보"(data.go.kr 15159273, CSV 파일, 무료, 이용허락범위 제한 없음)입니다.** 나라장터에 직접 올라오지 않고 기관이 자체 시스템에 올린 공고를 조달청이 연계받아 제공하는 데이터입니다. 설명에 병무청 국방전자조달, 한국전력 전자조달이 예로 나옵니다. 칼럼에는 공고번호·공고기관·면허업종제한목록·제한지역목록·추정가격·개찰순위·업체명·투찰금액·계약번호 등이 있습니다. 그래서 참가자격 판별과 낙찰 분석에 바로 쓸 수 있습니다. 갱신 주기는 "수시(자동 갱신)"이고, OpenAPI는 아니고 파일입니다. 상세 내용은 "자체전자조달시스템에 직접 접속"해서 보라고 안내되어 있습니다.
   - https://www.data.go.kr/data/15159273/fileData.do
   - 관련 통계: 조달청_연계시스템별 입찰공고 실적통계 (15075873). 한전과 학교급식 공고는 "미분류"로 잡힙니다. 일부 자체조달시스템은 연계가 안 돼서 실적이 0으로 나온다고 명시되어 있습니다. 즉 연계 범위가 완전하지 않습니다. https://www.data.go.kr/data/15075873/fileData.do
2. **공식 OpenAPI가 확인된 기관(모두 data.go.kr, 무료, 자동승인)**: 방위사업청 D2B, LH, 한국가스공사, 한국수자원공사(계약정보만), 서부발전.
3. **API가 없고 robots.txt가 전체 수집을 막는 곳**: 한전 SRM, 한국도로공사, D2B 웹사이트, 학교장터(S2B). 이곳들은 크롤링하지 말고 위의 연계 데이터나 API로 대체해야 합니다.
4. **이미 나라장터에 있는 것**
   - 인천국제공항공사 공고는 나라장터 공고번호 형식(R26BK…)이고, 개찰 장소가 "국가종합전자조달시스템(나라장터)"로 표기됩니다. 기존 나라장터 수집으로 이미 들어오는 것으로 보입니다(산군 집계 페이지로 간접 확인).
   - 한전도 SRM 경로 외에 조달청 경로가 따로 있습니다(kpx.or.kr 업무절차도).
   - 지자체는 지방계약법 시행령상 행정안전부가 지정·고시한 "지정정보처리장치"로 입찰합니다. 이것이 나라장터와 학교장터(S2B)를 말한다는 점은 일반적으로 알려진 사실이지만, 이번 조사에서 고시 원문으로는 확인 못함입니다. S2B는 행안부 지정 정보처리장치이고, 2023년 1월 "지방계약 플랫폼 S2B"가 개통되었습니다(아시아경제 2024-06-13).
   - **따라서 지자체 자체 조달을 별도로 통합할 필요는 거의 없습니다.** 나라장터 API로 대부분 이미 들어옵니다. 예외는 학교장터(S2B)의 소액 견적·수의 공고입니다.

## 기관별 상세

| 기관 | 공식 OpenAPI | Base URL / 오퍼레이션 | 한도·승인 | 웹 robots.txt | 판단 |
|---|---|---|---|---|---|
| **방위사업청 D2B** | 있음. 입찰공고 15158416, 입찰결과 15158417, 조달계획 15158418, 계약정보 15158419, 해외입찰 15158420, 코드조회 15158489 | `https://apis.data.go.kr/1690000/BidPblancInfoService`. 오퍼레이션 12개: 국내·국외·시설 경쟁입찰공고 목록/상세, 공개수의협상계획 목록/상세, 품목명세서. 파라미터 예: opengDateBegin/End, anmtDateBegin/End, orntCode, bidNm, **g2bPblancNoOdr**(나라장터 공고번호 필드가 있음 → 일부 공고는 나라장터와 중복으로 추정) | 개발계정 **100건/일**, 자동승인, 실시간, XML | `Disallow: /` (단 /contents/만 허용) | **1순위 API.** 군납 수요가 큼. 입찰결과에 참가업체와 복수예비가격이 있어 낙찰 분석도 가능. 100건/일 한도라 운영계정 증량 신청 필요 |
| **LH** | 있음. 입찰공고 15159012, 사전규격 15159011, 발주계획 15159013, 개찰결과 15159014, 예정가격 15159015 | `https://apis.data.go.kr/B552555/OpenBidInfoList`. 파라미터: tndrbidRegDtStart/End(필수), bidNum. 필드: 공고번호·공고명·담당지역·입찰방식·마감일·추정가격·기초금액 | 개발계정 1,000건/일, 자동승인, 실시간, XML | ebid.lh.or.kr `Allow: /` | **1순위 API.** 건설·용역 수요가 큼. 사전규격·발주계획 알림에도 바로 쓸 수 있음. (15021183은 구버전 입찰공고 API로 보이며 현재 운영 여부는 확인 못함) |
| **한국가스공사** | 있음. 15157366 | `https://apis.data.go.kr/B551210/bidInfoList2`. 파라미터: DOCDATE_START(필수)/END, NOTICE_NAME, NOTICE_CODE. 필드: 입찰번호·입찰명·입찰구분·업무구분·계약방법·마감·개찰·취소여부·계약체결정보 | 개발계정 10,000건/일, 자동승인. 갱신은 설명상 "일 1회"인데 메타데이터는 "실시간"이라 서로 다름 | ebid.kogas.or.kr 접속 안 됨(주소 확인 못함) | 2순위. 구현 쉬움 |
| **한국수자원공사** | **계약정보만** 있음. 15101620 | `apis.data.go.kr/B500001/ebid/cntrct3`. searchDt(YYYYMM)로 공사·용역·내자 계약 조회 | 개발계정 10,000건/일, 자동승인 | ebid.kwater.or.kr은 Googlebot에 대해 입찰공고·발주계획·사전규격 목록 경로를 Disallow | 입찰공고 API는 확인 못함. 공고는 15159273 연계 데이터로 받고, 경쟁사 낙찰 추적에는 계약 API를 사용 |
| **한국전력 SRM** | data.go.kr 입찰공고 API 확인 못함. 한전 전력데이터포털 API는 전력 데이터 쪽이고 입찰 API는 확인 못함 | — | — | srm.kepco.net `Disallow: /` | 크롤링 금지. **15159273 연계 데이터**로 받거나 나라장터 경로 공고만 사용 |
| 서부발전 (참고) | 있음. 15003821 "서부발전 입찰공고현황" | 상세 확인 못함 | 개발계정 10건/일(매우 적음), 자동승인 | — | 낮은 우선순위 |
| **한국도로공사** | 확인 못함 | — | — | ebid.ex.co.kr `Disallow: /` | 크롤링 금지. 연계 데이터로 받거나 기관 문의 |
| **한국철도공사(코레일)** | 확인 못함 | — | — | ebid.korail.com은 접속되지만 robots.txt가 404(없음). 이용약관은 확인 못함 | robots 제한은 없지만 약관이 미확인이라 보류 권장. 연계 데이터 우선 |
| **국가철도공단** | 확인 못함 | — | — | ebid.kr.or.kr `Allow: /`, sitemap 있음 | API가 없다면 목록 페이지를 저빈도로 수집하는 것이 가능한 후보. 약관은 확인 못함 |
| **인천국제공항공사** | 확인 못함 | — | ebid.airport.kr 응답 없음 | 공고가 나라장터 번호 체계라서 **이미 나라장터 API로 수집되는 것으로 추정** |
| **학교장터 S2B** | data.go.kr에서 S2B 입찰 API 확인 못함(학교 구매 통계 파일만 있음) | — | — | www.s2b.kr `Disallow: /` | 크롤링 금지. 한국교직원공제회(운영사)에 데이터 제휴를 문의해야 함. 소액 견적 공고는 수요가 크지만 현재로서는 합법 경로가 없음 |
| **지자체 자체 조달** | 해당 없음 | — | — | — | 대부분 나라장터(일부 S2B)를 사용하므로 별도 소스가 필요 없음 |
| **기업마당 지원사업** | **있음(자체 API)** | `https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do`. 파라미터: crtfcKey(필수), dataType=json/rss, searchCnt, searchLclasId(01 금융~09 기타), hashtags, pageUnit, pageIndex. 필드: pblancId, pblancNm, pblancUrl, jrsdInsttNm, excInsttNm, reqstBeginEndDe, trgetNm, bsnsSumryCn, hashTags, 첨부파일 등 | 사용 신청 페이지에 기관명·IP·URL 등을 입력하면 즉시 키가 발급된다는 안내. 호출 한도는 명시되지 않음 | robots.txt는 일부 경로만 Disallow | **1순위(구현이 가장 쉬움).** 입찰은 아니지만 중소기업 고객 수요가 큼. 키 신청은 서비스 운영자 본인이 해야 함 |

## 우선순위 (가치 × 실현 가능성)
1. **조달청 자체전자조달기관 공고 CSV (15159273)**: 한전·병무청 등 여러 기관을 한 번에 커버하고, 자격·낙찰 필드가 풍부합니다. 파일 다운로드라서 PC 서버에서 주기적으로 받아 적재하는 구조가 맞습니다. API 버전은 확인 못함.
2. **D2B API**: 국방 물품·용역·시설을 커버합니다. 운영계정 증량이 필요합니다.
3. **LH API 5종**: 공고·사전규격·발주계획·개찰·예정가격을 모두 제공해서, 계획 중인 기능과 그대로 맞물립니다.
4. **기업마당 API**: 지원사업 알림이라는 별도 상품 가치가 있습니다.
5. **한국가스공사 API / 수자원공사 계약 API**: 구현이 쉽고 규모는 중간입니다.
6. **국가철도공단 웹 목록**: robots는 허용하지만 약관 확인 후 저빈도로만 수집해야 합니다.
7. **보류(합법 경로 없음)**: 한전 SRM·도로공사·S2B·D2B 웹 크롤링. 모두 robots가 `Disallow: /`입니다. 연계 데이터나 기관 제휴로만 접근해야 합니다.

## 주의사항
- data.go.kr 2026-11-10 공지: 나라장터 개방표준 API(15058815)의 입찰공고 조회 기간이 1개월에서 7일로, 계약정보는 7일에서 1일로 줄었습니다. 과거 데이터를 쌓을 때 조회 창을 쪼개서 호출해야 합니다. https://www.data.go.kr/en/data/15058815/openapi.do
- 나라장터 입찰공고정보서비스(BidPublicInfoService02)는 개발계정 1,000건/일, 자동승인입니다. 연계기관 공고가 포함되는지는 페이지에 명시가 없어 확인 못함입니다.
- 이용약관은 기관별로 직접 확인하지 못했습니다. 판단 근거는 robots.txt뿐입니다. robots가 `Disallow: /`인 곳은 수집하지 않는 것을 원칙으로 둬야 합니다.
- 활용신청·키 발급은 모두 운영자 본인이 해야 합니다(이 조사에서는 가입·신청하지 않음).
- 워크플로 저널(journal.jsonl)은 이번 조사에서 읽지 못했습니다. 기존 G2B API 조사 결과와 중복되는 부분이 있을 수 있습니다.

## 출처
- D2B 입찰공고 API: https://www.data.go.kr/data/15158416/openapi.do , 입찰결과: https://www.data.go.kr/data/15158417/openapi.do , 조달계획 https://www.data.go.kr/data/15158418/openapi.do
- LH 입찰공고: https://www.data.go.kr/data/15159012/openapi.do , 사전규격 15159011, 발주계획 https://www.data.go.kr/data/15159013/openapi.do , 개찰 https://www.data.go.kr/data/15159014/openapi.do
- 한국가스공사: https://www.data.go.kr/data/15157366/openapi.do
- 한국수자원공사 계약: https://www.data.go.kr/data/15101620/openapi.do
- 서부발전: https://www.data.go.kr/data/15003821/openapi.do
- 조달청 자체전자조달기관 공고: https://www.data.go.kr/data/15159273/fileData.do , 연계시스템 통계: https://www.data.go.kr/data/15075873/fileData.do
- 나라장터 입찰공고 API: https://www.data.go.kr/en/data/15129394/openapi.do , 개방표준: https://www.data.go.kr/en/data/15058815/openapi.do
- 기업마당 API: https://www.bizinfo.go.kr/apiDetail.do?id=bizinfoApi
- robots.txt(직접 조회): www.d2b.go.kr, srm.kepco.net, ebid.lh.or.kr, ebid.kwater.or.kr, ebid.ex.co.kr, ebid.kr.or.kr, www.s2b.kr, www.bizinfo.go.kr (각 /robots.txt)
- 한전 업무절차(SRM/조달청 경로): https://www.kpx.or.kr/menu.es?mid=a11103020000
- 인천공항 공고(나라장터 번호): https://www.sankun.com/bid-institution/CuEAhdbpXQunOfPMAv9DjV7STwWJiD0aUl5ogUZFKGw
- S2B 지방계약 플랫폼: https://www.asiae.co.kr/en/article/2024061314274640327 , 경남교육청 G2B/S2B 구분: https://www.gne.go.kr/www/buseo17/contractinfo/contractinfo09.jsp
- 지방계약법 시행령(지정정보처리장치): https://law.go.kr/LSW/lsInfoP.do?lsiSeq=286149