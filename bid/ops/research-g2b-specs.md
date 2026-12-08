# 조달청 나라장터 OpenAPI 구현용 명세 (2026-12-08 확인)

## 출처와 확인 방법
- **1차 출처 (공식):** data.go.kr 각 서비스 페이지 `https://www.data.go.kr/data/{ID}/openapi.do`에 들어 있는 `swaggerJson`을 그대로 받아 파싱했습니다. 오퍼레이션명, 요청변수, 필수 여부, 응답 item 필드(영문명과 한글설명)는 모두 공식 swagger 기준입니다. 표본값은 `?format=md` 페이지의 요청 예시에서 가져왔습니다.
- **2차 출처 (비공식):** inqryDiv 코드값의 의미는 공식 swagger에 대부분 "조회구분"이라고만 적혀 있습니다. 그래서 GitHub `ChangooLee/mcp-kr-g2b`의 `src/mcp_kr_g2b/specs/*.json`(`bid`, `scsbid`, `contract`, `prestd`, `order_plan`, `user_info`)을 썼습니다. 이 파일들은 가이드 문서의 요청변수 설명을 옮겨 놓은 것으로 보입니다. **(비공식)**으로 표시했습니다.
- **엔드포인트 존재 확인:** 인증키 없이 직접 호출했습니다.
  - `SERVICE_KEY_IS_NULL`(HTTP 401, 코드 20)이 오면 서비스가 존재합니다.
  - `NO_OPENAPI_SERVICE_ERROR`(코드 12)가 오면 그 서비스는 없거나 폐기된 것입니다.
- **하지 않은 것:** 가입, 로그인, 활용신청, 가이드 docx/hwp 다운로드. docx 내용은 직접 보지 않았습니다.

## 공통 규칙
| 항목 | 값 |
|---|---|
| 공통 필수 | `serviceKey`(사용자정보서비스 일부 문서에는 `ServiceKey`로 표기), `pageNo`, `numOfRows`. JSON 응답은 `type=json` |
| 응답 구조 | `response.header.resultCode / resultMsg`, `response.body.items[].item`, `totalCount`, `numOfRows`, `pageNo` |
| 일시 형식 | `inqryBgnDt` / `inqryEndDt` = `YYYYMMDDHHMM` (예: 202612010000 ~ 202612072359) |
| 일자/년월 형식 | 계약 PPSSrch는 `inqryBgnDate` / `inqryEndDate` = `YYYYMMDD`. 발주계획은 `orderBgnYm` / `orderEndYm` = `YYYYMM` |
| 공고번호 형식 | 차세대: `R` + 연도2자리 + 단계구분2자리 + 순번8자리 = 13자리 (예: `R26BK01551394`). 단계구분은 BK 입찰, TA 계약, DD 발주계획, BD 사전규격. 구형은 연도4 + 월2 + 순번5 (예: 202607022359). `bidNtceOrd`는 3자리 (`000`, `001`) |
| 최대 조회기간 | 입찰공고, 낙찰, 계약: **7일** (26.11.10 공지, 공식). 사전규격, 사용자정보: 공지 없음. 발주계획: 26.11.20 조정 공지만 있고 **값은 확인 못함**. 8일 이상 요청하면 resultCode `07`(입력범위 초과)이 옵니다 |
| 에러코드 (swagger) | 03 데이터없음, 06 날짜 형식 오류, 07 범위 초과, 08/11 필수 파라미터 누락, 12 서비스 없음, 20 접근거부, 22 일일트래픽 초과 |

