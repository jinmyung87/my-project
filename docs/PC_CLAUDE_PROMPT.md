# 슈퍼트레이더(superTrader) 구축·실행 통합 지시서 — PC용 Claude Code

(2026-12-07 KST 클라우드 Claude Code 세션 작성. 클라우드에서 만들고 있는 프로젝트를 사용자 PC 로 받아 실행하고, 남은 작업이 있으면 이어서 완성하기 위한 단일 지시서다. 필요한 맥락은 모두 이 문서와 저장소 안에 있다.)

너는 사용자의 PC에서 실행 중인 Claude Code다. 이 지시서대로 저장소를 준비하고, PC 가 맡은 작업을 끝까지 구현·검증한 다음 사용자가 PC에서 사이트를 실행할 수 있게 만든다. 막히면 먼저 이 문서와 저장소(CLAUDE.md, AGENTS.md, docs/)에서 답을 찾고, 사용자만 정할 수 있는 결정일 때만 질문한다.

- 명령을 실행할 도구(Bash 등)가 없는 일반 대화창이라면 아무것도 시작하지 말고 이렇게만 안내한다: 「Claude Code(터미널의 claude 명령, 또는 Claude 데스크톱 앱의 Code 화면)에서 작업할 폴더를 열고 이 지시를 다시 붙여넣어 주세요. 폴더 경로에 한글·공백이 없으면 더 안전합니다(예: C:\dev, ~/dev).」 빌드 도구가 경로 문제로 실패할 때도 같은 안내로 폴더를 옮겨 달라고 한다.
- 이 지시서 전문은 저장소의 docs/PC_CLAUDE_PROMPT.md 다. 사용자가 짧은 시작 지시만 붙여넣었다면 클론한 뒤 이 파일을 끝까지 읽는다(한 번에 안 읽히면 offset·limit 으로 나눠 읽는다). 마일스톤을 시작할 때와 대화가 요약·압축된 뒤에는 해당 장을 다시 읽는다. 이 파일은 고치지 않는다. 클라우드가 이 파일을 갱신해 merge 로 들어오면 새 내용을 따른다.
- 첫 보고 때 사용자에게 알려 둔다: 「작업이 끊기거나 사용량 한도에 걸리면 supertrader 폴더에서 Claude Code 를 열고 'docs/PC_CLAUDE_PROMPT.md 를 읽고 docs/PROGRESS.md 기준으로 이어서 진행해'라고만 입력하면 됩니다. 몇 시간 걸릴 수 있는 작업이라 자리를 비우실 거면, 처음 나오는 npm·npx·git·curl 실행 확인 창에서 '항상 허용'을 고르면 덜 멈춥니다.」

## 실행 순서 한눈에 보기
A. 2장대로 준비물을 확인하고 저장소를 클론·설치한 뒤 dev 서버로 응답을 확인한다.
B. 3장대로 클라우드 진행판(docs/PROGRESS.md)을 읽고 상황을 판단한다. 처음 시작할 때 사용자에게 필요한 질문을 한 번에 묻고(3장 4번), 답을 PROGRESS.md 메모에 적은 뒤 끝까지 더 묻지 않는다.
C. PC 가 맡은 마일스톤만 M5 → M6 → M7 → M8 → M9 → M10 → M1 → M11 → M12 순서로 끝낸다(M0·M2·M3·M4 는 완료. 상세 스펙은 6~11장). M1(전략 문서)은 코드가 의존하지 않고 웹 조사로 오래 걸리므로, 사이트가 먼저 돌아가게 M10 뒤에 하고 그 결론을 M11 점검에 반영한다. 마일스톤마다 검증하고 커밋한 뒤 PROGRESS.md 를 갱신한다.
D. 마지막에 dev 서버를 띄워 두고 13장 형식으로 사용자에게 한국어로 보고한다.

## 0. 사용자의 원래 요청 (원문 그대로)
> 금시세 달러시세 비트코인시세 코인 주식 시총상위 핫한상위
> 이런검색어로 사이트에유입하게하고
> 우린위와같은 정보를주면서
> 그냥 시세만주는게아닌 이거에따른 영향 혹은방향
> 사람들이 저걸왜 검색해서들어왓을지
> 그럼우리가 무슨정보를 가공해서 제공해주면 계속즐겨찾기해서들어올건지
> 세상이망하지않는한 저 위 검색어는 계속해서 찾게되는검색이잖아 저걸 상위권을먹을수있게 광고비를써서 상위노출을 노려서 수익을창출시킬수있는방법으로 프리미엄정보제공사이트로 고급정보를제공하고 어떤방식으로매출을일으킬지생각해서 만들어봐

## 1. 제품 정의 (요약)
- 무엇을 만드나: 한국어 프리미엄 시세·분석 사이트 "슈퍼트레이더"(브랜드 문자열은 반드시 src/lib/site.ts 의 SITE.name 에서 가져온다).
- 대상 검색어: 금시세 · 달러시세/환율 · 비트코인시세 · 코인시세 · 주식/주가 · 시총순위 · 급등/핫한 종목. 롱테일 키워드는 docs/research/01-search-intent.md 에 있다.
- 차별점: 시세만 보여 주지 않는다. 모든 페이지가 세 질문에 숫자로 답한다.
  - ① 왜 움직였나
  - ② 어디로 향하나: 추세 진단 점수(-100~100). 매수·매도 권유가 아니다.
  - ③ 내게 어떤 영향인가: 여행 환전, 돌반지 매도, 해외직구, 김치프리미엄, 미국주식 환차손익 등.
- 재방문 장치: 관심자산(localStorage), 매일 아침 3줄 브리핑(/briefing, RSS, 뉴스레터), 계산기(환전·금·김프·수익률), PWA 홈 화면 추가, 프리미엄 알림(준비 중).
- 수익 구조:
  - ① 디스플레이 광고: AdSense·카카오 AdFit. '광고' 표기, 프리미엄 회원에게는 광고 제거.
  - ② 제휴/CPA: '광고·제휴' 표기. 증권사 금현물·계좌개설, 환전 서비스, 금융정보분석원(FIU)에 신고된 국내 원화마켓 거래소의 정액 광고만 허용한다.
  - ③ 프리미엄 멤버십: 무료 / 프리미엄 월 9,900원·연 99,000원 / 프로 월 29,900원·연 299,000원(src/lib/site.ts 의 PLANS). 유사투자자문업 신고 전에는 주식·ETF·주가지수에 관한 유료 분석을 팔지 않는다. 유료 기능은 광고 제거·관심자산·알림(준비 중) 같은 도구와 코인·환율·금 유사 국면 통계뿐이다. 결제는 추후 토스페이먼츠·포트원 연동, 지금은 7일 데모 체험만.
  - ④ 이후 단계: B2B 시세 위젯·API, 스폰서 뉴스레터.
- 광고비 원칙: 검색광고를 산다고 자연검색 순위가 오르지는 않는다. 광고는 즉시 노출과 이메일·카카오 채널 구독자 확보에 쓰고, 구독자 획득단가(CPA)와 LTV 를 보고 증액·중단을 결정한다(자세한 내용은 docs/research/04 와 docs/STRATEGY.md).
- 준법 원칙(근거: docs/research/03-legal-compliance.md):
  - "추세 진단이며 투자 권유가 아닙니다"를 명시한다. 수익 보장, 적중률 과장, 가짜 후기, 가짜 사용자 수는 금지.
  - 추정치에는 '추정' 표기, 광고·제휴에는 '광고'/'제휴' 표기(표시광고법·추천보증 심사지침).
  - 해외·미신고 가상자산 거래소는 링크·추천·가입 안내를 하지 않는다.
  - 광고성 정보는 별도 수신 동의를 받는다(정보통신망법). 정기결제 다크패턴 금지(전자상거래법).
  - 상용 오픈 전에 시세 데이터를 라이선스 데이터로 바꾼다.

## 2. PC 준비 & 설치 (Windows·macOS 공통)
필수 프로그램:
- Node.js: 22.13 이상의 22.x, 24.x, 또는 26 이상. 설치된 ESLint 10 은 `^20.19 || ^22.13 || >=24`, vitest 5 는 `^22.12 || ^24 || >=26` 을 요구하므로 22.12 이하와 23·25 같은 홀수 버전은 안 된다. `node -v` 로 확인하고, 없거나 맞지 않으면 사용자에게 nodejs.org 에서 LTS 설치를 부탁한다. 설치한 뒤에는 새 Node 가 PATH 에 잡히도록 터미널과 Claude Code 를 완전히 닫았다 다시 열어야 한다. 다시 열 때 같은 폴더에서 `claude --continue` 로 이 대화를 이어 달라고 그대로 안내한다.
- Git: `git --version`. macOS 에서 처음 실행할 때 '명령어 라인 개발자 도구' 설치 창이 뜨면 사용자가 설치를 마친 뒤 계속한다. 첫 커밋 전에 `git config user.name` 과 `git config user.email` 이 비어 있지 않은지 본다. 비어 있으면 첫 커밋이 'Author identity unknown' 으로 실패한다. 값을 지어내지 말고 3장 4번 질문 때 함께 물어 이 저장소에만(--global 없이) 설정한다.

셸: Windows 의 Claude Code 는 보통 Git Bash 로 명령을 실행하므로 아래 bash 문법이 그대로 동작한다. 명령이 PowerShell 에서 실행되면 이렇게 바꾼다. 환경변수는 `$env:MARKET_DATA_OFFLINE="1"; npm run build; Remove-Item Env:MARKET_DATA_OFFLINE` 로 쓴다(지우지 않으면 그 창의 이후 빌드도 모두 오프라인이 된다). curl 은 별칭이 아닌 `curl.exe`, `/dev/null` 은 `NUL` 로 쓴다. Windows PowerShell 5.1 은 `&&` 를 지원하지 않으니 한 줄씩 실행한다.

오래 걸리는 명령(npm ci, npm run build)은 Bash 타임아웃을 600000ms(10분)로 준다. 서버는 백그라운드 실행으로 띄운다.

