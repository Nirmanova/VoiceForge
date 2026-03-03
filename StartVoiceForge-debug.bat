@echo off
title VoiceForge Launcher (Debug)
cd /d "%~dp0"

echo ============================================
echo   VoiceForge - Starting up...
echo ============================================
echo.

REM Kill leftover electron
echo [1/5] Cleaning up old processes...
taskkill /F /IM electron.exe /T >nul 2>&1
timeout /t 1 /nobreak >nul

REM Only install node_modules if missing
echo [2/5] Checking Node dependencies...
IF NOT EXIST "%~dp0node_modules\" (
  echo First run: installing Node dependencies...
  call npm install
  if %errorlevel% neq 0 (
    echo WARNING: npm install had issues. Continuing anyway...
  )
) ELSE (
  echo Node dependencies ready.
)

REM Install Python deps if needed
echo [3/5] Checking Python dependencies...
IF NOT EXIST "backend\.pip_installed" (
  pip install -r backend\requirements.txt -q
  if %errorlevel% equ 0 echo.> backend\.pip_installed
) ELSE (
  echo Python dependencies ready.
)

REM Start Vite dev server in minimized window
echo [4/5] Starting Vite dev server...
start /min "VoiceForge-Vite" cmd /c "cd /d "%~dp0" && npm run dev:vite"

REM Wait for Vite to be ready (port 5000)
echo      Waiting for Vite to be ready...
:WAIT_VITE
timeout /t 2 /nobreak >nul
curl -s http://localhost:5000 >nul 2>&1
if %errorlevel% neq 0 goto WAIT_VITE

REM Build and launch Electron (Electron starts the Python backend automatically)
echo [5/5] Building and launching Electron...
call npm run build:electron
if %errorlevel% neq 0 (
  echo ERROR: Electron build failed. Check terminal for errors.
  pause
  exit /b 1
)

echo.
echo Launching VoiceForge (Electron starts the Python backend automatically)...
npm run dev:electron

REM When Electron exits, clean up Vite
echo.
echo Shutting down background processes...
taskkill /F /FI "WINDOWTITLE eq VoiceForge-Vite" >nul 2>&1
echo Done.
exit
