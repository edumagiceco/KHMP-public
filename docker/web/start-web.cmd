@echo off
setlocal
cd /d "%~dp0"
if not defined AI4PM_WEB_PORT set AI4PM_WEB_PORT=18822
set "ARCH="
for /f %%A in ('docker version --format "{{.Server.Arch}}"') do set ARCH=%%A
if "%ARCH%"=="amd64" set AI4PM_WEB_IMAGE=khmp-ai4pm-web:20261212-amd64
if "%ARCH%"=="arm64" set AI4PM_WEB_IMAGE=khmp-ai4pm-web:20261212
if not exist "web-%ARCH%.tar.gz" goto error
docker load -i "web-%ARCH%.tar.gz" || goto error
docker compose -f compose.web.yaml up --no-build --pull never -d --wait || goto error
start "" "http://127.0.0.1:%AI4PM_WEB_PORT%/"
exit /b 0
:error
echo Check Docker Desktop, Linux containers and the complete ZIP contents.
pause
exit /b 1
