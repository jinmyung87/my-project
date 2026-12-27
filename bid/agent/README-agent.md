# 입찰알리미 PC 에이전트 설치 안내

사무실 PC 한 대에서 돌아가는 작은 프로그램입니다.
사이트(ai-bidscan.com)가 맡긴 일을 받아 처리하고 결과를 돌려보냅니다.

하는 일은 다음과 같습니다.

- 조달청 과거 자료 쌓기 (공고·낙찰·계약, 월 단위)
- 투찰업체 순위 모으기
- 다른 기관 공고 모으기 (LH, 방위사업청, 가스공사, 기업마당, 자체전자조달 CSV)
- 월별 통계 만들기
- 첨부파일 내려받기와 글 뽑기 (HWP, HWPX, PDF, DOCX, XLSX, ZIP)
- AI 제안서 초안 만들기
- AI 공고 요약 만들기 (첨부 글을 읽고 참가자격·제출서류·일정·주의할 계약 조건을 정리)

PC 가 꺼져 있으면 일이 쌓여 있다가 켜지면 이어서 합니다.

---

## 1. 준비물

- Windows 10 또는 11 PC (24시간 켜 둘 수 있는 것)
- Node.js 22.5 이상: https://nodejs.org 에서 "LTS" 를 받아 설치합니다.
- 사이트 관리자 계정 (카카오 또는 구글로 로그인)
- (선택) Python 3: PDF·HWP 글 뽑기 품질이 조금 좋아집니다.

---

## 2. 토큰 만들기 (사이트에서)

토큰은 두 개입니다. 서로 다른 값이어야 합니다.

- `AGENT_TOKEN`: 일을 받고 결과를 보낼 때 씁니다.
- `AGENT_SECRETS_TOKEN`: 키(조달청·Anthropic)를 받을 때만 씁니다.

1. PowerShell 에서 무작위 값을 두 번 만듭니다.

   ```
   -join ((48..57)+(97..122) | Get-Random -Count 40 | % {[char]$_})
   ```

2. 두 값을 메모장에 잠시 적어 둡니다. 다른 사람에게 보여 주지 마세요.
3. 사이트 코드 폴더(`bid`)에서 Worker 비밀값으로 넣습니다. `/admin/keys` 화면에도 같은 안내가 있습니다.

   ```
   npx wrangler secret put AGENT_TOKEN
   npx wrangler secret put AGENT_SECRETS_TOKEN
   ```

4. 사이트에 관리자로 로그인해 `/admin/keys` 로 갑니다.
5. 필요한 키를 넣고 "PC 에이전트가 읽을 수 있게" 를 켭니다.
   - 조달청 인증키 `G2B_SERVICE_KEY` (공공데이터포털에서 받은 값)
   - Anthropic API 키 `ANTHROPIC_API_KEY` (AI 제안서·AI 공고 요약을 쓸 때)
   - 기관 키 (LH·방위사업청 등, 쓸 때만)

키는 사이트에 암호화되어 저장됩니다. PC 는 비밀값 토큰으로 키를 받아 메모리에만 둡니다.
새 PC(새 IP)가 키를 처음 받으면 관리자에게 메일이 갑니다.

---

## 3. 설치 (한 번만)

1. `bid` 폴더를 PC 에 복사합니다 (예: `D:\bid`).
2. 시작 메뉴에서 "PowerShell" 을 찾아 **마우스 오른쪽 → 관리자 권한으로 실행** 합니다.
3. 아래를 입력합니다.

   ```
   cd D:\bid
   powershell -ExecutionPolicy Bypass -File .\agent\scripts\install.ps1
   ```

   Claude Code CLI 도 쓰려면 버전을 붙입니다 (예: 2.3.4). API 엔진만 쓰면 필요 없습니다.

   ```
   powershell -ExecutionPolicy Bypass -File .\agent\scripts\install.ps1 -CliVersion 2.3.4
   ```

