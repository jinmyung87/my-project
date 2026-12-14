# 작업 스케줄러 등록 (install.ps1, update.ps1 이 불러 씁니다). 관리자 권한이 필요합니다.
# 꺼지면 다시 켜지는 장치 네 겹:
#   1. run.cmd: node 가 끝나거나 죽으면 10초 뒤 다시 실행 (갱신 필요일 때만 10분 뒤)
#   2. BidAgent 작업: 컴퓨터를 켜고 1분 뒤 시작 + 5분마다 "안 돌고 있으면 시작" (cmd 창째 꺼져도 5분 안에 다시 켜짐)
#   3. BidAgent 작업이 실패로 끝나면 1분 간격으로 다시 시작 (최대 999번)
#   4. BidAgentWatch 작업: 5분마다 scripts\watch.mjs. 프로세스는 있는데 30분 넘게 멈춰 있으면 끝냄 → 1번이 다시 켬
# 비밀번호는 무작위로 새로 만들어 계정과 작업에만 넣고 저장·출력하지 않습니다.

function Register-BidAgentTasks {
  param([Parameter(Mandatory)][string]$Target, [string]$User = "bidagent", [string]$Prefix = "BidAgent", [string]$Node = "",
        [switch]$TestAsMe)   # 시험용: 계정을 건드리지 않고 지금 사용자(로그온 중일 때만)로 등록
  $pwChars = (48..57) + (65..90) + (97..122) + (33, 35, 37, 42, 43, 45, 61, 63, 64)
  $plain = -join (1..32 | ForEach-Object { [char]($pwChars | Get-Random) })
  $secure = ConvertTo-SecureString $plain -AsPlainText -Force
  if (-not $TestAsMe) { Set-LocalUser -Name $User -Password $secure -PasswordNeverExpires $true }
  if (-not $Node) { $Node = (Get-Command node -ErrorAction SilentlyContinue).Source }
  if (Test-Path "C:\Program Files\nodejs\node.exe") { $Node = "C:\Program Files\nodejs\node.exe" }
  $every = New-TimeSpan -Minutes 5
  $principalUser = "$env:COMPUTERNAME\$User"
  $cred = @{ User = $principalUser; Password = $plain; RunLevel = "Limited" }
  if ($TestAsMe) { $cred = @{ Principal = (New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited) } }

  # 본체: 켤 때 + 5분마다 (이미 돌고 있으면 IgnoreNew 로 무시)
  $boot = New-ScheduledTaskTrigger -AtStartup
  $boot.Delay = "PT1M"
  $tick = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval $every
  $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\cmd.exe" -Argument "/c `"$Target\scripts\run.cmd`"" -WorkingDirectory $Target
  $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -DontStopOnIdleEnd -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
  Unregister-ScheduledTask -TaskName $Prefix -Confirm:$false -ErrorAction SilentlyContinue
  Register-ScheduledTask -TaskName $Prefix -Action $action -Trigger @($boot, $tick) -Settings $settings @cred -Description "입찰알리미 PC 에이전트 (꺼지면 5분 안에 다시 시작)" | Out-Null

  # 감시: 5분마다, 최대 2분
  $wtick = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(3) -RepetitionInterval $every
  $waction = New-ScheduledTaskAction -Execute $Node -Argument "`"$Target\scripts\watch.mjs`"" -WorkingDirectory $Target
  $wsettings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2) -StartWhenAvailable `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -Hidden
  Unregister-ScheduledTask -TaskName "${Prefix}Watch" -Confirm:$false -ErrorAction SilentlyContinue
  Register-ScheduledTask -TaskName "${Prefix}Watch" -Action $waction -Trigger $wtick -Settings $wsettings @cred -Description "입찰알리미 PC 에이전트 감시 (30분 넘게 멈추면 다시 시작)" | Out-Null

  $plain = $null; $secure = $null
}