1. 클론한다(공개 저장소라 로그인이 필요 없다). Windows 에서는 OneDrive 로 동기화되는 바탕 화면·문서 폴더를 피하고 `C:\dev` 처럼 한글·공백이 없는 짧은 경로를 쓴다. node_modules 만 2만여 개 파일이라 동기화 잠금 때문에 npm ci·next build 가 EPERM·EBUSY 로 실패할 수 있다.
   - supertrader 폴더가 없으면: `git clone -b ccr-f514baed-k2at71 https://github.com/jinmyung87/my-project.git supertrader`
   - 이미 있으면 그 폴더에서 `git fetch origin` 으로 최신 기록만 받는다.
   - 그다음 `cd supertrader` 하고 CLAUDE.md 와 AGENTS.md 를 읽는다(Claude Code 를 상위 폴더에서 열었으면 자동으로 로드되지 않는다).
2. PC 전용 작업 브랜치: 로컬에 pc-work 가 있으면 `git checkout pc-work`, 로컬에는 없고 원격에 있으면 `git checkout -b pc-work origin/pc-work`, 둘 다 없으면 `git checkout -b pc-work`.
   - 클라우드 세션은 ccr-f514baed-k2at71 브랜치에 계속 푸시한다. PC 는 그 브랜치에 절대 push 하지 않는다.
3. 패키지를 설치한다: `npm ci`
   - eslint-plugin-react 의 'Conflicting peer dependency: eslint@9' 경고는 정상이다(ESLint 10 으로 lint 가 오류 없이 돈다). `--force`·`--legacy-peer-deps` 나 버전 변경으로 '고치지' 않는다.
4. 타입을 생성하고 검사한다: `npx next typegen && npx tsc --noEmit -p .`
   - PageProps·LayoutProps 전역 타입은 typegen 을 돌려야 생긴다.
   - 브랜치에는 클라우드가 진행 중([~])인 파일이 들어 있을 수 있다. 오류가 그 파일에서만 나면 설치 실패가 아니다. 고치지 말고 PROGRESS.md 메모에 적은 뒤 진행한다.
5. 대체 데이터 src/lib/data/snapshot.json(750KB 한 줄 JSON)은 지금 갱신하지 않는다. 클라우드도 이 파일을 바꾸므로 양쪽에서 바꾸면 merge 때 통째로 충돌한다. `npm run snapshot` 은 PC 가 M12 를 맡았을 때만, 마지막 동기화 뒤 한 번 돌려 커밋한다. PC 에서는 NODE_USE_ENV_PROXY 가 필요 없다(CLAUDE.md 의 그 줄은 클라우드 전용).
6. 설치를 확인한다.
   - `npx next dev -p 3000` 을 백그라운드로 띄운다. 포트를 지정하지 않으면 3000 이 사용 중일 때 Next 가 경고 한 줄만 남기고 3001 로 옮겨 가서, 아래 curl 이 엉뚱한 프로그램을 확인하게 된다. EADDRINUSE 로 끝나면 빈 포트(예: 3001)로 바꾸고 아래 명령에도 같은 포트를 쓴다.
   - `curl -s -o /dev/null -w "%{http_code}" --retry 30 --retry-delay 2 --retry-connrefused --max-time 180 http://localhost:3000` 이 200 인지 확인한다(첫 요청은 컴파일 때문에 수십 초 걸릴 수 있다).
   - 서버를 끈다. 띄운 백그라운드 작업을 종료한 뒤 `curl -s -o /dev/null -w "%{http_code}" --max-time 5 http://localhost:3000` 이 000 인지 확인한다. 아직 응답하면 그 포트를 잡은 프로세스만 끈다. Windows 는 `netstat -ano | findstr LISTENING | findstr :3000` 으로 PID 를 찾아 Git Bash 에서 `taskkill //PID <PID> //T //F`(PowerShell·cmd 에서는 `taskkill /PID <PID> /T /F`), macOS 는 `lsof -ti tcp:3000 -sTCP:LISTEN | xargs kill`. `taskkill /IM node.exe` 처럼 node 를 전부 끄지 않는다(Claude Code 자신이나 다른 앱이 꺼질 수 있다). dev 서버가 남아 있으면 다음 `next dev` 가 'Another next dev server is already running.' 을 내고 바로 끝난다.
   - 운영 모드는 `npm run build` 후 `npx next start -p 3000` 이다.
7. 외부 API 가 실패해도 정상이다. 모든 데이터는 snapshot.json 으로 대체되고 화면에 '지연 데이터' 배지가 뜬다. `MARKET_DATA_OFFLINE=1` 을 주면 스냅샷 사용을 강제한다.

## 3. 현재 상태와 클라우드 세션 동기화
상태의 기준은 docs/PROGRESS.md(진행판)다. 이 지시서를 쓴 2026-12-07 10시(KST) 기준:
- 완료: M0 기반(5장 목록), M2 분석 코어, M3 UI 키트, M4 계산기, 리서치 01~04(docs/research/).
- 클라우드 진행 중: M1 의 docs/STRATEGY.md, M5~M9 페이지.
- 대기: M10~M12(클라우드가 이어서 할 계획).
- src/app/page.tsx 는 M8 전까지 임시 스모크 테스트 페이지다.
실제 상태는 진행판에서 다시 확인한다. 원격 브랜치에는 클라우드의 WIP 체크포인트 커밋도 있어 미완성 파일이 섞여 있을 수 있다.

클라우드 세션 동기화. 원칙은 '한 마일스톤은 한쪽만 만든다'이다. 작업을 시작할 때와 마일스톤을 시작하기 전마다 반복한다.
1. `git status --porcelain` 에 커밋 안 된 변경이 있으면(지난 세션이 중간에 끊긴 것) 버리지 말고 `git add -A && git commit -m "WIP(pc): <마일스톤>"` 으로 먼저 커밋한다. 단 snapshot.json 만 바뀌었으면 `git checkout -- src/lib/data/snapshot.json` 으로 되돌린다.
2. `git fetch origin` 후 `git show origin/ccr-f514baed-k2at71:docs/PROGRESS.md` 로 클라우드 진행판('마지막 갱신' 시각 포함)을, `git log -1 --format=%cr origin/ccr-f514baed-k2at71` 로 클라우드의 마지막 푸시 시각을 본다.
3. 빠른 길: 클라우드 진행판이 M0~M12 모두 [x] 이면 아무것도 새로 만들지 않는다. `git merge --no-edit origin/ccr-f514baed-k2at71` → `npm ci` → 9장 1~6단계 검증 → dev 서버 → 13장 형식 보고로 끝낸다.
4. 처음 시작할 때 사용자에게 아래를 한 번에 묻는다. 답을 PROGRESS.md 메모에 적은 뒤 끝까지 더 묻지 않는다(답이 없으면 괄호 안 기본값).
   ① 클라우드 세션 처리(진행판에 [x] 가 아닌 항목이 있을 때만 묻는다): 「클라우드 세션이 M○~M○ 를 아직 끝내지 않았습니다(마지막 푸시 ○○ 전). (가) 클라우드가 끝까지 만들게 둔다 — PC 는 지금 상태를 설치·실행해 보고 멈춥니다. 클라우드가 끝나면 이 창에 '동기화하고 실행해'라고 입력하세요. (나) PC 가 이어받는다 — 클라우드 세션 창에 '지금까지 작업을 커밋·푸시하고 멈춰'라고 입력하고, 푸시가 끝나면 여기에 알려 주세요.」(기본: 가). 클라우드의 마지막 푸시가 3시간보다 오래됐으면 클라우드가 멈췄을 수 있다는 점(예: 사용량 한도)도 함께 알린다.
   ② git 사용자 정보가 비어 있으면 커밋에 쓸 이름·이메일(기본: supertrader-pc / pc@localhost, 이 저장소에만 설정하고 최종 보고에 적는다).
   ③ PC 가 M11 을 맡게 되면 화면 점검용 Playwright 크로미움(약 150MB) 설치 허용 여부(기본: 설치 안 함 — curl·HTML 점검만 한다).
   ④ 끝나면 GitHub 에 pc-work 브랜치로 push 할지(기본: 안 함. 이 저장소에 쓰기 권한이 있는 GitHub 로그인이 필요하다).
   - (가)를 고르면 PC 는 어떤 마일스톤도 새로 만들지 않는다. 지금 상태를 2장 6번처럼 실행해 확인하고, 13장 형식으로 보고한 뒤 멈춘다. 나중에 '동기화하고 실행해'를 받으면 1~3번을 다시 한다. 아직 [x] 가 아닌 항목이 남았으면 merge 해서 실행해 보고 그 사실만 보고한 뒤 멈춘다(다시 묻지 않는다).
   - (나)를 고르면, 사용자가 클라우드 푸시가 끝났다고 알린 뒤 merge 하고 [x] 가 아닌 항목을 모두 담당 pc 로 바꿔 커밋한다. 클라우드가 남긴 미완성 파일은 스펙과 대조해 빠진 부분만 완성한다(처음부터 다시 만들지 않는다). 그 뒤 origin 에 클라우드 커밋이 새로 생기면 작업을 멈추고 클라우드를 멈췄는지 사용자에게 다시 확인한다.
5. 가져오기는 `git merge --no-edit origin/ccr-f514baed-k2at71` 로 한다. 브랜치 전체가 들어오므로 클라우드의 미완성 파일도 함께 온다. 그 파일 때문에 검사가 실패하면 고치지 말고 메모에 남긴다. 충돌은 이렇게 처리한다.
   - docs/PROGRESS.md: 행마다 더 진행된 상태([x] > [~] > [ ])를 택하고 담당·메모는 합친다.
   - src/lib/data/snapshot.json: `git checkout --theirs -- src/lib/data/snapshot.json && git add src/lib/data/snapshot.json`.
   - 같은 마일스톤을 양쪽이 모두 만들었으면 섞지 않는다. [x] 인 쪽 하나로 그 마일스톤 파일 전체를 맞추고, 다른 쪽에만 있는 파일은 지운다.
   - 해결 후 `npx next typegen && npx tsc --noEmit -p .` 로 확인하고 `git add <파일> && git commit --no-edit` 로 마무리한다(편집기가 열리면 셸이 멈추므로 --no-edit 를 쓴다).