4. 설치 프로그램이 하는 일입니다.
   - `bidagent` 라는 일반 계정을 만듭니다. 관리자 권한이 없습니다. 비밀번호는 무작위로 만들고 어디에도 남기지 않습니다.
   - `C:\bidagent` 에 프로그램을 복사합니다.
   - 폴더 권한을 정합니다. `.env` 는 `bidagent` 와 관리자만 읽습니다.
   - 내려받기가 필요하면 먼저 물어봅니다 (Claude CLI, Python 패키지).
   - 작업 스케줄러에 `BidAgent` 를 등록합니다. 컴퓨터를 켜고 1분 뒤 자동으로 시작합니다. 로그인하지 않아도 됩니다.
   - 꺼지면 스스로 다시 켭니다.
     - 프로그램이 오류로 끝나면 10초 뒤 다시 켭니다.
     - 창째 꺼지거나 작업이 끝나 버리면 5분 안에 다시 켭니다 (`BidAgent` 가 5분마다 확인).
     - 켜져 있는데 30분 넘게 아무 일도 못 하고 멈춰 있으면 끄고 다시 켭니다 (`BidAgentWatch`, 기록은 `logs\watch.log`).
     - 절전 모드에 들어가면 이 장치도 함께 멈춥니다. 전원 설정에서 절전을 '안 함'으로 두세요.

---

## 4. 토큰 넣기

1. 메모장을 **관리자 권한으로** 엽니다.
2. `C:\bidagent\.env` 를 엽니다.
3. 2단계에서 적어 둔 값을 넣습니다.

   ```
   AGENT_TOKEN=에이전트 토큰
   AGENT_SECRETS_TOKEN=비밀값 토큰
   ```

4. 저장하고 닫습니다. 메모장에 적어 둔 토큰은 지웁니다.

---

## 5. 점검

관리자 PowerShell 에서 입력합니다.

```
cd C:\bidagent
node selftest.mjs
```

표가 나옵니다.

- `OK` 는 정상입니다.
- `WARN` 은 선택 기능이 꺼져 있다는 뜻입니다. 기본 기능은 돌아갑니다.
- `FAIL` 이 있으면 그 줄의 안내대로 고칩니다.

"공용 코드 해시" 줄의 긴 값(64자)을 복사합니다.
사이트 `/admin/settings` 의 **PC 에이전트 공용 코드 해시** 칸에 붙여 넣고 저장합니다.
이 값이 다르면 사이트가 "업데이트 필요" 를 알리고 일을 주지 않습니다.

---

## 6. 시작

```
Start-ScheduledTask -TaskName BidAgent
```

또는 컴퓨터를 다시 시작합니다.

사이트 `/admin` 화면의 "에이전트" 표에 이 PC 가 보이면 연결된 것입니다.

---

## 7. 전원 설정 (직접 하셔야 합니다)

- 설정 → 시스템 → 전원: **절전 모드 "안 함"**
- 설정 → Windows 업데이트 → 고급 옵션 → **사용 시간** 을 낮 시간으로

설치 프로그램은 이 설정을 바꾸지 않습니다.

---

## 8. AI 엔진 고르기 (`/admin/settings`)

| 선택 | 설명 |
| --- | --- |
| `api` | Anthropic API 를 사장님 키로 바로 부릅니다. 가장 간단합니다. |
| `cli` + `api_key` | Claude Code CLI 를 API 키로 돌립니다. 설치 때 `-CliVersion` 이 필요합니다. |
| `cli` + `subscription` | 미리 로그인해 둔 Claude 구독으로 CLI 를 돌립니다. |

**구독 인증 알림:** Anthropic 의 Claude Code 법적 고지는 Free/Pro/Max 요금제 인증으로 다른 사람(고객)의 요청을 대신 처리하는 것을 허용하지 않습니다. 선택은 사장님이 하십니다. 에이전트는 막지 않고, 쓸 때마다 로그에 이 알림을 남깁니다.

구독 인증을 쓰려면 관리자 PowerShell 에서 한 번 로그인합니다.

```
powershell -ExecutionPolicy Bypass -File C:\bidagent\scripts\cli-login.ps1
```

CLI 를 쓸 수 없으면 (설치 안 됨, 버전 다름, 옵션 없음) 키가 있을 때 `api` 로 대신 돌립니다.
키도 없으면 제안서 요청은 "AI 엔진이 없습니다" 로 끝납니다.