## 0. 서비스와 Base URL, "02" 존재 여부
| 서비스 (ID) | 현재 Base URL (swagger host) | 오퍼레이션 접미사 | "02"/구버전 여부 (직접 호출 결과) |
|---|---|---|---|
| 입찰공고정보 (15129394) | `https://apis.data.go.kr/1230000/ad/BidPublicInfoService02` | `...02` (예: `getBidPblancListInfoServc02`). 예외: swagger에 접미사 없는 `getBidPblancListEvaluationIndstrytyMfrcInfo`도 함께 있음 | `/ad/BidPublicInfoService`(02 없음)도 존재 (401 응답). 비공식 스펙은 02 없는 경로와 오퍼레이션명을 씁니다. 우리 키가 그쪽에서도 통하는지는 확인 못함 |
| 낙찰정보 (15129397) | `https://apis.data.go.kr/1230000/as/ScsbidInfoService` | 없음 | `ScsbidInfoService02`는 코드 12, **없음** |
| 계약정보 (15129427) | `https://apis.data.go.kr/1230000/ao/CntrctInfoService` | 없음 | `CntrctInfoService02`는 코드 12, **없음** |
| 사전규격정보 (15129437) | `https://apis.data.go.kr/1230000/ao/HrcspSsstndrdInfoService` | 없음 | `...Service02`는 코드 12, **없음** |
| 발주계획현황 (15129462) | `https://apis.data.go.kr/1230000/ao/OrderPlanSttusService` | 없음 | 02 버전은 확인 못함 (호출하지 않음) |
| 사용자정보 (15129466) | `https://apis.data.go.kr/1230000/ao/UsrInfoService02` | `...02` | 02 없는 `UsrInfoService`는 코드 12, **없음** |
| 업종 및 근거법규 (15129467) | `https://apis.data.go.kr/1230000/ao/IndstrytyBaseLawrgltInfoService` | 없음 | 확인 못함 |

**활용신청 범위:** data.go.kr은 보통 서비스(ID)마다 활용신청을 따로 해야 합니다. 지금 키는 입찰공고에서만 검증됐으니, 나머지 6개 서비스도 각각 신청해야 할 가능성이 높습니다(추정).

---

## 1. 입찰공고정보서비스 (`/ad/BidPublicInfoService02`): 참가자격, 첨부파일, 재공고

### 1-1. 오퍼레이션과 요청변수
업무별 오퍼레이션이 따로 있습니다(Thng 물품 / Servc 용역 / Cnstwk 공사 / Frgcpt 외자 / Etc 기타). 공고의 업무구분에 맞는 오퍼레이션을 써야 정상 응답이 옵니다(공식).

| 오퍼레이션 | 용도 | 필수 | inqryDiv 의미 (비공식) |
|---|---|---|---|
| `getBidPblancListInfo{Thng\|Servc\|Cnstwk\|Frgcpt}02` | 공고 목록과 상세 (주 수집용) | inqryDiv. 기초금액 오퍼레이션은 Cnstwk/Servc에서 inqryBgnDt/EndDt도 필수 | 1 등록일시, 2 입찰공고번호, 3 변경일시. 1과 3은 기간 필수 |
| `getBidPblancListInfoEtc02` | 기타공고 | inqryDiv | 1 등록일시, 2 입찰공고번호 |
| `getBidPblancListInfo{Thng\|Servc\|Cnstwk\|Frgcpt\|Etc}PPSSrch02` | 검색조건 조회. `indstrytyCd/Nm`(업종), `prtcptLmtRgnCd/Nm`(참가제한지역), `presmptPrceBgn/End`, `bidNtceNm`, `dminsttCd/Nm`, `bidClseExcpYn` 등 | inqryDiv. Cnstwk와 Etc는 `type`도 필수로 표기 | 1 공고게시일시, 2 개찰일시 |
| `getBidPblancListInfoLicenseLimit02` | **면허제한** | inqryDiv, **bidNtceOrd** | 1 등록일시, 2 입찰공고번호 |
| `getBidPblancListInfoPrtcptPsblRgn02` | **참가가능지역** | inqryDiv, **bidNtceOrd** | 1 등록일시, 2 입찰공고번호 |
| `getBidPblancJntcontrctDutyRgnListInfo02` | 공동도급 의무지역 | inqryDiv | 1 공고게시일시, 2 입찰공고번호 (2이면 bidNtceNo와 bidNtceOrd 필수). 이 내용은 공식 md에 있음 |
| `getBidPblancIncntvRgnListInfo02` | 가산지역 | inqryDiv | 위와 같음 (공식) |
| `getBidPblancSubsiCnsttyIndstrytyListInfo02` | 부공종 | inqryDiv | 위와 같음 (공식) |
| `getBidPblancListEvaluationIndstrytyMfrcInfo02` | 평가대상 주력분야 | inqryDiv | 1 공고게시일시, 2 입찰공고번호 |
| `getBidPblancListInfoAtchFileInfo02` | **첨부파일 (통합)** | inqryDiv | 1 공고게시일시, 2 입찰공고번호 (2이면 bidNtceNo와 bidNtceOrd 필수). `bsnsDivCd`는 1 물품, 2 외자, 3 공사, 5 용역 (공식) |
| `getBidPblancListInfoEorderAtchFileInfo02` | e발주 첨부 | inqryDiv | 1 등록일시, 2 입찰공고번호 |
| `getBidPblancListPPIFnlRfpIssAtchFileInfo02` | 혁신장터 최종 RFP 첨부 | inqryDiv | 1 공고게시일시, 2 교부일시, 3 입찰공고번호 |
| `getBidPblancListInfoChgHstry{Thng\|Servc\|Cnstwk}02` | 변경이력 | inqryDiv. Thng는 기간도 필수 | 1 변경일시, 2 입찰공고번호 |
| `getBidPblancListInfo{Thng\|Servc\|Cnstwk}BsisAmount02` | 기초금액 | inqryDiv. Cnstwk/Servc는 기간도 필수 | 1 입력일시, 2 입찰공고번호 |
| `getBidPblancListBidPrceCalclAInfo02` | 입찰가격산식 A | inqryDiv | 1 공고게시일시, 2 입찰공고번호 |
| `getBidPblancListInfo{Thng\|Servc\|Frgcpt}PurchsObjPrdct02` | 구매대상물품 | inqryDiv | 1 공고게시일시, 2 입찰공고번호 |

