@echo off
title VoiceForge Launcher
cd /d "%~dp0"

echo ============================================
echo   VoiceForge - Starting up...
echo ============================================
echo.

REM Kill any leftover processes from previous session
echo [1/6] Cleaning up old processes...
taskkill /F /IM python.exe /T >nul 2>&1
taskkill /F /IM electron.exe /T >nul 2>&1
timeout /t 1 /nobreak >nul

REM Ensure node_modules exist so npm run works on first launch
echo [2/6] Checking Node dependencies...
call npm install
if %errorlevel% neq 0 (
  echo WARNING: npm install had issues. Continuing anyway...
)

REM Install/update Python dependencies (noisereduce, numpy, sarvamai, Pillow, pytesseract etc.)
echo [3/6] Checking Python dependencies...
pip install -r backend\requirements.txt -q >nul 2>&1
if %errorlevel% neq 0 (
  echo WARNING: pip install had issues. Continuing anyway...
)

REM Start Python backend in minimized window
echo [4/6] Starting Python backend...
start /min "VoiceForge-Backend" cmd /c "cd /d "%~dp0backend" && python main.py"
timeout /t 3 /nobreak >nul

REM Start Vite dev server in minimized window
echo [5/6] Starting Vite dev server...
start /min "VoiceForge-Vite" cmd /c "cd /d "%~dp0" && npm run dev:vite"

REM Wait for Vite to be ready (port 5000)
echo      Waiting for Vite to be ready...
:WAIT_VITE
timeout /t 2 /nobreak >nul
curl -s http://localhost:5000 >nul 2>&1
if %errorlevel% neq 0 goto WAIT_VITE

REM Build Electron main process
echo [6/6] Building and launching Electron...
call npm run build:electron
if %errorlevel% neq 0 (
  echo ERROR: Electron build failed. Check terminal for errors.
  pause
  exit /b 1
)

REM Launch Electron
npm run dev:electron

REM When Electron exits, clean up background processes
echo.
echo Shutting down background processes...
taskkill /F /FI "WINDOWTITLE eq VoiceForge-Backend" >nul 2>&1
taskkill /F /FI "WINDOWTITLE eq VoiceForge-Vite" >nul 2>&1
echo Done.
exit
