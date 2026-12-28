@echo off
cd /d "%~dp0"
if exist "node_modules\electron\dist\electron.exe" (
  start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0"
  exit /b
)
if not exist "node_modules\electron\cli.js" (
  echo As dependencias ainda nao foram instaladas. Consulte o arquivo README.md.
  pause
  exit /b 1
)
call npm start
if errorlevel 1 pause
