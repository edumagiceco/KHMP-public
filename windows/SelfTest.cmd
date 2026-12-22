@echo off
cd /d "%~dp0"
if exist FuelOffice-test.json move /y FuelOffice-test.json "Previous-test-%RANDOM%-%RANDOM%.json" >nul
if exist FuelOffice-test.json goto error
echo Starting offline self test in a temporary profile...
start "" /wait "%~dp0FuelOffice.exe" --self-test
if not exist FuelOffice-test.json goto error
type FuelOffice-test.json
findstr /C:"error" FuelOffice-test.json >nul
if not errorlevel 1 goto failed
findstr /C:"backup restore" FuelOffice-test.json >nul
if errorlevel 1 goto failed
echo PASS
echo.
pause
exit /b
:failed
echo TEST FAILED - check FuelOffice-test.json
pause
exit /b 1
:error
echo No report written. Extract the whole archive to a writable local folder.
pause