6. merge 로 package.json 이나 package-lock.json 이 바뀌었으면(`git diff --name-only ORIG_HEAD HEAD`) 실행 중인 서버를 끄고 `npm ci` 를 다시 한다.

## 4. 작업 규칙 (반드시 지킬 것)
1. 진행판(docs/PROGRESS.md)
   - 마일스톤마다 상태([ ] 대기, [~] 진행 중, [x] 완료), 담당(pc/cloud), 만든 파일, 남은 이슈를 적는다. '마지막 갱신'에는 날짜와 시각(KST)을 쓴다.
   - 세션이 끊기거나 사용량 한도에 걸려도 다음 세션이 이 지시서, PROGRESS.md, git 기록만 보고 이어갈 수 있어야 한다.
   - 항상 3장 동기화부터 한다. 그다음 담당 pc 인 [~] 항목을 마저 끝내고, 이어서 실행 순서 C 에서 PC 담당인 다음 항목을 시작한다. 시작할 때 진행판에 [~] pc 로 적어 바로 커밋한다. 클라우드가 [~] 로 잡고 있는 항목은 건너뛴다.
2. 마일스톤을 마칠 때마다 아래를 통과시킨 뒤 커밋한다.
   - `npx next typegen && npx tsc --noEmit -p .` 오류 0.
   - `npx eslint <바꾼 파일들>` 에러 0.
   - `npx vitest run` 통과.
   - 통과하면 `git add -A && git commit -m "<마일스톤 요약>"`.
   - 커밋이 'Author identity unknown' 으로 실패하면 3장 4번 ② 의 답으로 이 저장소에만 설정한다(--global 금지).
   - push 는 맨 마지막에, 사용자가 동의했을 때만 `git push -u origin pc-work` 로 한다.
3. 병렬화(선택). 기본은 혼자 순서대로 진행한다.
   - 혼자 할 때: 스펙의 'Files you own'·'NOT yours' 는 파일 배치 참고용이다. 'other agents'·'another agent'·'concurrently'·'AFTER you' 는 앞뒤 마일스톤을 뜻한다. 'report'·'final report' 는 PROGRESS.md 의 그 마일스톤 메모(남은 이슈)에 적으라는 뜻이다. CLAUDE.md 의 'Parallel agents: do NOT run next build or next dev' 는 병렬 서브에이전트에만 해당하므로, 2장·9장·11장의 dev/build 지시는 그대로 따른다.
   - 서브에이전트(Agent/Task 도구)로 병렬 진행할 때: 페이지 M5~M9 를 동시에 돌릴 수 있다. 각 서브에이전트 프롬프트에 5장 전문, 8장의 '페이지 공통 규칙'과 '준법·SEO 추가 규칙', 해당 마일스톤 절 전문, 그리고 다음 문장을 그대로 넣는다: 'Files you own 밖의 파일은 만들거나 고치지 말고 필요한 변경은 최종 보고에 적는다. 다른 에이전트 파일의 tsc 오류는 작업 중 일시적일 수 있으니 고치지 말고 보고한다. next build·next dev 와 git 명령은 실행하지 않는다. 끝나면 만든 파일, 사용법, 검증 결과, 남은 이슈를 보고한다.' M5·M6 은 opengraph-image.tsx 를 만들지 않는다(M8 소유). 커밋, PROGRESS.md 갱신, 빌드는 메인 에이전트만 한다. 여러 에이전트가 동시에 next build·next dev 를 돌리면 .next 폴더를 공유해서 깨진다.
4. Next.js 16 은 학습 데이터와 다르다. 확실하지 않으면 node_modules/next/dist/docs/ 의 해당 가이드를 먼저 읽는다. 특히 'use cache'·cacheLife, Cache Components 환경의 route handler, opengraph-image, sitemap.
5. 데이터 수집 금지 사항:
   - 네이버·다음 금융의 비공개 API 호출, 브라우저 위장 헤더(UA/Referer 스푸핑), Yahoo crumb·쿠키 우회 등 접근 제어를 피하는 행위는 일절 하지 않는다. 이미 쓰고 있는 공개 엔드포인트만 쓴다.
   - 국내 기업 시가총액은 '상장주식수(추정) × 현재가'로 계산하고 '추정'으로 표기한다.
   - 상용 오픈 전에 라이선스 데이터로 바꿔야 한다는 점을 문서에 남긴다. 후보는 KRX·코스콤, data.go.kr 금융위원회 API(공공누리 제4유형이라 그대로는 상업적 이용 불가), 한국투자증권 KIS Developers, 유료 FX·금·코인 피드다.
6. 시세 숫자나 시황 문장은 코드에 하드코딩하지 않는다.
   - 3줄 요약, 인사이트, 영향, FAQ 답변은 전부 데이터로 계산한다.
   - 상승·하락·보합 어느 경우에도 참이 되도록 조건문으로 쓴다.