### 1-2. 참가자격 판별 필드
**면허제한** (`getBidPblancListInfoLicenseLimit02`) 응답 필드

| 필드 | 뜻 |
|---|---|
| `bidNtceNo`, `bidNtceOrd` | 공고번호, 차수 |
| `lmtGrpNo` | **제한그룹번호** |
| `lmtSno` | 제한순번 |
| `lcnsLmtNm` | **면허제한명** |
| `permsnIndstrytyList` | **허용업종목록** |
| `indstrytyMfrcFldList` | 주력업종분야목록 |
| `bsnsDivNm` | 업무구분명 |
| `rgstDt` | 등록일시 |

- 그룹 논리(같은 그룹 안은 OR, 그룹 사이는 AND인지)는 공식 문서에서 **확인 못함**.
- `lcnsLmtNm`와 `permsnIndstrytyList`의 문자열 형식(업종코드 포함 여부, 구분자)도 **확인 못함**. 실제 호출로 확인해야 합니다.

**참가가능지역** (`getBidPblancListInfoPrtcptPsblRgn02`) 응답 필드

| 필드 | 뜻 |
|---|---|
| `bidNtceNo`, `bidNtceOrd` | 공고번호, 차수 |
| `lmtSno` | 제한순번 |
| `prtcptPsblRgnNm` | **참가가능지역명** (코드 필드는 없음) |
| `bsnsDivNm` | 업무구분명 |
| `rgstDt` | 등록일시 |

**공고 본문에 있는 자격 관련 필드** (목록 오퍼레이션)

| 필드 | 뜻 |
|---|---|
| `indstrytyLmtYn` | 업종제한여부 |
| `bidPrtcptLmtYn` | 입찰참가제한여부 |
| `prdctClsfcLmtYn` | 물품분류제한여부 |
| `mnfctYn` | 제조여부 |
| `rgnLmtBidLocplcJdgmBssCd/Nm` | 지역제한입찰 소재지 판단기준 코드/명 |
| `cmmnSpldmdCorpRgnLmtYn` | 공동수급업체 지역제한여부 |
| `rgnDutyJntcontrctYn` / `rgnDutyJntcontrctRt` | 지역의무공동도급 여부/비율 |
| `jntcontrctDutyRgnNm1~3` | 공동도급의무지역명 |
| `cnstrtsiteRgnNm` | 공사현장지역명 (공사) |
| `incntvRgnNm1~4` | 가산지역명 (공사) |
| `dsgntCmptYn` | 지명경쟁 |
| `arsltCmptYn` | 실적경쟁 |
| `pqEvalYn` / `tpEvalYn` | PQ / TP 심사 |
| `bidQlfctRgstDt` | 입찰참가자격 등록마감일시 |
| `mainCnsttyNm` | 주공종명 |
| `subsiCnsttyNm1~9` | 부대공종명 |
| `indstrytyEvlRt` | 업종평가비율 |
| `cnstrtnAbltyEvlAmtList` | 시공능력평가금액 목록 |
| `presmptPrce` | 추정가격 |
| `asignBdgtAmt` / `bdgtAmt` | 배정예산 / 예산 |
| `sucsfbidLwltRate` | 낙찰하한율 |
| `bidQlfctRgstCntnts` | 입찰참가자격 내용 (Etc만) |

