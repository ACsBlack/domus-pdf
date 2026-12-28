@echo off
powershell.exe -NoProfile -File "%~dp0scripts\register-windows.ps1" -OpenSettings
if errorlevel 1 echo Nao foi possivel concluir a integracao.
pause
