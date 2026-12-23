@echo off
title Khmer Motion ^& Text Studio (http://localhost:8765)
cd /d "%~dp0"

echo Checking if Khmer Studio server is already running...
powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/api/ping' -TimeoutSec 2; if ($r.ok) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 (
  echo Server is already running! Opening http://localhost:8765 ...
  start "" http://localhost:8765
  exit /b 0
)

echo Starting Khmer Studio Server (with Transparent .MOV Alpha Export) on http://localhost:8765 ...
python server.py 8765 --open
if %errorlevel% neq 0 (
  echo.
  echo [ERROR] Could not start with 'python'. Trying 'py'...
  py server.py 8765 --open
)
echo.
pause
