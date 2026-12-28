@echo off
powershell.exe -NoProfile -File "%~dp0scripts\unregister-windows.ps1"
if errorlevel 1 echo Nao foi possivel remover a integracao.
pause