- 중소기업자간 경쟁 여부와 직접생산확인 필드는 **없음 / 확인 못함**.

### 1-3. 첨부파일 필드
| 위치 | 필드 |
|---|---|
| 목록 응답에 직접 포함 | `ntceSpecDocUrl1~10` 공고규격서 URL, `ntceSpecFileNm1~10` 공고규격 파일명, `stdNtceDocUrl` 표준공고서 URL, `sptDscrptDocUrl1~5` 현장설명서 URL (공사만), `bidNtceDtlUrl` 입찰공고 상세 URL, `bidNtceUrl` 입찰공고 URL |
| `getBidPblancListInfoAtchFileInfo02` | `atchSno` 첨부순번, `atchDocDivNm` 첨부문서구분명, `atchFileNm` 첨부파일명, `atchFileUrl` 다운로드 URL, `ntceNticeDt` 공고게시일시 |
| e발주 첨부 | `eorderDocDivNm`, `eorderAtchFileNm`, `eorderAtchFileUrl`, `atchSno` |
| 혁신장터 RFP 첨부 | `atchFileNm`, `atchFileUrl`, `atchDocDivNm`, `issDt` 교부일시 |

- 파일 형식은 명시가 없어 **확인 못함**입니다. 파일명 확장자로 판별하면 됩니다.

### 1-4. 재공고와 재입찰 지표 (공고 쪽)
| 필드 / 오퍼레이션 | 뜻 |
|---|---|
| `reNtceYn` | **재공고여부** |
| `befBidBbancNo` | **이전입찰공고번호** (공식 swagger에 있음) |
| `rbidPermsnYn` | 재입찰허용여부 |
| `rbidOpengDt` | 재입찰개찰일시 |
| `ntceKindNm` | 공고종류명. 값 예시(일반/재공고/변경/취소 등)는 확인 못함 |
| `chgNtceRsn` | 변경공고사유 |
| `chgDt` | 변경일시 |
| `bidNtceOrd` | 재공고나 재입찰이 생기면 증가 (공식 설명) |
| `bfSpecRgstNo` | 사전규격등록번호 (사전규격과 연결) |
| `orderPlanUntyNo` | 발주계획통합번호 (발주계획과 연결) |
| `untyNtceNo` | 통합공고번호 |
| 변경이력 오퍼레이션 | `chgItemNm`, `bfchgVal`, `afchgVal`, `lcnsLmtCdRgstList`(면허제한코드 목록), `rbidNo`, `bidClsfcNo`, `chgDataDivNm` |

- 변경이력 추출 대상에는 참가가능지역, 면허제한코드, 재입찰허용여부 등이 포함됩니다(공식).

---

