@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "$f = Join-Path $env:TEMP 'lifeline-v020-server.pid'; if (Test-Path -LiteralPath $f) { $p = (Get-Content -LiteralPath $f | Select-Object -First 1).Trim(); if ($p -match '^\d+$') { $proc = Get-Process -Id ([int]$p) -ErrorAction SilentlyContinue; if ($proc -and $proc.ProcessName -match 'powershell|pwsh') { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } }; Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }"
