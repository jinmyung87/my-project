# 입찰알리미 PC 에이전트 설치 (명세 3.3). 관리자 권한 PowerShell 에서 한 번 실행합니다.
#   powershell -ExecutionPolicy Bypass -File .\agent\scripts\install.ps1
# 하는 일
#   1. 일반 사용자 계정 bidagent 만들기 (관리자 아님, 비밀번호는 무작위로 만들어 작업 등록에만 쓰고 저장·출력하지 않음)
#   2. agent\ 와 ..\src\collect\*.js 를 C:\bidagent 로 복사 (shared\)
#   3. 폴더 권한: .env 는 bidagent 와 관리자만 읽기, work\ logs\ data\ 는 bidagent 만 쓰기, 코드 폴더는 읽기 전용
#   4. (묻고 나서) Claude Code CLI 고정 버전 설치: npm install --prefix C:\bidagent\cli
#   5. (묻고 나서) Python 가상환경 + pypdf, olefile
#   6. 작업 스케줄러 BidAgent 등록 (시작 1분 뒤, 로그온 여부와 관계없이, 가장 높은 권한 끔, 중복 실행 안 함)
#   7. 전원 설정 안내만 출력 (바꾸지 않음)
param(
  [string]$Target = "C:\bidagent",
  [string]$CliVersion = "",          # 예: 2.3.4  (비우면 CLI 를 설치하지 않음)
  [switch]$SkipCli,
  [switch]$SkipPython,
  [switch]$Yes                       # 묻지 않고 기본값으로 진행
)
$ErrorActionPreference = "Stop"
$Src = Split-Path -Parent $PSScriptRoot          # ...\bid\agent
$Repo = Split-Path -Parent $Src                    # ...\bid
$User = "bidagent"

function Say($m) { Write-Host "  $m" }
function Ask($q) { if ($Yes) { return $true }; $a = Read-Host "$q (y/n)"; return ($a -eq "y" -or $a -eq "Y") }

$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Error "관리자 권한 PowerShell 에서 실행해 주세요."; exit 1 }
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Error "Node.js 22.5 이상을 먼저 설치해 주세요 (https://nodejs.org)."; exit 1 }
$nv = (& $node -p "process.versions.node")
Say "Node $nv ($node)"

# 1) 계정
Write-Host "`n[1/7] 계정 $User"
$pwChars = (48..57) + (65..90) + (97..122) + (33, 35, 37, 42, 43, 45, 61, 63, 64)
$Plain = -join (1..32 | ForEach-Object { [char]($pwChars | Get-Random) })
$Secure = ConvertTo-SecureString $Plain -AsPlainText -Force
if (Get-LocalUser -Name $User -ErrorAction SilentlyContinue) {
  Set-LocalUser -Name $User -Password $Secure -PasswordNeverExpires $true
  Say "있던 계정의 비밀번호를 새로 정했습니다 (저장하지 않음)."
} else {
  New-LocalUser -Name $User -Password $Secure -PasswordNeverExpires -UserMayNotChangePassword -Description "입찰알리미 PC 에이전트" | Out-Null
  Add-LocalGroupMember -Group (Get-LocalGroup -SID "S-1-5-32-545").Name -Member $User   # Users
  Say "계정을 만들었습니다 (관리자 아님)."
}

# 2) 복사
Write-Host "`n[2/7] 파일 복사 → $Target"
New-Item -ItemType Directory -Force $Target, "$Target\shared", "$Target\work", "$Target\logs", "$Target\data", "$Target\data\inbox" | Out-Null
$skip = @(".env", "data", "logs", "work", "cli", "venv", "shared", "agent.lock", "node_modules")
Get-ChildItem $Src -Force | Where-Object { $skip -notcontains $_.Name } | ForEach-Object { Copy-Item $_.FullName -Destination $Target -Recurse -Force }
Copy-Item "$Repo\src\collect\*.js" "$Target\shared\" -Force
if (-not (Test-Path "$Target\.env")) { Copy-Item "$Src\.env.example" "$Target\.env"; Say ".env 를 만들었습니다. 메모장으로 열어 토큰을 넣어 주세요." }