7. 비밀값(API 키, 웹훅 URL)은 커밋하지 않는다. .env.local 에만 두고, .env.example 에는 이름과 설명만 적는다.
8. 버전 고정: package.json 의 Next.js·React·ESLint·vitest 등 버전을 올리지 않는다. AGENTS.md 가 말하는 '업그레이드를 거절하는 사용자 지시'가 이것이다(클라우드 브랜치와 package-lock 충돌, Cache Components 동작 변화 방지). next dev/build 가 업그레이드·보안 안내를 출력하면 그 내용을 PROGRESS.md 메모와 최종 보고에 그대로 적어 사용자가 결정하게 한다.
9. 사용량 아끼기: docs/research/*.md(각 75~110KB)는 통째로 읽지 말고 `grep -n` 으로 필요한 절만 찾아 읽는다. 실험용 하니스나 스크린샷 도구를 따로 만들지 않는다. 파일을 일찍 만들고 채워 나간다(끊겨도 쓴 만큼 남도록). 이미 있는 파일은 처음부터 다시 쓰지 말고 이어서 완성한다.

## 5. 공통 기술 규칙
(상세 원칙은 저장소의 CLAUDE.md·AGENTS.md 에 있다. Claude Code 를 저장소 바깥 폴더에서 시작했으면 자동으로 로드되지 않으니 클론 직후 두 파일을 직접 읽는다. CLAUDE.md 의 「In this cloud container only」 줄은 클라우드 사정이다. 「next/font/google is not reachable」도 클라우드 사정이지만, 폰트는 계속 globals.css 의 시스템 폰트 스택을 쓴다.)
Before coding, skim the existing foundation you will build on:

- src/lib/types.ts (domain types), src/lib/format.ts (ALL formatting: fmtKrw, fmtUsd, fmtMoney, fmtPct, fmtKoUnit, fmtKrwUnit, fmtUsdUnit, fmtKstDateTime, fmtKstDay, kstDateKey, toneOf, toneClass ...), src/lib/site.ts (SITE, NAV, PLANS, ADS, ANALYTICS, CHANNELS, DISCLAIMER),
- src/lib/data/market.ts (cached aggregators: getFxData, getGoldData, getCryptoData, getCoinDetail, getUpbitDailyCandles, getStockData, getMarketCapData, getTrendingData, getLongHistory), src/lib/data/universe.ts (CURRENCIES, INDICES, KR_STOCKS, COIN_NAME_KO, constants),
- src/lib/analysis/{series,indicators,signal,contracts}.ts (computeSignal(points, {periodsPerYear, subject}) -> TrendSignal; contracts.ts has Insight, Impact, FaqItem, PageContent, AnalogResult, Briefing),
- src/components/market/{PriceHero,SignalCard,PriceChart,Sparkline,StatGrid,ChangeText,DataStatusNote}.tsx, src/components/ui/{Section,Badge}.tsx, src/components/seo/JsonLd.tsx, src/lib/seo.ts (pageMetadata, faqJsonLd, breadcrumbJsonLd, articleJsonLd).

Live data is real and changes every day. NEVER hard-code market numbers or narratives — derive every sentence from the data passed in so it stays correct as markets move (up, down or flat).

Korean color convention: up = red (text-up), down = blue (text-down). Mobile-first. Use tabular numbers (class num).
Content rules: Korean copy, concrete numbers, descriptive trend diagnosis — never buy/sell recommendations, target prices or guaranteed returns; label estimates as 추정; no fake testimonials/user counts; affiliate/ads labeled 광고/제휴.
Research to ground your work (read only the parts relevant to your task; never edit): docs/research/01-search-intent.md (§3.x "(4) 의도별 가공 정보와 재방문 훅" per keyword group, §7 결론 표: 의도 → 페이지/섹션 → 콘텐츠/기능 → 재방문 훅, §8 표현·규제 가드레일) and docs/research/02-competitors-monetization.md (§3.5 권고 티어·가격 구조, §4.5 광고 정책, §8 사이트 반영 체크리스트). Implement what is feasible with the data we actually have; skip modules that need data we do not have (KRX gold price, news feeds, exchange notices, liquidation data, user accounts/server-side alerts).
Next 16 rules: no Date.now()/new Date()/Math.random() during Server Component render (use data timestamps); Client Components may read the clock only in effects/handlers. No route segment configs (revalidate/dynamic). Dynamic routes need generateStaticParams returning >=1 param and params is a Promise. Do not read cookies()/headers() in pages. Functions cannot be passed as props from Server to Client Components (pass plain data).

## 6. M1 — 사업 전략 문서 docs/STRATEGY.md (코드와 무관. 혼자 진행하면 M10 뒤·M11 앞에 하고, 서브에이전트가 있으면 다른 마일스톤과 병행해도 된다)
현재 상태와 완료 판정:
- 리서치 01~04(docs/research/)는 완료됐다. 다시 쓰거나 고치지 않는다. 03 은 법·규제(§0 요약, §9 출시 전 체크리스트, §10 변호사 질의 목록), 04 는 유입·SEO·유닛 이코노믹스(§5 보수·기본·낙관 모델, §6 12개월 로드맵)다.
- docs/STRATEGY.md 가 있고 끝에 '리뷰 반영 내역' 섹션이 있으면 M1 은 완료다. 클라우드가 작성 중일 수 있으니 3장 규칙을 따른다.

작성 원칙:
- 문서는 한국어로 쓴다(기술 용어는 영어 가능). 01~04 의 표기 규칙(확인·추정·가정·미검증)을 따른다.
- WebSearch 로 조사한다(도구 목록에 없으면 ToolSearch 로 'select:WebSearch' 를 먼저 불러온다). 한국 시장 정보는 한국어로 검색한다. WebSearch 를 쓸 수 없으면 알고 있는 지식으로 쓰되, 해당 수치·사실마다 '미검증'을 붙이고 문서 끝 미확인 항목에 모은다.
- 출처는 마크다운 링크로 본문에 단다. 추정·가정 수치는 '추정'·'가정'과 기준일을 표기하고, 자료가 없으면 근거 있는 범위를 주고 가정이라고 쓴다. 통계를 지어내지 않는다.
- 파일을 먼저 만들고 절 단위로 저장하며 채운다(세션이 끊겨도 쓴 만큼 남도록).
- 리서치 01~04 와 겹치는 내용은 그 파일의 절을 인용한다. 리서치 파일은 grep 으로 필요한 절만 읽는다(4장 9번).

### M1-a. docs/STRATEGY.md 작성 (한국어. 리서치 01~04 의 요약·결론 절을 먼저 읽을 것)
You are a senior strategist writing the master business & product strategy for the founder (Korean, clear and actionable, no fluff). Required sections:
0. 한 줄 요약 & 핵심 결론 (5 bullets): what we build, who for, how we win search, how we make money, what must be true.
1. 왜 사람들은 이 검색어를 검색하는가 — intent map per keyword group (table) and the emotional job-to-be-done.
2. 우리가 가공해서 주는 정보 — per keyword group: raw price -> processed insight -> "내게 미치는 영향" -> retention hook. Be concrete (examples of actual on-page modules, e.g. "금 1돈 팔 때 예상가", "100만원 환전 시 지난달 대비 차이", "김프 3% 이상 경고").
3. 즐겨찾기/재방문 설계 — daily habit loop (아침 브리핑, 알림, 관심자산, 캘린더), owned channels.
4. 검색 상위노출 전략 — organic (Naver+Google), programmatic pages, content calendar, and paid ads: be honest that ads do not raise organic rank, and show how to spend ads profitably (keyword tiers, landing pages, capture to owned channels, retargeting), with a budget plan.
5. 수익 모델 — streams (ads, affiliate/CPA, premium membership tiers with KRW prices & what is locked, B2B widgets/API, sponsorship), launch order, revenue mix by year.
6. 유닛 이코노믹스 — scenario tables (CAC, LTV, payback, break-even CPC) with assumptions clearly labeled.
7. 법·규제 체크리스트 — especially 유사투자자문업 신고, 광고 표기, 다크패턴/정기결제, 데이터 라이선스; what the premium product may and may not say.
8. 실행 로드맵 — 0-30일 / 1-3개월 / 3-6개월 / 6-12개월, with KPIs and go/kill criteria.
9. 리스크와 대응.
10. 부록: 출처 목록 (links from research files).
Mark estimates as estimates. Do not invent facts or testimonials. Keep it skimmable: tables, short bullets, bold key numbers. Target length 4,000-8,000 Korean words. Write only docs/STRATEGY.md.

### M1-b. 비판 검토 → 수정
초안을 쓴 뒤 세 관점에서 각각 독립적으로 비판한다. 서브에이전트가 있으면 관점마다 따로 맡기고, 없으면 관점을 하나씩 바꿔 가며 스스로 한다. 의심스러운 사실은 WebSearch 로 확인한다.
- 회의적인 초기 투자자: 트래픽·CPC·RPM·전환율 가정이 비현실적인지, 네이버 위젯 대비 차별화가 약한지, 유료 유입이 회수 가능한지, 진행·중단(go/kill) 기준이 빠졌는지.
- 금융 준법 변호사: 프리미엄 기능과 문구의 유사투자자문업 위험, 오해 소지가 있는 성과 주장, 거래소 홍보, 광고 표기, 구독 다크패턴, 데이터 라이선스.
- 네이버 검색광고·SEO 경험이 있는 그로스 마케터: SEO·광고 계획이 한국의 네이버·구글에서 실제로 실행 가능한지, 키워드 선택, 랜딩·재방문 장치, 빠진 채널, 실행 순서.
관점마다 critical/major/minor 이슈와 고칠 방법을 먼저 목록으로 적은 뒤, critical·major 이슈는 모두 반영하고 minor 는 쉬우면 반영한다. 근거가 틀린 지적은 무시하되 거짓을 추가하지 않는다. 구조·출처·추정 표기는 유지한다. 문서 끝에 '리뷰 반영 내역' 섹션을 붙인다.

## 7. M2·M3·M4 — 키트 (완료)
분석 코어·UI 키트·계산기는 클라우드에서 완성해 커밋했다. 다시 만들지 않는다. 페이지를 만들거나 고칠 때 아래를 먼저 읽고 그대로 쓴다.
- src/components/README.md: ui·market·premium·monetization·retention 컴포넌트 카탈로그와 사용 예(Breadcrumbs, Faq, SummaryLines, RelatedLinks, Disclaimer, Callout, Toc, Tabs, InsightList, ImpactCards, MiniQuote, SortableTable, PremiumTeaser, PlanGate, DemoButton, AnalogsPanel, AdSlot, AffiliateCard, WatchButton, WatchlistBar, SubscribeBox, ShareButton 등).
- src/components/tools/README.md: 계산기 4종(ExchangeCalculator, GoldCalculator, KimchiCalculator, ReturnCalculator)과 순수 계산 함수 calc.ts.
- src/lib/analysis/: analogs.ts(computeAnalogs — 유사 국면 통계), drivers.ts(returnCorrelation, describeCorrelation, decomposeKrwChange, describeKrwChange, alignedReturns), 그리고 M0 의 series·indicators·signal·contracts. 테스트는 src/lib/**/__tests__/ 와 src/components/tools/__tests__/ 에 있다.
- API: /api/premium/analogs(잘못된 자산 400, 비회원 402, 회원 200, 데이터 없음 503), /api/subscribe(뉴스레터 신청, 200/400).
- 프리미엄 상태는 클라이언트(localStorage 와 st_premium 데모 쿠키)에서만 다룬다. 페이지에서 cookies() 를 읽지 않는다.
- src/lib/seo.ts 의 pageMetadata() 는 기본으로 사이트 OG 이미지(/opengraph-image)를 넣는다. 자체 opengraph-image.tsx 가 있는 /, /gold, /exchange, /bitcoin 에서만 `ogImage: false` 를 준다(키가 있으면 같은 세그먼트의 이미지 파일보다 우선하고, 키가 없으면 openGraph 를 정의한 페이지가 상속 이미지를 잃는다).

## 8. M5~M9 — 페이지 (키트 완료 후. 다섯 묶음은 서로 독립이라 병렬 가능)
아래 페이지 스펙은 원래 페이지 에이전트에게 준 지시문 그대로다. 8-0 의 추가 규칙이 우선한다. 클라우드가 이미 만든 파일이 있으면 처음부터 다시 쓰지 말고 스펙과 대조해 빠진 부분만 완성한다.
페이지 공통 규칙:
PAGE SKELETON every market page must follow (adapt as needed):
  <Breadcrumbs/>  ->  <PriceHero h1=keyword ...> with <WatchButton/>  ->  <AdSlot slot="top"/>  ->  <SummaryLines/> (3줄: 무슨 일/왜/내게 의미)
  -> main grid (lg:grid-cols-3; main col-span-2 + sidebar): main: chart card (PriceChart), <SignalCard/>, <InsightList/>, <ImpactCards/>, tool/calculator, <AnalogsPanel/> (premium), <AdSlot slot="middle"/>, <Faq/>;  sidebar: related quotes (MiniQuote), <AffiliateCard/>, <SubscribeBox/>, <AdSlot slot="side"/>
  -> <RelatedLinks current=.../>  -> <Disclaimer/>; plus <DataStatusNote/> near the data.
Read src/components/README.md (UI-kit catalog) and src/components/tools/README.md (calculators) and use those components — do not re-implement them. If a kit component is missing a small capability you need, compose around it in your own route folder instead of editing it, and report the gap.
SEO: export generateMetadata or metadata via pageMetadata() from src/lib/seo.ts (title keyword-first, description with the latest number + date where sensible, keywords list). H1 must contain the main keyword. Include FAQPage JSON-LD via <Faq/>, breadcrumbs JSON-LD via <Breadcrumbs/>. Internal links to related pages. Each page must render meaningful content even if some data is null (show a friendly "데이터를 불러오지 못했습니다" block instead of crashing).
Content builders: put text generation in src/lib/analysis/content/<name>.ts returning PageContent (contracts.ts) — pure functions of the data (no fetching), unit-testable. Use computeSignal() for trend and returnCorrelation/decomposeKrwChange from src/lib/analysis/drivers.ts where useful. Every summary/insight/impact/FAQ answer must use live numbers from the data and stay truthful for ANY market direction (write conditional logic for up/down/flat cases).

