# 입찰알리미 PC 에이전트 갱신. 관리자 권한 PowerShell 에서 새 코드(bid 폴더)를 받은 뒤 실행합니다.
#   powershell -ExecutionPolicy Bypass -File .\agent\scripts\update.ps1
# .env, data\, logs\, cli\, venv\ 는 그대로 둡니다. 끝나면 자체 점검을 돌리고 작업을 다시 시작합니다.
param([string]$Target = "C:\bidagent")
$ErrorActionPreference = "Stop"
$Src = Split-Path -Parent $PSScriptRoot
$Repo = Split-Path -Parent $Src
if (-not (Test-Path $Target)) { Write-Error "$Target 가 없습니다. install.ps1 을 먼저 실행해 주세요."; exit 1 }

Write-Host "작업 멈추는 중..."
Stop-ScheduledTask -TaskName "BidAgent" -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*$Target*agent.mjs*" } | ForEach-Object { & taskkill /PID $_.ProcessId /T /F | Out-Null }

Write-Host "파일 복사 중..."
$skip = @(".env", "data", "logs", "work", "cli", "venv", "shared", "agent.lock", "node_modules")
Get-ChildItem $Src -Force | Where-Object { $skip -notcontains $_.Name } | ForEach-Object { Copy-Item $_.FullName -Destination $Target -Recurse -Force }
Remove-Item "$Target\shared\*.js" -Force -ErrorAction SilentlyContinue
Copy-Item "$Repo\src\collect\*.js" "$Target\shared\" -Force

Write-Host "`n자체 점검:"
Push-Location $Target
& node selftest.mjs --quick
Pop-Location
Write-Host "공용 코드 해시가 바뀌었으면 위의 값을 /admin/settings 의 '공용 코드 해시' 칸에 넣어 주세요."

Start-ScheduledTask -TaskName "BidAgent"
Write-Host "다시 시작했습니다."