비용 관리:

- `/admin/settings` 의 단계 예산(`ai_step_budget_usd`)을 정합니다.
- Anthropic 콘솔에서 월 사용 한도를 꼭 정해 두세요.

### AI 공고 요약

공고마다 요약을 하나 만들고 모든 사용자가 함께 봅니다. 엔진과 인증은 위에서 고른 것을 그대로 씁니다.

- **근거 확인:** 항목마다 원문 문장을 붙입니다. 그 문장이 원문에 없거나, 항목의 숫자·날짜가 화면에 보이는 그 문장 안에 없으면 프로그램이 항목을 버립니다. 중간에서 끊긴 인용은 문장 끝까지 늘리고, 바로 뒤의 '단,'·'다만' 도 함께 싣습니다. 인용이 없는 '한눈에 보기'에는 자격·허용·제한을 쓰지 않습니다. 절반 넘게 버려지면 한 번만 다시 만들고, 또 안 되면 저장하지 않습니다.
- **개인정보:** 담당자 이름·전화번호·이메일은 AI 에 보내기 전에 지웁니다. 이름은 규칙으로 찾으므로 드물게 놓칠 수 있습니다.
- **받지 못한 첨부:** 앞서 받아 둔 같은 파일이 있으면 그것을 쓰고, 글을 뽑기 전에 못 받은 것만 한 번 더 받아 봅니다. 그래도 빠지면 요약 화면에 그렇게 나옵니다. 파일마다의 결과는 `rfp.md` 옆의 `rfp.json` 에 적습니다.
- **사용자 파일:** 사용자가 제안서용으로 올린 파일은 요약에 쓰지 않습니다.
- **동시 실행:** AI 작업(제안서·요약)은 한 번에 하나만 합니다.
- **켜기:** `/admin/settings` 의 'AI 공고 요약'은 처음에 꺼져 있습니다. 켜기 전에 에이전트를 새 버전으로 업데이트하세요. 옛 버전은 요약 작업을 받지 못해 사이트에 버튼이 나오지 않습니다.
- **PC 가 꺼져 있으면:** 요청은 48시간까지 기다립니다. 그 안에 만들지 못하면 사이트가 요청을 끝내고 이용 횟수를 돌려줍니다.

| 설정 | 뜻 |
| --- | --- |
| `ai_enabled` | 끄면 제안서와 요약을 모두 받지 않습니다 |
| `ai_summary_model` | 요약에 쓸 모델. 비어 있으면 `claude-haiku-5-5` (가장 싼 모델) |
| `ai_step_budget_usd` | 첫 번째 시도에서 이 금액을 쓰면 다시 만들지 않습니다 |
| `ai_monthly_budget_usd` | 이번 달 제안서와 요약 비용의 합이 이 금액에 닿으면 새 AI 작업을 내주지 않습니다 |
| `summary_monthly`, `summary_trial_monthly`, `summary_daily` | 구독 하나의 한 달 요청 수(결제·체험), 서비스 전체의 하루 요청 수 |

비용은 이렇게 묶어 둡니다.

- 보통 공고 하나에 AI 를 한 번, 많아야 두 번 부릅니다.
- 첨부 글은 80,000자까지만 보냅니다. 더 길면 참가자격·제출서류·평가·일정·계약 조건 부분을 먼저 고릅니다.
- Haiku 5.5 는 한 번에 100,000토큰을 넘게 보내면 다섯 배 비싸집니다. 그래서 지시문까지 합쳐 95,000자를 넘기지 않습니다. 넘으면 로그에 경고가 남습니다.
- 읽을 글이 없으면(스캔한 그림뿐인 공고 등) AI 를 부르지 않습니다.
- AI 를 부른 뒤 실패하거나 취소된 작업, 도중에 끊긴 호출의 비용도 사이트에 알려 월 예산에 넣습니다. 끊긴 호출은 그때까지 받은 사용량으로 셈하므로 실제 요금보다 적을 수 있습니다.

---

## 9. 키가 없는 기능

