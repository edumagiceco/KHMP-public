@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 (python launch_live.py) else (py -3 launch_live.py)
if errorlevel 1 pause
