@echo off
setlocal
cd /d "%~dp0"
if not defined FUEL_PORT set FUEL_PORT=8812
set "ARCH="
for /f %%A in ('docker version --format "{{.Server.Arch}}"') do set ARCH=%%A
if "%ARCH%"=="amd64" set FUEL_IMAGE=khmp-ai4pm:20261212-amd64
if "%ARCH%"=="arm64" set FUEL_IMAGE=khmp-ai4pm:20261212
if not exist "demo-%ARCH%.tar.gz" goto error
docker load -i "demo-%ARCH%.tar.gz" || goto error
docker compose up -d --no-build --pull never --wait || goto error
start "" "http://127.0.0.1:%FUEL_PORT%/"
exit /b 0
:error
echo Check Docker Desktop, Linux containers and the extracted files.
pause
exit /b 1