키가 없거나 공공데이터포털에서 활용신청을 안 한 서비스는 꺼진 상태로 기다립니다.
실패로 치지 않습니다. 로그에 하루 한 번만 알립니다.
키를 넣거나 활용신청을 하면 다음 작업부터 자동으로 받습니다.

자체전자조달기관 CSV 는 포털에서 직접 받아야 합니다.
받은 CSV 파일을 `C:\bidagent\data\inbox\` 에 넣으면 다음 작업 때 읽습니다.

---

## 10. 업데이트

새 `bid` 폴더를 받은 뒤 관리자 PowerShell 에서 입력합니다.

```
cd D:\bid
powershell -ExecutionPolicy Bypass -File .\agent\scripts\update.ps1
```

`.env` 와 쌓인 자료는 그대로 둡니다.
작업 스케줄러도 새 설정(꺼지면 다시 켜기)으로 다시 등록합니다. 예전에 설치했다면 한 번 실행해 두세요.
점검 표의 공용 코드 해시가 바뀌었으면 `/admin/settings` 에 새 값을 넣습니다.

---

## 11. 문제가 생기면

- 로그: `C:\bidagent\logs\agent-날짜.log`
  - 키와 토큰은 `***` 로 가려집니다.
- 상태 보기: `Get-ScheduledTask -TaskName BidAgent*`
- 멈추기: 5분 안에 다시 켜지므로 먼저 끄고 멈춥니다.
  `Disable-ScheduledTask -TaskName BidAgent; Disable-ScheduledTask -TaskName BidAgentWatch; Stop-ScheduledTask -TaskName BidAgent`
- 다시 켜기: `Enable-ScheduledTask -TaskName BidAgent; Enable-ScheduledTask -TaskName BidAgentWatch; Start-ScheduledTask -TaskName BidAgent`
- 다시 점검: `node C:\bidagent\selftest.mjs`
- 토큰이 새었다고 생각되면 새 값을 만들어 `npx wrangler secret put AGENT_TOKEN` / `npx wrangler secret put AGENT_SECRETS_TOKEN` 으로 바꾸고 `.env` 도 같은 값으로 바꿉니다 (`/admin/keys` 의 '토큰 바꾸기' 안내 참고). 두 토큰은 서로 다른 값이어야 합니다. 같으면 Worker 가 에이전트 API 를 막습니다.

| 증상 | 할 일 |
| --- | --- |
| 로그에 "update required" | 5단계의 해시를 다시 넣거나 `update.ps1` 실행 |
| 첨부 받기가 자꾸 실패 | `scripts\spike-attach.mjs` 로 시험하고, 보인 호스트를 `/admin/settings` 의 첨부 허용 호스트에 추가 |
| 업로드 파일을 읽지 않음 | 점검 표의 Defender 줄 확인. 검사를 못 하면 업로드는 읽지 않습니다 |
| "AI 공고 요약 저장을 지원하지 않습니다" | 사이트(Worker)가 옛 버전입니다. 사이트를 먼저 배포합니다 |
| "제안요청서를 직접 올려 주세요" | 첨부에서 읽을 문서를 못 찾은 경우입니다. 사용자가 파일을 올리면 됩니다 |

---

## 12. 제거

```
powershell -ExecutionPolicy Bypass -File C:\bidagent\scripts\uninstall.ps1
```

계정과 폴더를 지울지 하나씩 묻습니다.

---

## 개발자용

- 시험: 저장소의 `bid` 폴더에서 `node --test agent/test`
- 가짜 Worker(`agent/test/fake-worker.mjs`)에 붙여 돌립니다. 네트워크와 키가 필요 없습니다.
- 실제 공공 RFP 한글 파일로 시험하려면 `agent/test/fixtures/real/*.hwp` 에 넣습니다.
- 공용 코드 해시 계산: `node agent/scripts/code-hash.mjs [폴더]`
  - 파일 이름순으로 `이름\n<내용 sha256>\n` 을 이어 붙인 글의 sha256 입니다.
  - 내용의 줄바꿈은 LF 로 맞춘 뒤 해시합니다.
