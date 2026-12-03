@echo off
title Team 12 — AR/VR Telemetry Full-Stack Launcher
echo ============================================================
echo   Team 12: AR/VR Telemetry Schema Benchmark — Quick Start
echo ============================================================

cd /d "%~dp0"

echo [1/3] Checking Docker PostgreSQL 16 (telemetry_db)...
docker info >nul 2>&1
if errorlevel 1 (
    echo Starting Docker Desktop...
    start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
    echo Waiting 25 seconds for Docker Desktop engine...
    timeout /t 25 /nobreak >nul
)
docker compose up -d --wait
docker exec -i telemetry_db psql -U admin -d telemetry -t -c "SELECT to_regclass('public.telemetry_wide');" | findstr "telemetry_wide" >nul
if errorlevel 1 (
    echo Initializing PostgreSQL schemas...
    docker exec -i telemetry_db psql -U admin -d telemetry -v ON_ERROR_STOP=1 < backend\schemas.sql
)

echo [2/3] Starting FastAPI Backend on http://127.0.0.1:8001 ...
start "Team12 FastAPI Backend (:8001)" cmd /k "cd /d "%~dp0backend" && .\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8001 --reload"

echo [3/3] Starting Vite React Frontend on http://localhost:5173 ...
start "Team12 Vite Frontend (:5173)" cmd /k "cd /d "%~dp0frontend" && npm run dev"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"
echo Done! Both servers are running in separate windows.
