@echo off
rem BidAgent runner. Task Scheduler (task "BidAgent") starts this file.
rem Exit code 3 (update required) waits 10 minutes; anything else waits 10 seconds, then restarts.
setlocal
cd /d "%~dp0.."
set "NODE=node"
if exist "C:\Program Files\nodejs\node.exe" set "NODE=C:\Program Files\nodejs\node.exe"
:loop
"%NODE%" agent.mjs
set "CODE=%ERRORLEVEL%"
if "%CODE%"=="3" (
  timeout /t 600 /nobreak >nul
) else (
  timeout /t 10 /nobreak >nul
)
goto loop