## 2. 낙찰정보서비스 (`/as/ScsbidInfoService`): 낙찰가, 경쟁률, 경쟁사, 유찰, 재입찰
| 오퍼레이션 | 필수 | inqryDiv (비공식) | 주요 응답 필드 |
|---|---|---|---|
| `getScsbidListSttus{Thng\|Servc\|Cnstwk\|Frgcpt}` (최종낙찰자) | inqryDiv | 1 등록일시, 2 공고일시, 3 개찰일시, 4 입찰공고번호. 1~3은 기간 필수 | `bidNtceNo`, `bidNtceOrd`, `bidClsfcNo`, `rbidNo`, `ntceDivCd`, `bidNtceNm`, **`prtcptCnum` 참가업체수**, **`bidwinnrNm`**, **`bidwinnrBizno`**, `bidwinnrCeoNm`, `bidwinnrAdrs`, `bidwinnrTelNo`, **`sucsfbidAmt` 최종낙찰금액**, **`sucsfbidRate` 최종낙찰률**, `rlOpengDt` 실개찰일시, `dminsttCd/Nm`, `fnlSucsfDate`, `fnlSucsfCorpOfcl`, `rgstDt` |
| `getScsbidListSttus{...}PPSSrch` | inqryDiv. 필터는 `indstrytyCd`, `prtcptLmtRgnCd`, `presmptPrceBgn/End`, `dminsttCd` 등 | 1 공고게시일시, 2 개찰일시, 3 입찰공고번호 | 위와 같은 필드 + `linkInsttNm` |
| `getOpengResultListInfo{Thng\|Servc\|Cnstwk\|Frgcpt}` (개찰결과: 유찰, 개찰완료, 재입찰 포함) | inqryDiv | 1 입력일시, 2 공고일시, 3 개찰일시, 4 입찰공고번호 | `opengDt`, `prtcptCnum`, **`opengCorpInfo` 개찰업체정보** (문자열 형식은 확인 못함), **`progrsDivCdNm` 진행구분코드명** (유찰/개찰완료/재입찰 구분에 사용. 값 목록은 확인 못함), `opengRsltNtcCntnts` 개찰결과 공지내용, `rsrvtnPrceFileExistnceYn`, `rbidNo` (물품은 `rbidNtceNo`로 표기됨에 주의), `inptDt` |
| `getOpengResultListInfo{...}PPSSrch` | inqryDiv | 1 공고일시, 2 개찰일시, 3 입찰공고번호 | 위와 같음 |
| **`getOpengResultListInfoOpengCompt`** (투찰업체 전체 순위) | **bidNtceNo**. 선택: bidNtceOrd, bidClsfcNo, rbidNo | 없음 | `opengRank` 개찰순위, **`prcbdrBizno`**, **`prcbdrNm`**, `prcbdrCeoNm`, **`bidprcAmt` 투찰금액**, **`bidprcrt` 투찰률**, `bidprcDt` 투찰일시, `drwtNo1/2` 추첨번호, `rmrk` 비고, `opengRsltDivNm`, `cnsttyAccotBidAmtUrl` |
| **`getOpengResultListInfoFailing`** (유찰) | **bidNtceNo, bidClsfcNo** | 없음 | `nobidRsn` **유찰사유**, `opengRsltDivNm`, `bidNtceOrd`, `rbidNo` |
| **`getOpengResultListInfoRebid`** (재입찰) | **bidNtceNo** | 없음 | `rbidRsn` **재입찰사유**, `rbidNo`, `bidClseDt`, `opengDt`, `cmmnSpldmdAgrmntClseDt`, `opengRsltDivNm` |
| `getOpengResultListInfo{...}PreparPcDetail` (복수예가) | inqryDiv | 1 입력일시, 2 입찰공고번호 | `plnprc` 예정가격, `bssamt` 기초금액, `bsisPlnprc` 기초예정가격, `compnoRsrvtnPrceSno`, `totRsrvtnPrceNum`, `drwtYn`, `drwtNum`, `bssamtBssUpNum`, `PrearngPrcePurcnstcst`, `bidwinrSlctnAplBssCntnts` |

- 비공식 스펙의 표본 호출: 유찰은 `bidClsfcNo=1&rbidNo=000`, 개찰완료는 `bidClsfcNo=0&rbidNo=000`.
- 업체(사업자번호) 기준 역조회 오퍼레이션은 **없음**. 경쟁사 추적은 기간별 낙찰 목록과 OpengCompt를 쌓아서 DB에서 해야 합니다.

## 3. 계약정보서비스 (`/ao/CntrctInfoService`): 계약 만료, 재입찰 예상
| 오퍼레이션 | 필수 | inqryDiv (비공식) |
|---|---|---|
| `getCntrctInfoList{Thng\|Servc\|Cnstwk\|Frgcpt}` | inqryDiv. Thng는 기간도 필수 | 1 등록일시, 2 통합계약번호(`untyCntrctNo`) |
| `getCntrctInfoList{...}PPSSrch` | inqryDiv. 기간은 `inqryBgnDate/EndDate`(YYYYMMDD) | 1 계약체결일자, 2 확정계약번호, 3 요청번호, 4 공고번호(`ntceNo`). 필터: `insttCd/Nm`, `cntrctNm`, `cnsttyNm`, `cntrctMthdCd`, `splyCorpNm`(외자) |
| `getCntrctInfoList{...}ChgHstry` / `...DltHstry` | inqryDiv | 1 변경일시 (삭제이력은 1 삭제일시), 2 통합계약번호 |
| `getCntrctInfoList{Thng\|Frgcpt}Detail` | inqryDiv. Frgcpt는 untyCntrctNo 필수 | 1 등록일시, 2 통합계약번호 |
| `getCntrctInfoListCnstwkServcInfo` / `TechServcServcInfo` / `GnrlServcServcInfo` | **untyCntrctNo** | 없음 |

