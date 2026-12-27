@echo off
setlocal
title Asha Interiors - Local website
cd /d "%~dp0" || exit /b 1
where node >nul 2>&1
if errorlevel 1 goto missing
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if errorlevel 1 goto missing
if exist "node_modules\nodemailer\package.json" goto start
where npm.cmd >nul 2>&1
if errorlevel 1 goto missing
echo Installing Asha Interiors dependencies from the locked package list...
call npm.cmd ci --ignore-scripts --no-audit --no-fund
if errorlevel 1 goto failed
:start
echo Keep this window open while using the site. Press Ctrl+C to stop.
echo If the site is already running, open http://127.0.0.1:4196/admin#alerts
node server.mjs
if errorlevel 1 goto failed
exit /b 0
:missing
echo Install Node.js 24 with npm from https://nodejs.org/ and try again.
:failed
pause
exit /b 1
