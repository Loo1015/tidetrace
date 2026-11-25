@echo off
chcp 65001 >nul
set "LL_SERVE=%~dp0serve.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',('\"' + $env:LL_SERVE + '\"'))"
