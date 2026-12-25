# REM TANGAN — Local Dev Launcher (Windows PowerShell)
# Menjalankan Backend FastAPI (8000) dan Frontend Next.js (3000) di jendela terpisah.

$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"

Write-Host "Starting REM TANGAN Backend (FastAPI :8000)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location -LiteralPath '$backend'; python -m uvicorn app.main:app --reload --port 8000"

Start-Sleep -Seconds 2

Write-Host "Starting REM TANGAN Frontend (Next.js :3000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location -LiteralPath '$frontend'; npm run dev"

Write-Host "Done! Open http://localhost:3000 (Backend API Docs: http://localhost:8000/docs)" -ForegroundColor Yellow
