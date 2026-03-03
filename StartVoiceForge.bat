@echo off
REM Launch VoiceForge with all background windows hidden.
REM For debugging with visible console output, use StartVoiceForge-debug.bat instead.
cd /d "%~dp0"

REM Ensure node_modules exist so npm run works on first launch (runs briefly before hidden VBS takes over)
echo Ensuring Node dependencies...
call npm install
if %errorlevel% neq 0 (
  echo WARNING: npm install had issues. Continuing anyway...
)

start "" wscript.exe "%~dp0StartVoiceForge.vbs"
exit