**주요 응답 필드**

| 구분 | 필드 |
|---|---|
| 식별, 금액, 기간 | `untyCntrctNo`, `dcsnCntrctNo`, `cntrctRefNo`, `cntrctNm` (공사는 `cnstwkNm`), `cntrctCnclsDate` 계약체결일자, `cntrctDate`, **`cntrctPrd` 계약기간 (문자열)**, `totCntrctAmt`, `thtmCntrctAmt` |
| 연계 | **`ntceNo` 공고번호 (입찰공고와 조인)**, `reqNo` |
| 계약 성격 | **`lngtrmCtnuDivNm` 장기계속구분** |
| 기관, 업체 | `cntrctInsttCd/Nm`, `dminsttList` 수요기관 목록, **`corpList` 업체목록 (문자열. 형식은 확인 못함)**, `cntrctCnclsMthdNm`, `pubPrcrmntClsfcNo/Nm` |
| 용역 일정 | `wbgnDate` 착수일자, `thtmScmpltDate` 금차완수일자, **`ttalScmpltDate` 총완수일자** |
| 공사 일정 | `cbgnDate` 착공일자, `thtmCcmpltDate` 금차준공일자, **`ttalCcmpltDate` 총준공일자** |
| 물품 상세 | `dlvrTmlmt` 납품기한, `dlvrDaynum` 납품일수 |

- "계약종료일" 필드는 없습니다. 만료일은 용역 `ttalScmpltDate`, 공사 `ttalCcmpltDate`, 물품 `dlvrTmlmt`(Detail), 그리고 `cntrctPrd`를 파싱해서 구해야 합니다.

## 4. 사전규격정보서비스 (`/ao/HrcspSsstndrdInfoService`)
| 오퍼레이션 | 필수 | inqryDiv (비공식) |
|---|---|---|
| `getPublicPrcureThngInfo{Thng\|Servc\|Cnstwk\|Frgcpt}` | inqryDiv. Thng는 inqryEndDt도 필수로 표기 | 1 등록일시, 2 사전규격등록번호(`bfSpecRgstNo`), 3 변경일시 |
| `getPublicPrcureThngInfo{...}PPSSrch` | inqryDiv. 필터: `ntceInsttCd/Nm`, `dminsttCd/Nm`, `prdctClsfcNoNm`, `swBizObjYn`, `dtilPrdctClsfcNo` | 1 접수일시, 2 사전규격등록번호, 3 참조번호 |
| `getPublicPrcureThngOpinionInfo{...}` (규격서 의견) | inqryDiv | 1 등록일시 (일부는 다른 "일시"로 표기, 확인 못함), 2 사전규격등록번호 |
| `getInsttAcctoThngListInfo{...}` (기관별) | 없음. 물품만 `rlDminsttNm` 필수 | 없음. 날짜를 비우면 하루치 조회 (비공식) |
| `getThngDetailMetaInfo{...}` (품목별) | 없음. 외자만 inqryBgnDt 필수 | 없음 |

- **목록 응답 필드:** `bfSpecRgstNo`, `bsnsDivNm`, `refNo`, `prdctClsfcNoNm` 품명(사업명), `orderInsttNm`, `rlDminsttNm`, `asignBdgtAmt` 배정예산, `rcptDt` 접수일시, **`opninRgstClseDt` 의견등록마감일시**, `ofclNm`, `ofclTelNo`, `swBizObjYn`, `dlvrTmlmtDt`, `dlvrDaynum`, **`specDocFileUrl1~5` 규격문서 파일 URL**, `prdctDtlList`, **`bidNtceNoList` 입찰공고번호 목록 (본공고와 연결)**, `rgstDt`, `chgDt`.
- **의견 응답 필드:** `opninNo`, `opninTitl`, `opninCntnts`, `mkngCorpNm`, `inptDt`, `specDocOpninFileUrl1~5`.