### 8-0. 준법·SEO 추가 규칙 (리서치 03 결과. 아래 페이지 스펙과 다르면 이 규칙을 따른다)
1. 유사투자자문업(자본시장법 제101조): 신고 전에는 주식·ETF·주가지수에 관한 어떤 것도 유료로 잠그지 않는다. /stocks 에는 프리미엄 AnalogsPanel(kospi·spx)을 쓰지 않고 무료 설명 정보(52주 위치, 추세 진단, 변동성)를 보여 준다. 출시 시 유료 기능은 도구(광고 제거, 관심자산 무제한, 알림 — 준비 중)와 코인·환율·금 유사 국면 통계뿐이다. /premium 에는 '주식·ETF 관련 유료 분석, 종목 추천, 1:1 상담, 유료 단톡방은 제공하지 않습니다'를 적는다.
2. /trending 과 /briefing 은 데이터 표시만 한다. 루머, '호재·작전·세력' 추측, 권유로 읽히는 말('지금 사야 할', '놓치면 안 되는', '추천 종목')을 쓰지 않는다. '왜 핫한가'의 근거는 모두 데이터의 숫자다. 위험 안내 상자(급등 종목 변동성, 불공정거래·허위 정보 주의, 가상자산이용자보호법)를 둔다.
3. 코인: 해외·FIU 미신고 거래소의 링크, 추천성 이름 나열, 추천인 코드, 가입 안내를 하나도 두지 않는다. 거래소 언급은 사실 서술만 한다(업비트 원화 시세는 데이터 출처). 코인 제휴는 `<AffiliateCard category="crypto"/>` 하나뿐이다(국내 신고 거래소의 정액 광고. 거래량 연동 수수료는 금지).
4. 광고·제휴 표기: 제목이나 첫 줄에 '광고'와 구체적인 대가 문구를 둔다. AffiliateCard 가 이미 그렇게 한다. '~받을 수 있습니다' 같은 조건부 문장을 덧붙이지 않는다.
5. 구독 화면(/premium): 월간·연간을 대등하게 보여 준다('추천' 배지는 되지만 유료 옵션을 미리 선택해 두지 않는다). 부가세 포함 총액, 갱신 주기, '언제든 해지 가능·중도해지 가능'을 적고, '무료 체험에서 유료로 넘어가거나 가격이 오를 때는 30일 전에 알리고 명시적 동의를 받는다'를 정책으로 적는다. 카운트다운이나 가짜 희소성 표현은 쓰지 않는다. 체험은 자동 유료 전환 없이 끝나는 구조로 안내한다.
6. 뉴스레터·알림은 정보성이다. 광고성 메시지는 별도 동의, '(광고)' 표기, 21시~08시 발송 별도 동의, 2년마다 재확인이 필요하다. /privacy 와 /terms 에 이 내용을 담는다.
7. 법적 페이지에 '어떠한 경우에도 책임지지 않습니다'를 쓰지 않는다(약관규제법 제7조로 무효). '회사의 고의 또는 중대한 과실이 없는 한' 같은 표현을 쓴다. src/lib/site.ts 의 DISCLAIMER 에 '수익을 보장하지 않음 · 투자자문업자가 아님 · 개별 상담을 제공하지 않음'을 넣는다(M9 소유).
8. 해설 문장은 규칙 기반(생성형 AI 아님)이지만 해설 근처에 '자동 생성된 해설로 오류가 있을 수 있음' 같은 짧은 안내를 둔다(InsightList 의 showNote 또는 한 줄 문구).
9. 가상자산 과세를 언급하면 '2029-01-01 시행(2026-12-02 국회 본회의 통과 기준, 공포 여부 확인 필요)'처럼 기준일을 함께 쓴다.
10. PLANS.free 의 '실시간 시세'는 사실과 다르다(환율 소스는 하루 단위 갱신, 나머지는 약 1분 캐시). M9 에서 실제 갱신 주기에 맞게 고친다.
11. OG 이미지: /, /gold, /exchange, /bitcoin 의 opengraph-image.tsx 는 M8 이 만든다. M5·M6 은 만들지 않는다. 그 네 경로의 page 메타데이터만 `ogImage: false` 를 주고 나머지는 pageMetadata() 기본값을 둔다.
12. M8 홈 메타데이터: pageMetadata({ path: "/", … }) 를 부른 뒤 title, openGraph.title, twitter.title 을 `${SITE.name} — 금시세·환율·비트코인·주식 시세와 방향 분석` 으로 덮어쓴다. pageMetadata 는 제목 뒤에 ' | ${SITE.name}' 을 붙이고 layout.tsx 의 title.template 은 '%s' 이므로, p.title 안에 브랜드를 넣으면 브랜드가 두 번 나온다.
13. M9 는 docs/research/03-legal-compliance.md 의 §4.2(월·연 버튼 대등, 연간에는 '추천' 배지만. 02 §8-4 의 '연간 결제 기본 선택'은 쓰지 않는다), §4.3(환불·중도해지 정책 초안), §8.2(면책·광고·제휴 고지 문안 초안), §9.1(무료 공개 출시 전 체크리스트)을 반영한다. §8.1 의 /ads-policy·/refund·/data-sources 는 새 페이지로 만들지 말고 /disclaimer·/terms·/about 안의 절로 담는다(9장 sitemap 목록 유지).

