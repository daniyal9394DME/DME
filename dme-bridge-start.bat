@echo off
rem DME&T Office: biometric bridge. Keeps sending new punches from the attendance machine to the app.
rem Put a shortcut to this file in the Startup folder (Windows key + R, type  shell:startup , Enter) so it starts with the computer.
title DME^&T biometric bridge - leave this window open
cd /d "%~dp0"
:loop
py -3 dme-bridge.py
echo The bridge stopped. Starting again in 60 seconds...
timeout /t 60 /nobreak >nul
goto loop