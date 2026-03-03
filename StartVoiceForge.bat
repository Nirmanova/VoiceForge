@echo off
REM Launch VoiceForge with all background windows hidden.
REM For debugging with visible console output, use StartVoiceForge-debug.bat instead.
cd /d "%~dp0"
start "" wscript.exe "%~dp0StartVoiceForge.vbs"
exit
