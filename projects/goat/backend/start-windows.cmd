@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install it from https://nodejs.org/ and reopen this launcher.
  pause
  exit /b 1
)
if not exist media mkdir media
echo Put completed authorized videos in: %CD%\media
echo Restart this server after adding videos.
if "%~1"=="" (
  node server.mjs
) else (
  node server.mjs "%~1"
)
pause
