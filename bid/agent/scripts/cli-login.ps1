# (선택) Claude Code CLI 구독 인증 준비. /admin/settings 에서 AI 엔진 "cli" + 인증 "subscription" 을 고를 때만 씁니다.
# 알림: Anthropic 의 Claude Code 법적 고지는 Free/Pro/Max 요금제 인증으로 다른 사람(고객)의 요청을 대신 처리하는 것을
#       허용하지 않습니다. 이 설정을 쓸지는 사장님이 판단합니다. 에이전트는 쓸 때마다 로그에 이 알림을 남깁니다.
# 관리자 권한 PowerShell 에서 실행합니다.
#   powershell -ExecutionPolicy Bypass -File C:\bidagent\scripts\cli-login.ps1
param([string]$Target = "C:\bidagent")
$ErrorActionPreference = "Stop"
$cli = "$Target\cli\node_modules\@anthropic-ai\claude-code\cli.js"
if (-not (Test-Path $cli)) { Write-Error "CLI 가 없습니다. install.ps1 -CliVersion <버전> 으로 먼저 설치해 주세요."; exit 1 }
$home2 = "$Target\subhome"
New-Item -ItemType Directory -Force "$home2\.claude" | Out-Null
icacls $home2 /inheritance:r /grant:r "*S-1-5-32-544:(OI)(CI)F" "SYSTEM:(OI)(CI)F" "bidagent:(OI)(CI)M" | Out-Null

Write-Host "알림: Anthropic 의 Claude Code 법적 고지는 Free/Pro/Max 요금제 인증으로 다른 사람의 요청을 대신 처리하는 것을 허용하지 않습니다."
Write-Host "Claude Code 가 열리면 /login 을 입력해 로그인하고, 끝나면 /exit 로 닫아 주세요."
$env:CLAUDE_CONFIG_DIR = "$home2\.claude"
$env:USERPROFILE = $home2
& node $cli
Remove-Item Env:\CLAUDE_CONFIG_DIR

icacls $home2 /grant:r "bidagent:(OI)(CI)M" /T | Out-Null
(Get-Content "$Target\.env") -replace '^CLAUDE_SUBSCRIPTION_HOME=.*', "CLAUDE_SUBSCRIPTION_HOME=$home2" | Set-Content "$Target\.env" -Encoding UTF8
Write-Host "준비했습니다. .env 의 CLAUDE_SUBSCRIPTION_HOME=$home2"