## 5. 발주계획현황서비스 (`/ao/OrderPlanSttusService`)
| 오퍼레이션 | 필수 | 비고 |
|---|---|---|
| `getOrderPlanSttusList{Thng\|Servc\|Cnstwk\|Frgcpt}` | inqryDiv | inqryDiv는 1 = 발주년월+게시일시, 2 = 발주계획통합번호(`orderPlanUntyNo`) (비공식). 선택: `orderBgnYm/EndYm`(YYYYMM), `inqryBgnDt/EndDt`, `orderInsttCd/Nm` |
| `getOrderPlanSttusList{...}PPSSrch` | **orderBgnYm, orderEndYm, inqryBgnDt, inqryEndDt 4개 모두 필수** (inqryDiv 없음) | 필터: `prcrmntMethd`, `insttLctNm`(기관소재지), `bizNm`, `bsnsTyCd`, `cnsttyDivNm`, `dtilPrdctClsfcNo`(물품), `agrmntYn`(물품) |

**응답 필드**

| 구분 | 필드 |
|---|---|
| 식별, 시기 | `orderPlanUntyNo`, `orderYear`, `orderMnth` **발주월**, `orderPlanSno`, `orderOrd`, `nticeDt` 게시일시 |
| 기관 | `orderInsttCd/Nm`, `totlmngInsttNm`, `jrsdctnDivNm`, `deptNm`, `ofclNm`, `telNo` |
| 사업, 방법 | `bizNm` **사업명**, `bsnsDivNm`, `bsnsTyNm`, `prcrmntMethd` 조달방식, `cntrctMthdNm` |
| 금액 | **`sumOrderAmt` 합계발주금액**, `orderContrctAmt`, `orderGovsplyMtrcst`, `orderEtcAmt`, `sumOrderDolAmt` |
| 공사 | `cnstwkRgnNm`, `cnsttyDivNm`, `cnstwkPrdCntnts` 공사기간, `cnstwkMngNo` |
| 품목, 규격 | `prdctClsfcNo/Nm`, `dtilPrdctClsfcNo`, `specItemNm1~5` / `specItemCntnts1~5`, `usgCntnts`, `qtyCntnts`, `unit`, `specCntnts` |
| 연계, 상태 | **`ntceNticeYn` 공고게시여부**, **`bidNtceNoList` 입찰공고번호 목록**, `agrmntYn`, `bdgtDivCd`, `rmrkCntnts`, `chgDt` |

- 최대 조회기간은 **확인 못함**(26.11.20 조정 공지만 있음).

## 6. 사용자정보서비스 (`/ao/UsrInfoService02`): 회사 프로필 자동 채움
| 오퍼레이션 | inqryDiv (비공식) | 필수와 형식 | 응답 필드 |
|---|---|---|---|
| `getPrcrmntCorpBasicInfo02` | 1 등록일 기준, 2 변경일 기준, 3 **사업자등록번호** | inqryDiv. 선택: `bizno`, `corpNm`, 기간(YYYYMMDDHHMM, 1과 2일 때 필수) | `bizno`, `corpNm`, `ceoNm`, `adrs`, `dtlAdrs`, `zip`, **`rgnCd`/`rgnNm` 지역**, `mnfctDivCd/Nm` 제조구분, `corpBsnsDivCd/Nm` 업체업무구분, `hdoffceDivNm` 본사구분, `emplyeNum` 종업원수, `opbizDt` 개업일시, `esntlNoCertRgstYn`, `telNo`, `faxNo`, `hmpgAdrs`, `rgstDt`, `chgDt` |
| `getPrcrmntCorpIndstrytyInfo02` | 1 **사업자등록번호**, 2 시스템등록일, 3 시스템변경일 | inqryDiv, `bizno` | `bizno`, **`indstrytyCd` 업종코드**, **`indstrytyNm`**, `indstrytyStatsNm` 업종상태명, `rprsntIndstrytyYn` 대표업종여부, `vldPrdExprtDt` 유효기간 만료일시, `rgstDt`, `chgDt` |
| `getPrcrmntCorpSplyPrdctInfo02` | 1 사업자등록번호, 2 등록일, 3 변경일 | inqryDiv, `bizno` | 세부품명, 세부품명번호, 대표품명여부 (data.go.kr 설명 기준). 영문 필드명은 **확인 못함** |
| `getUnptRsttCorpInfo02` (부정당제재) | 1 사업자등록번호, 2 제재시작일자 | inqryDiv. 1이면 bizno 필수 | `bizno`, `corpNm`, `rsttBgnDate`, `rsttEndDate`, `rsttPrdDayNum`, `rsttPrdMonthNum`, `rsttProgrsNm`, `insttNm`, `lawordNm`, `lawordArtclClause` |
| `getDminsttInfo02` (수요기관) | 1 등록일, 2 변경일, 3 사업자등록번호 | inqryDiv | `dminsttCd`, `dminsttNm`, `rgnCd`, `rgnNm`, `adrs`, `jrsdctnDivNm`, `insttTyCdLrgclsfcNm` 등 |