# 3) 권한
Write-Host "`n[3/7] 폴더 권한"
icacls $Target /inheritance:r /grant:r "*S-1-5-32-544:(OI)(CI)F" "SYSTEM:(OI)(CI)F" "${User}:(OI)(CI)RX" | Out-Null
foreach ($d in "work", "logs", "data") { icacls "$Target\$d" /grant:r "${User}:(OI)(CI)M" | Out-Null }
icacls "$Target\.env" /inheritance:r /grant:r "*S-1-5-32-544:F" "SYSTEM:F" "${User}:R" | Out-Null
Say "끝. 코드 폴더는 $User 에게 읽기 전용입니다. 잠금 파일은 data\agent.lock 에 둡니다."

# 4) Claude Code CLI (선택)
Write-Host "`n[4/7] Claude Code CLI"
if ($SkipCli -or -not $CliVersion) { Say "건너뜀 (-CliVersion 2.x.y 로 실행하면 설치합니다). 'api' 엔진만 쓸 때는 필요 없습니다." }
elseif (Ask "@anthropic-ai/claude-code@$CliVersion 을 npm 으로 내려받아 $Target\cli 에 설치할까요?") {
  New-Item -ItemType Directory -Force "$Target\cli" | Out-Null
  & npm install --prefix "$Target\cli" --no-fund --no-audit --save-exact "@anthropic-ai/claude-code@$CliVersion"
  if ($LASTEXITCODE -ne 0) { Write-Warning "CLI 설치 실패. 나중에 다시 실행해 주세요." }
  else {
    (Get-Content "$Target\.env") -replace '^CLAUDE_CLI_VERSION=.*', "CLAUDE_CLI_VERSION=$CliVersion" | Set-Content "$Target\.env" -Encoding UTF8
    Say "설치함. 고정 버전 $CliVersion 을 .env 에 적었습니다."
  }
}

# 5) Python (선택)
Write-Host "`n[5/7] Python (선택)"
$py = (Get-Command py -ErrorAction SilentlyContinue).Source
if ($SkipPython -or -not $py) { Say "건너뜀. Node 추출기만 씁니다." }
elseif (Ask "Python 가상환경을 만들고 pypdf, olefile 을 내려받아 설치할까요?") {
  & $py -3 -m venv "$Target\venv"
  & "$Target\venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r "$Target\requirements.txt"
  if ($LASTEXITCODE -eq 0) {
    (Get-Content "$Target\.env") -replace '^PYTHON=.*', "PYTHON=$Target\venv\Scripts\python.exe" | Set-Content "$Target\.env" -Encoding UTF8
    Say "설치함."
  } else { Write-Warning "pip 설치 실패. Node 추출기만 씁니다." }
}

# 6) 작업 스케줄러
Write-Host "`n[6/7] 작업 스케줄러 BidAgent"
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\cmd.exe" -Argument "/c `"$Target\scripts\run.cmd`"" -WorkingDirectory $Target
$trigger = New-ScheduledTaskTrigger -AtStartup
$trigger.Delay = "PT1M"
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RunOnlyIfNetworkAvailable -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$settings.RestartCount = 0
Unregister-ScheduledTask -TaskName "BidAgent" -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName "BidAgent" -Action $action -Trigger $trigger -Settings $settings -User "$env:COMPUTERNAME\$User" -Password $Plain -RunLevel Limited -Description "입찰알리미 PC 에이전트" | Out-Null
$Plain = $null; $Secure = $null
Say "등록함: 컴퓨터를 켜고 1분 뒤 $User 계정으로 시작합니다 (로그온하지 않아도)."

# 7) 안내
Write-Host "`n[7/7] 직접 하실 일"
Say "1) 메모장으로 $Target\.env 를 열어 AGENT_TOKEN, AGENT_SECRETS_TOKEN 을 넣습니다 (wrangler secret 으로 넣은 값과 같게)."
Say "2) 설정 > 시스템 > 전원: 절전 모드 '안 함'. Windows 업데이트 '사용 시간'을 낮 시간으로."
Say "3) 점검: cd $Target; node selftest.mjs   (공용 코드 해시를 /admin/settings 에 넣습니다)"
Say "4) 시작: Start-ScheduledTask -TaskName BidAgent   (또는 재부팅)"
Write-Host "`n설치를 마쳤습니다."