### M5. 금시세 · 환율 페이지 (key: gold-fx)
YOUR TASK: /gold, /exchange, /exchange/[currency] + content modules.
Files you own: src/app/gold/**, src/app/exchange/**, src/lib/analysis/content/gold.ts, src/lib/analysis/content/fx.ts (+ optional tests in src/lib/analysis/content/__tests__/).
/gold — H1 "오늘 금시세". Title idea: "금시세 오늘 — 금 1돈 가격·국제 금값·살 때/팔 때 시세". Keywords: 금시세, 오늘 금시세, 금 1돈 가격, 금 한돈 시세, 국제 금값, 금값 전망, 돌반지 시세, 금 팔 때 가격, 금 살 때 가격, 순금 시세, 18k 금시세, 14k 금시세, 은시세.
  Data: getGoldData() (intl COMEX USD/oz, usdkrw, krwPerGram, krwPerDon, donChangePct, donHistory, retail ranges, silver, spotUsd), getFxData() (dxy, us10y), getStockData() (vix), getLongHistory('gold') (10y USD).
  Must include: hero (1돈 국제시세 환산가 + change, sub: 국제 금 $/oz, 원/달러, 1g, 은), 3줄 요약; PriceChart of donHistory (title "금 1돈 환산가") and a second PriceChart of the 10y international gold USD with ranges 1Y/3Y/5Y/ALL; SignalCard on donHistory (subject "금값"); a "왜 움직였나" decomposition of today's 1돈 change into 국제 금값 효과 vs 환율 효과 (decomposeKrwChange); drivers with live values: 달러인덱스, 미 국채 10년물 금리, VIX, and 60-day return correlation of gold vs DXY (returnCorrelation); a purity table (24K/18K/14K per 1돈: 국제시세 환산, 팔 때 예상 범위, 살 때 예상 범위 — all 추정 with explanation of VAT 10%와 매입 수수료); ImpactCards for 금 팔 사람(돌반지 1돈), 살 사람(선물·예물), 투자자(KRX 금시장 vs 금은방: 부가세·수수료 차이, no product recommendation), 환율 영향; GoldCalculator; AnalogsPanel asset="gold"; AffiliateCard category="gold"; FAQ with live numbers (금 1돈은 몇 그램? 오늘 1돈 얼마? 살 때/팔 때 가격 차이 이유? 국제 금값과 국내 금값 차이? 금값과 환율 관계?). Also (research 01 §7, intent G4): a factual "금 투자 방법 비교" table — KRX 금시장 금현물 / 골드바(실물) / 금 ETF / 골드뱅킹(금통장): 거래 단위, 비용 구조(수수료·스프레드), 부가세, 매매차익 과세 구조 — general information with a 기준일 and a "세법·수수료는 바뀔 수 있으니 거래 전 확인" note, no product recommendation.
/exchange — H1 "오늘 달러 환율". Title: "달러 환율 오늘 — 원달러 환율·현찰 살 때/팔 때·환전 계산기". Keywords: 달러 환율, 달러시세, 원달러 환율, 환율 조회, 환율 전망, 달러 환전, 엔화 환율, 유로 환율.
  Data: getFxData(). Hero: USD 매매기준율(시장가) + change; subs: 현찰 살 때(추정), 현찰 팔 때(추정), 송금 보낼 때, 달러인덱스. All-currency table (SortableTable): 통화, 매매기준율, 전일 대비, 현찰 살 때/팔 때(추정), 1개월 sparkline text? (sparklines can't be in SortableTable — instead add a grid of MiniQuote cards for top currencies), each row linking /exchange/<slug>. Decompose USD/KRW move vs 달러인덱스 move ("달러 자체 강세" vs "원화 고유 요인"). SignalCard on USD history (subject "원/달러 환율"). Impacts: 해외여행 100만원 환전(현찰 살 때, vs 1개월 전 rate from history), 해외직구 $100 결제, 유학·해외 송금 $1,000, 수출 기업·수입 물가, 달러 보유자. ExchangeCalculator with all rates. AnalogsPanel asset="usdkrw". AffiliateCard category="fx". FAQ (매매기준율이란? 현찰 살 때가 비싼 이유? 환율우대란? 환율 오르면 무슨 영향? 오늘 달러 얼마?).
/exchange/[currency] — generateStaticParams over CURRENCIES slugs (all 14); unknown -> notFound(). H1 like "오늘 엔화 환율 (100엔)" / "오늘 유로 환율"; keywords from CurrencyDef.keywords; content tailored per currency (travel-oriented impacts for JPY/VND/THB/TWD/PHP e.g. "일본 여행 경비 50만원 환전 시"), its own chart/signal from its history, calculator defaulting to that currency, links to the other currency pages. Keep shared logic in content/fx.ts.
Also (research 01 §7, intents E1/E5) on /exchange and every /exchange/[currency]: a "환전 타이밍 미터" — where today's rate sits within its last-1-year range (rangePosition / percentileRank from indicators.ts) plus the trend label, phrased descriptively ("최근 1년 범위 중 상단 18% 위치 — 1년 중 비싼 편"), never as advice to exchange now or wait.

### M6. 비트코인 · 코인 페이지 (key: crypto)
YOUR TASK: /bitcoin, /crypto, /crypto/[id] + content module.
Files you own: src/app/bitcoin/**, src/app/crypto/**, src/lib/analysis/content/crypto.ts (+ optional tests).
/bitcoin — H1 "비트코인 시세". Title: "비트코인 시세 오늘 — 실시간 원화·달러 가격, 김치프리미엄, 공포탐욕지수". Keywords: 비트코인 시세, 비트코인 가격, 비트코인 전망, 비트코인 김프, 김치프리미엄, 공포탐욕지수, 비트코인 반감기, BTC 시세.
  Data: getCryptoData() (coins incl. BTC with upbitKrw/kimchiPct, global dominance, fearGreed w/ history, usdtKrw, usdkrw), getCoinDetail('bitcoin') (krwHistory from Upbit daily ~200d), getLongHistory('btc') (10y USD).
  Must include: hero (업비트 원화 가격 if available else global×FX, change 24h; subs: 달러 가격, 김치프리미엄, 공포탐욕지수(label), BTC 도미넌스); 3줄 요약; PriceChart KRW (Upbit) and 10y USD chart (1Y/3Y/5Y/ALL); SignalCard on 10y USD history with periodsPerYear 365 (subject "비트코인"); stats: ATH(USD) & 하락률, 52주 고저, 시총, 24h 거래대금, 공급량 (20,000,000+/21,000,000); a fear & greed gauge component inside your route folder (value 0-100 with label + 30-day mini sparkline); kimchi premium explanation incl. USDT premium (usdtKrw vs usdkrw) — two ways to measure; insights: why it moved (24h/7d/30d vs dominance & F&G), what drives it now; ImpactCards: 업비트에서 지금 사면 해외보다 x% 비싸게/싸게, 1,000만원 보유 시 최근 7일 평가액 변화, 알트코인 투자자(도미넌스), 장기 투자자(ATH 대비); KimchiCalculator (top Upbit-listed coins); 반감기 박스 (next halving estimated around April 2028 at block 1,050,000 — present as 추정); AnalogsPanel asset="btc"; AffiliateCard category="crypto"; FAQ (김치프리미엄이란? 공포탐욕지수란? 비트코인 반감기는 언제? 오늘 비트코인 얼마? 비트코인 시세가 거래소마다 다른 이유?). Also (research 01 §7, intent B1): "원화 가격 변화 분해" — today's Upbit KRW change split into 달러 가격 효과 + 환율 효과 + 김프·시차 등 기타 (residual), labeled 근사 because the 24h windows of the sources differ.
/crypto — H1 "실시간 코인 시세". Title: "코인 시세 — 실시간 암호화폐 시세·시가총액 순위·김치프리미엄". Keywords: 코인 시세, 코인 순위, 암호화폐 시세, 가상화폐 시세, 알트코인 시세, 김프 순위, 업비트 거래대금 순위.
  Global stats (총 시총 in 조원 & 달러, BTC/ETH 도미넌스, 24h 시총 변화, 공포탐욕); top-100 SortableTable (순위, 코인(한글명+심볼, image), 원화 가격 (Upbit if listed else 글로벌 환산), 24h, 7d, 시가총액(원), 거래대금(원), 김프) rows linking /crypto/<id>; 업비트 거래대금 TOP 10; 김치프리미엄 높은/낮은 코인 TOP 5 each (exclude stablecoins from the extremes, show usdt premium separately); market breadth insights (share of top-100 non-stable coins up in 24h, 7d; a simple "알트코인 강세 지표" = share of top-50 non-stable alts outperforming BTC over 30d — clearly labeled 간이 지표); trending coins (CoinGecko); FAQ.
/crypto/[id] — programmatic SEO pages for the top-100 coins. generateStaticParams -> ids from getCryptoData() (fallback to PRERENDER_COIN_IDS in universe.ts if null); unknown id -> notFound(). H1 "{nameKo} 시세 ({SYMBOL})" (e.g. "리플 시세 (XRP)"); title "{nameKo} 시세 오늘 — {SYMBOL} 실시간 원화 가격·김프·전망 분석". Use getCoinDetail(id): Upbit KRW daily history when listed (PriceChart + SignalCard periodsPerYear 365), else the 7d sparkline as a small chart and a note. Stats: 순위, 시총, 거래대금, 회전율(거래대금/시총), 24h 고저, ATH & 하락률, 유통량/최대 공급량, 7d/30d/1y change, 김프, 업비트 유의종목 warning badge; insights: relative performance vs BTC (24h/7d/30d), what high turnover means, stablecoin special-casing (for USDT/USDC explain peg & USDT premium instead of trend); FAQ with live numbers; links to neighbouring-rank coins and /bitcoin, /crypto. Avoid thin content: every page must have several data-driven paragraphs.

### M7. 주식 · 시가총액 순위 · 급등 페이지 (key: stocks-caps-trending)
YOUR TASK: /stocks, /market-cap, /trending + content modules.
Files you own: src/app/stocks/**, src/app/market-cap/**, src/app/trending/**, src/lib/analysis/content/stocks.ts, src/lib/analysis/content/marketcap.ts, src/lib/analysis/content/trending.ts (+ optional tests).
/stocks — H1 "오늘 주식 시세". Title: "주식 시세 오늘 — 코스피·코스닥·나스닥·S&P500 지수와 시총 상위 종목". Keywords: 주식 시세, 코스피, 코스닥, 나스닥, S&P500, 미국 주식, 오늘 증시, 증시 전망, 시총 상위 종목.
  Data: getStockData() (indices with 1y history; kr large caps with 추정 market cap & 3mo history; us largest caps; us gainers/losers/actives; macro usdkrw/us10y/dxy/wti/vix), getLongHistory('kospi'|'spx'), getFxData().
  Include: hero = KOSPI (subs KOSDAQ, S&P500, NASDAQ, 원/달러); index cards grid (MiniQuote with 1M sparkline) for all indices; KOSPI PriceChart (1y) + 10y chart; SignalCards for KOSPI and S&P500; insights: why KOSPI moved — 필라델피아 반도체(SOX) overnight move & 60d correlation with KOSPI, 원/달러 move (외국인 수급 proxy — phrase carefully as 일반적 경향), VIX level meaning, US rates; ImpactCards: 국내 주식 투자자, 미국 주식 투자자 (환율 효과: USD/KRW change x US index change via decomposeKrwChange), 반도체 비중 높은 포트폴리오, 배당/가치주? (keep factual); tables: 국내 시총 상위 (추정 시총, 업종, 등락률) and 미국 시총 상위 (시총 원화/달러); 미국 급등·급락·거래활발 top 5 each (compact); AnalogsPanel asset="kospi"; AffiliateCard category="stocks"; FAQ.
/market-cap — H1 "시가총액 순위". Title: "시가총액 순위 — 세계 자산·미국·한국 기업·코인 시총 TOP". Keywords: 시가총액 순위, 시총 순위, 세계 시가총액 순위, 코스피 시총 순위, 미국 시총 순위, 코인 시총 순위, 세계 자산 순위.
  Data: getMarketCapData() (world top 50 incl. 금·은(추정)·코인·미국·한국(추정)·아람코/텐센트(추정); us; kr; crypto). Sections (anchor links at top): 세계 자산 TOP 50, 미국 기업, 한국 기업(추정), 코인 — SortableTables with 순위, 이름, 국가 flag/emoji, 시총(조원 & 달러), 가격, 등락률, 추정 badge where estimated; links (coins -> /crypto/<id>, gold -> /gold). Insights: e.g. "비트코인은 세계 자산 n위", 금 시총 vs 1위 기업 비교, 한국 1위 기업의 세계 순위, 코인 전체 시총 vs 애플 등 — all computed. FAQ (세계 시총 1위는? 코스피 시총 1위는? 시가총액 계산법? 금 시가총액은 어떻게 계산?). Clearly explain estimates (금/은 지상 재고 추정, 한국 기업 상장주식수 추정 x 현재가).
/trending — H1 "지금 뜨는 급등 코인·주식". Title: "급등 코인·주식 TOP — 실시간 거래대금·검색 급상승 종목". Keywords: 급등 코인, 급등주, 거래량 상위, 업비트 거래대금 순위, 인기 코인, 미국 급등주, 핫한 종목.
  Data: getTrendingData(). Sections: 코인 검색 급상승 (CoinGecko trending), 업비트 거래대금 TOP 15, 업비트 급등/급락 TOP 10 (거래대금 10억원 이상만 — say so), 미국 주식 급등/급락/거래 활발 (top 10 each), 국내 대형주 등락 상위. Each item gets an auto "왜 핫한가" reason string built in content/trending.ts from numbers (e.g. "24시간 +26.7% · 거래대금 379억원", "업비트 유의종목", "검색 순위 1위", "거래대금 시총 대비 x%") — no speculation about news you do not have. Add a risk box about 급등 종목 변동성/작전 위험 and Fear&Greed context. FAQ.

### M8. 홈 · 데일리 브리핑 · RSS · OG 이미지 (key: home-briefing-og)
YOUR TASK: home page, daily briefing, RSS, Open Graph images.
Files you own: src/app/page.tsx (replace the temporary smoke-test page), src/app/briefing/**, src/app/rss.xml/route.ts, src/lib/analysis/content/briefing.ts, src/app/opengraph-image.tsx (site default), src/app/gold/opengraph-image.tsx, src/app/exchange/opengraph-image.tsx, src/app/bitcoin/opengraph-image.tsx, src/assets/fonts/** (font files), and package.json/package-lock.json ONLY to add a font package if needed.
1) src/lib/analysis/content/briefing.ts: export function buildBriefing(d: { fx: FxData|null; gold: GoldData|null; crypto: CryptoData|null; stocks: StockData|null }): Briefing (contracts.ts). Compute signals with computeSignal yourself. headline = the single most notable move today (largest |z| move among USD/KRW, 금 1돈, BTC, KOSPI, S&P500 relative to its own volatility), summary = 3 lines, sections fx/gold/crypto/stocks with 2-4 lines each (numbers!), watch = 3-5 "오늘 주목할 포인트" (e.g. 김프 extremes, F&G extremes, 52주 신고가/신저가 근접, VIX > 20). Purely data-driven, truthful for any direction. dateKey via kstDateKey(d.<...>.status.fetchedAt).
2) / (home) — H1 "오늘의 시세와 방향" (brand in title). Metadata title: "${SITE.name} — 금시세·환율·비트코인·주식 시세와 방향 분석" (use pageMetadata with path "/"). Sections: ticker strip (원/달러, 금 1돈, 비트코인(업비트), 코스피, S&P500, 공포탐욕) linking to pages; WatchlistBar; SummaryLines from the briefing + link to /briefing; category cards for 금시세/환율/비트코인/코인/주식/시총순위/급등 — each with price, change, signal label (computeSignal), one data-driven line, MiniQuote-like sparkline, link; "지금 핫한 TOP 5" (mix of upbit gainers and US gainers from getTrendingData); premium teaser (AnalogsPanel asset="btc" or a PremiumTeaser); SubscribeBox; AdSlots; site FAQ (what this site provides, update frequency, data sources, 추세 점수 meaning); RelatedLinks; Disclaimer. Add alternates.types {'application/rss+xml': '/rss.xml'} to the home metadata.
3) /briefing — H1 "{M월 D일(요일)} 시장 브리핑" built from buildBriefing; Article JSON-LD (articleJsonLd) with datePublished = data time; sections with links to each page; "오늘 주목할 포인트"; a PremiumTeaser for "프리미엄 심층 리포트 (주요 레벨·시나리오)"; SubscribeBox prominently (this is the daily habit hook); FAQ; Disclaimer.
4) /rss.xml route handler: RSS 2.0 with channel info (SITE) and the current briefing as an item (guid "briefing-<dateKey>" isPermaLink=false, link <SITE.url>/briefing, pubDate from data time, description = summary lines). Content-Type application/rss+xml; charset=utf-8. Must be valid under Cache Components (use the cached getters; read docs route-handlers.md "With Cache Components").
5) Open Graph images (next/og ImageResponse, 1200x630) with LIVE numbers: site default (brand + tagline + today's key numbers), /gold ("오늘 금시세" + 1돈 환산가 + change), /exchange ("오늘 달러 환율" + rate + change), /bitcoin ("비트코인 시세" + KRW price + change + 김프). Korean glyphs require a Korean font: install the npm package "pretendard" (registry is reachable) and copy a static Bold weight in a format satori supports (otf/ttf/woff — NOT woff2) into src/assets/fonts/, keeping the file reasonably small (prefer a subset file if the package provides one); load it with readFile(join(process.cwd(), 'src/assets/fonts/<file>')) in each opengraph-image.tsx; set alt text. Read node_modules/next/dist/docs/app/api-reference/file-conventions/metadata/opengraph-image.md first. Note fonts/licence: Pretendard is SIL OFL — keep its licence file next to the font. If ImageResponse + Cache Components needs data caching, use the cached getters.

### M9. 프리미엄 · 소개 · 법적 고지 · sitemap/robots/manifest/아이콘/에러 페이지 (key: premium-legal-infra)
YOUR TASK: premium & legal pages + crawl/PWA infrastructure.
Files you own: src/app/premium/**, src/app/about/**, src/app/terms/**, src/app/privacy/**, src/app/disclaimer/**, src/app/sitemap.ts, src/app/robots.ts, src/app/manifest.ts, src/app/icon.svg, src/app/apple-icon.tsx, src/app/not-found.tsx, src/app/error.tsx, src/app/global-error.tsx, public/** (if needed).
1) /premium — H1 "프리미엄 멤버십". Pricing cards from PLANS (site.ts) with monthly/yearly toggle (yearly shows effective monthly + savings), feature comparison table 무료/프리미엄/프로, concrete examples of what premium shows (과거 10년 유사 국면 통계, 알림, 심층 리포트) WITHOUT inventing performance claims; CTA: "결제 연동 준비 중 — 지금은 7일 무료 데모로 체험" (usePremium().startDemo) and show current plan state (client island); FAQ covering 해지 방법(언제든 마이페이지에서 즉시 해지 — present as planned policy), 환불·청약철회(전자상거래법: 결제 후 7일 이내 미사용 시 전액 환불 등 — mark as draft policy to be confirmed), 무료체험 후 유료 전환 사전 고지, 투자 자문 아님(1:1 상담·종목 추천 제공하지 않음), 결제 수단. No fake testimonials, user counts or returns. Pricing UI must be dark-pattern-safe under the amended 전자상거래법 (2025): monthly/yearly toggle starts on a neutral default (no preselected paid add-ons), always show the VAT-inclusive total and the renewal cycle/price, explain trial→paid conversion notice and one-click cancellation, no countdown timers or fake scarcity. Mention "무료 회원(알림·브리핑 이메일) — 준비 중" as the step between free and paid (research 02 §3.5) without pretending it exists.
2) /about — 서비스 소개 + methodology & data transparency for YMYL/E-E-A-T: data sources and update cadence (Yahoo Finance, CoinGecko, 업비트, Alternative.me, ExchangeRate-API, gold-api.com; ~1분 캐시), formulas: 금 1돈 환산 = 국제 금(USD/oz) x 원/달러 / 31.1035 x 3.75; 김치프리미엄 = 업비트 원화가 / (글로벌 USD가 x 원/달러) - 1; 은행 환율 추정 = 기준율 x (1 ± 통상 스프레드); 추세 점수 방법 (weights from src/lib/analysis/signal.ts header); 과거 유사 국면 통계 방법; estimates (한국 기업 시총, 금/은 지상재고); editorial principles (no investment advice, corrections policy, contact SITE.contactEmail).
3) /terms (이용약관), /privacy (개인정보처리방침: 수집 항목 이메일/쿠키·로컬저장소(관심자산, 데모 상태)/접속 로그, 목적, 보유 기간, 제3자 제공·위탁(뉴스레터 발송 대행, 결제대행사 — 예정), 파기, 정보주체 권리, 보호책임자 연락처, 광고 식별자/애널리틱스 쿠키 안내), /disclaimer (투자 유의사항 + 광고·제휴 고지 + 데이터 지연·오류 고지 + 유사투자자문업 관련 문구 placeholder: "[유사투자자문업 신고번호: 신고 후 기재]"; plus a public "광고·제휴 원칙" section (research 02 §8 item 8): how ads and affiliate links are labeled, that affiliate partners never influence trend scores or copy, no referral links to unregistered/foreign crypto exchanges, data sources and their delays). Each legal page starts with a visible note "초안 — 서비스 개시 전 법률 검토 필요" and uses SITE.company placeholders. Use pageMetadata; legal pages may be indexable.
4) src/app/sitemap.ts — include /, /gold, /exchange, all /exchange/<slug> (CURRENCIES), /bitcoin, /crypto, all /crypto/<id> for current top-100 (getCryptoData(); fallback PRERENDER_COIN_IDS), /stocks, /market-cap, /trending, /briefing, /premium, /about, /terms, /privacy, /disclaimer with sensible changeFrequency/priority and lastModified from data status times (NOT new Date()). Read node_modules/next/dist/docs/app/api-reference/file-conventions/metadata/sitemap.md (Cache Components caveats).
5) src/app/robots.ts — allow all, disallow /api/, sitemap URL ${SITE.url}/sitemap.xml, host.
6) src/app/manifest.ts (PWA: name, short_name "슈퍼트레이더", start_url "/", display "standalone", theme/background colors (#0f1b33 / #f4f5f7), icons), src/app/icon.svg (same logo mark as Header), src/app/apple-icon.tsx (180x180 PNG via ImageResponse, no text needed).
7) not-found.tsx (Korean 404 with links to hubs), error.tsx + global-error.tsx (client error boundaries with retry).

## 9. M10 — 통합 검증 (모든 페이지가 생긴 뒤 한 번에)
1. `npx next typegen && npx tsc --noEmit -p .` → 오류 0
2. `npx eslint .` → 에러 0, 의미 있는 경고도 고친다.
3. `npx vitest run` → 전부 통과.
4. 오프라인으로 먼저 빌드한다: `MARKET_DATA_OFFLINE=1 npm run build`
   - 성공해야 한다. 데이터는 스냅샷으로 대체되고, 코인별 업비트 일봉이 스냅샷에 없어도 페이지가 떠야 한다.
5. 실데이터로 다시 빌드한다: `npm run build`
   - 성공해야 한다. 라우트 표에서 시세 페이지가 미리 렌더링(prerender)되고 약 1분 주기로 재검증(revalidate)되는지 확인한다. 6번 서버 점검은 이 실데이터 빌드로 한다.
6. 서버를 띄워 확인한다. `npx next start -p 3100` 을 백그라운드로 띄우고(이 형태는 Git Bash·PowerShell·zsh 에서 같다. PowerShell 의 npm 래퍼는 `--` 를 삼킬 수 있다), 2장 6번과 같은 `--retry 30 --retry-delay 2 --retry-connrefused` curl 로 준비될 때까지 기다린 뒤 아래를 확인한다.
   - 모든 최상위 라우트, 코인 페이지 3개(bitcoin, ethereum, ripple), 통화 페이지 3개(usd, jpy, eur)가 200.
   - /rss.xml, /sitemap.xml, /robots.txt, /manifest.webmanifest 가 200.
   - OG: /opengraph-image, /gold/opengraph-image, /exchange/opengraph-image, /bitcoin/opengraph-image 가 content-type image/png 이고 크기가 정상인지 본다. /, /gold, /exchange/jpy, /crypto, /crypto/ethereum, /stocks, /briefing 의 HTML 에 og:image 메타 태그가 있고 그 URL 이 200 image/png 인지 확인한다.
   - POST /api/subscribe: 정상 요청 200, 잘못된 요청 400.
   - GET /api/premium/analogs?asset=btc: 쿠키가 없으면 402, `Cookie: st_premium=demo` 를 붙이면 200.
   - 렌더된 HTML 에 H1 과 실제 숫자가 있고 NaN·undefined·Infinity 가 새어 나오지 않아야 한다. HTML 속 RSC 페이로드에는 React 직렬화 토큰 `$undefined` 가 정상적으로 들어 있어 단순 grep 은 항상 걸린다. 대신 아래 두 명령의 출력이 비어 있어야 한다: `curl -s <URL> | grep -owE 'NaN|-?Infinity'` 와 `curl -s <URL> | grep -oE '(^|[^$[:alnum:]_])undefined([^[:alnum:]_]|$)'`.
   - 확인이 끝나면 2장 6번 방법으로 서버를 끄고 `curl -s -o /dev/null -w "%{http_code}" --max-time 5 http://localhost:3100` 이 000 인지 확인한다. npm 은 자기 프로세스 이름을 바꾸므로 명령줄 문자열이 아니라 포트로 프로세스를 찾는다.
7. src 안의 모든 내부 링크(href="/...")가 실제 라우트를 가리키는지 확인한다. 404 링크는 0개여야 한다.
8. 앞 마일스톤들이 PROGRESS.md 에 남긴 이슈를 해결한다.

## 10. M11 — 다관점 리뷰와 수정
관점마다 실제로 문제를 찾아서 고친다. 서브에이전트가 있으면 관점별로 나눠 독립 검토하게 해도 된다(4장 3번 규칙대로).
- 정확성
  - null·빈 데이터, 오프라인 대체 경로, NaN, 0 으로 나누기, KST 시간대 처리.
  - 'use cache' 규칙, 서버·클라이언트 경계(함수를 props 로 넘기지 않기).
  - 하이드레이션 불일치: 클라이언트 컴포넌트가 렌더 중에 시계나 localStorage 를 읽으면 안 된다.
- 계산 검증: 아래 식으로 화면 값 몇 개를 손으로 다시 계산해 대조한다.
  - 금 1돈 = 국제 금(USD/oz) × 원/달러 ÷ 31.1034768 × 3.75
  - 김치프리미엄 = 업비트 원화가 ÷ (글로벌 USD 가격 × 원/달러) − 1
  - 원화 기준 변화 = (1 + 자산 변화율) × (1 + 환율 변화율) − 1
  - 환전 우대 = 기준율 × (1 ± 스프레드 × (1 − 우대율))
  - 퍼센트 부호, 단위(조·억·만), 반올림
- SEO
  - 페이지별 title, description, canonical, OG(og:image 포함).
  - H1 에 검색 키워드가 들어가는지.
  - FAQPage·BreadcrumbList·Article JSON-LD 가 문법적으로 유효한지.
  - sitemap·robots, 미리 렌더된 HTML 에 숫자가 들어 있는지(curl), 내부 링크.
- UX·모바일
  - 3장 4번 ③ 에서 허락받았으면 `npm i --no-save playwright && npx playwright install chromium` 으로 설치하고(--no-save 라 package.json·package-lock.json 이 바뀌지 않는다), 390px 와 1280px 너비로 주요 페이지 스크린샷을 찍어 확인한다. 스크린샷과 임시 스크립트는 저장소 밖(OS 임시 폴더)에 둔다. 그래야 `git add -A` 에 섞이지 않는다. 허락이 없으면 HTML·CSS 클래스 점검으로 대신한다.
  - 볼 것: 가로 넘침, 표의 가로 스크롤, 글자 크기, 색 규칙(상승 빨강·하락 파랑), 광고 자리 때문에 레이아웃이 흔들리는지, 빈 상태 문구.
- 준법·문구
  - 매수·매도 권유, 목표가, 수익 보장, 적중률 표현이 하나도 없어야 한다.
  - '추정' 표기, 광고·제휴 표기, 면책 문구가 있어야 한다.
  - 8장 '준법·SEO 추가 규칙'을 모두 지켰는지 본다: 주식 관련 유료 기능 없음, 해외·미신고 거래소 링크 없음, 구독 화면 다크패턴 없음, '어떠한 경우에도 책임 없음' 문구 없음.
  - 법적 페이지에 "초안 — 법률 검토 필요" 표기가 있어야 한다.
  - docs/research/03-legal-compliance.md §9(출시 전 체크리스트)와 docs/STRATEGY.md 의 준법 결론과 대조한다.
- 발견한 문제를 모두 고친 뒤 M10 검증을 다시 통과시키고 커밋한다.

## 11. M12 — 문서와 마무리
- README.md(한국어). 아래 내용을 담는다.
  - 서비스 소개, 페이지 목록
  - 로컬 실행 방법(Windows·macOS), npm 스크립트 설명, 환경변수 표
  - 배포 방법: Vercel 권장(Next 16 Cache Components 지원), 환경변수 등록, 커스텀 도메인
  - 네이버 서치어드바이저·구글 서치콘솔 등록과 sitemap.xml·rss.xml 제출
  - 데이터 지연·라이선스 주의, 폴더 구조
- .env.example: 실제 코드에서 `process.env` 를 grep 해서 빠짐없이 맞춘다. 값은 비워 두고 주석으로 설명한다. 예를 들면 아래 변수들이다(구현에 있는 것만).
  - NEXT_PUBLIC_SITE_URL, NEXT_PUBLIC_CONTACT_EMAIL
  - NEXT_PUBLIC_COMPANY_NAME, _CEO, _BIZNO, _MAILORDER, _ADDRESS
  - NEXT_PUBLIC_ADSENSE_CLIENT, NEXT_PUBLIC_ADSENSE_SLOT_*, NEXT_PUBLIC_ADFIT_UNIT_*, NEXT_PUBLIC_SHOW_AD_PLACEHOLDERS
  - NEXT_PUBLIC_GA4_ID, NEXT_PUBLIC_NAVER_ANALYTICS_ID, NEXT_PUBLIC_NAVER_SITE_VERIFICATION, NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
  - NEXT_PUBLIC_KAKAO_CHANNEL_URL, NEXT_PUBLIC_TELEGRAM_URL
  - NEXT_PUBLIC_AFF_<분야>_URL·_NAME·_REVIEW_NO·_BILLING (분야: GOLD, FX, CRYPTO, STOCKS — src/lib/affiliates.ts 기준)
  - NEWSLETTER_WEBHOOK_URL, NEWSLETTER_WEBHOOK_SECRET, COINGECKO_DEMO_API_KEY, MARKET_DATA_OFFLINE
- docs/DATA_SOURCES.md. 아래 내용을 담는다.
  - 소스별 엔드포인트, 갱신 주기(cacheLife), 대체 데이터 방식
  - 출처 표기 의무(예: CoinGecko 'Data by CoinGecko')
  - 상업적 이용 제한과 상용 전환 대상(KRX·코스콤, data.go.kr, KIS API, 유료 FX·금·코인 피드)
  - 금·은 지상 재고 시가총액과 국내 기업 시가총액의 추정 방법
- 마지막 동기화 뒤 `npm run snapshot` 으로 대체 데이터를 갱신하고, 9장 4번의 오프라인 빌드가 여전히 성공하는지 확인한 뒤 커밋한다.
- docs/PROGRESS.md 를 모두 [x] 로 갱신하고 최종 커밋한다.
- 3장 4번 ④ 에서 push 에 동의했으면 `git push -u origin pc-work` 를 실행한다. 이 저장소에 쓰기 권한이 있는 GitHub 계정 로그인이 필요하다. Windows 는 Git Credential Manager 로그인 창이 뜨면 사용자가 직접 로그인하고, macOS·Linux 는 Claude Code 안에서 비밀번호를 물을 수 없어 실패할 수 있다. 인증 오류가 나면 반복하지 말고, 사용자에게 터미널에서 직접 `git push -u origin pc-work`(또는 `gh auth login` 후 재시도)를 실행해 달라고 안내한 뒤 '결과는 이 PC 의 pc-work 브랜치에 있다'고 보고한다.
- 마지막으로 `npx next dev -p 3000` 을 띄우고 200 응답을 확인해 둔다.

## 12. 완료 기준
- 모든 라우트가 실데이터와 오프라인 모두에서 빌드되고 렌더된다.
- tsc, eslint, vitest 를 통과한다.
- 모든 시세 페이지에 다음이 있다: 검색어가 들어간 H1, 3줄 요약, 추세 진단, 차트, '내게 미치는 영향', 계산기, 프리미엄 티저, FAQ(+FAQPage JSON-LD), 관련 링크, 데이터 출처, 업데이트 시각(KST), 투자 유의 문구.
- 광고·제휴·추정 표기가 빠짐없고 금지 표현은 0개다.
- docs/STRATEGY.md, README.md, .env.example, docs/DATA_SOURCES.md, docs/PROGRESS.md 가 최신이다.

## 13. 끝나면 사용자에게 한국어로 보고할 내용
- 실행 방법
  - 프로젝트 폴더의 전체 경로와 지금 띄워 둔 dev 서버의 실제 주소.
  - 이 서버는 Claude Code 를 닫으면 함께 꺼진다. 다시 켜려면 터미널에서 그 폴더로 이동해 `npm run dev` 를 실행하고 브라우저로 http://localhost:3000 을 연다. 운영 모드는 `npm run build` 후 `npm run start`.
  - 페이지 목록과 각 URL.
  - 결과가 들어 있는 브랜치(pc-work, push 했으면 GitHub 의 pc-work)와, 중단됐을 때 이어서 하는 한 줄 지시(도입부의 재개 문장).
- 무엇을 만들었고 무엇이 남았는지. 검증 결과는 실제 결과 그대로 쓴다(실패는 실패라고).
- 사용자가 직접 정하거나 넣어야 할 것:
  - 사업자 정보, 도메인
  - AdSense·AdFit ID, 제휴 링크, GA4·네이버 애널리틱스 ID, 뉴스레터 웹훅
  - 결제 연동(토스페이먼츠·포트원)
  - 유사투자자문업 신고 여부와 약관·개인정보처리방침의 법률 검토
  - 데이터 라이선스 계약
  - git 신원을 기본값으로 둔 경우와 next 업그레이드 안내가 있었던 경우 그 내용
- docs/STRATEGY.md 가 있으면 핵심 결론 5줄 요약: 가격, 수익원 순서, 광고비 증액·중단 기준, 핵심 KPI.
