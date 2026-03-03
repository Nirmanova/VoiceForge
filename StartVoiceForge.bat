@echo off
REM Launch VoiceForge — one click, everything starts automatically.
REM For debugging with visible console output, use StartVoiceForge-debug.bat instead.
cd /d "%~dp0"

REM Only install node_modules if missing (skip on subsequent launches)
IF NOT EXIST "%~dp0node_modules\" (
  echo First run: installing dependencies...
  call npm install
)

REM Start hidden via VBS (no console windows)
start "" wscript.exe "%~dp0StartVoiceForge.vbs"
exit
