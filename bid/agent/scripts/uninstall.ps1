# 입찰알리미 PC 에이전트 제거. 관리자 권한 PowerShell 에서 실행합니다.
#   powershell -ExecutionPolicy Bypass -File C:\bidagent\scripts\uninstall.ps1
# 작업 스케줄러 등록을 지우고, 물어본 뒤 계정과 폴더를 지웁니다.
param([string]$Target = "C:\bidagent", [switch]$KeepFiles)
$ErrorActionPreference = "Continue"
# 먼저 등록을 지운다 (5분마다 다시 켜는 장치가 있어서, 프로세스만 끄면 다시 켜짐)
foreach ($t in "BidAgent", "BidAgentWatch") {
  Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $t -Confirm:$false -ErrorAction SilentlyContinue
}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*$Target*" } | ForEach-Object { & taskkill /PID $_.ProcessId /T /F | Out-Null }
Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -like "*$Target*run.cmd*" } | ForEach-Object { & taskkill /PID $_.ProcessId /T /F | Out-Null }
Write-Host "작업 스케줄러 등록을 지웠습니다."

$a = Read-Host "계정 bidagent 를 지울까요? (y/n)"
if ($a -eq "y") { Remove-LocalUser -Name "bidagent" -ErrorAction SilentlyContinue; Write-Host "계정을 지웠습니다." }

if (-not $KeepFiles) {
  $b = Read-Host "$Target 폴더를 모두 지울까요? .env 의 토큰과 data\ 의 로컬 사본도 함께 지워집니다. 되돌릴 수 없습니다. (y/n)"
  if ($b -eq "y") { Remove-Item $Target -Recurse -Force; Write-Host "폴더를 지웠습니다." }
}
Write-Host "끝. Worker 의 AGENT_TOKEN, AGENT_SECRETS_TOKEN 도 새 값으로 바꿔 두세요 (wrangler secret put)."