- 참가자격 비교 방법: 업종정보의 `indstrytyCd`/`indstrytyNm`과 기본정보의 `rgnNm`을, 공고의 `permsnIndstrytyList`/`lcnsLmtNm`/`prtcptPsblRgnNm`과 맞춰 봅니다.
- 직접생산확인, 중소기업 구분 필드는 **없음**.

## 7. 업종 및 근거법규서비스 (`/ao/IndstrytyBaseLawrgltInfoService`)
| 오퍼레이션 | 요청변수 (모두 선택) | 응답 필드 |
|---|---|---|
| `getIndstrytyBaseLawrgltInfoList` | `indstrytyClsfcCd`, `indstrytyCd`, `indstrytyNm`, `indstrytyUseYn`, `inqryBgnDt/EndDt` | `indstrytyClsfcCd/Nm` 업종분류, **`indstrytyCd`/`indstrytyNm`**, `indstrytyUseYn`, `baseLawordNm` 근거법령, `baseLawordArtclClauseNm`, `baseLawordUrl`, `rltnRgltCntnts` 관련규정, **`inclsnLcns` 포함면허**, `indstrytyRgstDt`, `indstrytyChgDt` |

- 용도: 업종코드와 업종명 마스터 테이블. 면허제한명을 업종코드로 바꾸고 포함면허 관계를 판정하는 데 씁니다.

## 남은 확인 사항 (실제 호출로 검증 필요)
1. `permsnIndstrytyList`, `lcnsLmtNm`, `opengCorpInfo`, `corpList`, `dminsttList`, `bidNtceNoList`의 문자열 구분자와 형식
2. `ntceKindNm`, `progrsDivCdNm`, `opengRsltDivNm`의 가능한 값 목록
3. 같은 `lmtGrpNo` 안과 그룹 사이의 AND/OR 의미
4. 발주계획 최대 조회기간과 운영계정 일일한도
5. 우리 키가 02 없는 `/ad/BidPublicInfoService`에서도 유효한지, 다른 6개 서비스에 활용신청이 되어 있는지

## 출처 URL
- 공식 swagger와 md:
  - https://www.data.go.kr/data/15129394/openapi.do
  - https://www.data.go.kr/data/15129397/openapi.do
  - https://www.data.go.kr/data/15129427/openapi.do
  - https://www.data.go.kr/data/15129437/openapi.do
  - https://www.data.go.kr/data/15129462/openapi.do
  - https://www.data.go.kr/data/15129466/openapi.do
  - https://www.data.go.kr/data/15129467/openapi.do
  - 각 페이지의 `?format=md` 버전
- inqryDiv 코드값 (비공식): https://github.com/ChangooLee/mcp-kr-g2b (`src/mcp_kr_g2b/specs/{bid,scsbid,contract,prestd,order_plan,user_info}.json`)
- 이전 조사 (journal 'g2b-apis'): https://github.com/opethianist-stack/policy-fit/pull/66 (7일 초과 시 resultCode 07), https://github.com/JinhyeokKo/bid-mcp
- 작업 파일 (파싱 결과 원본): `C:\Users\wlsau\AppData\Local\Temp\claude\s\690436268581\scratchpad\g2b\summary.txt`