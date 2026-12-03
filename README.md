<div align="center">

# SpatialPulse — AR/VR Telemetry Studio

**Full-Stack PostgreSQL 16 Schema Benchmarking Platform & Interactive Three.js 3D VR Telemetry Simulator**

[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.165-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge)](./LICENSE)

*Empirically comparing **Wide Table**, **Normalized Event-Subtype**, and **JSONB Document** schemas in PostgreSQL 16 under mixed-frequency spatial telemetry workloads.*

[Quickstart](#-quickstart) · [Benchmark Findings](#-verified-100000-event-benchmark-findings) · [Architecture](#%EF%B8%8F-architecture) · [API Reference](#-api-reference) · [Research Paper (PDF)](./Team12_CSE311_DBMS_Assignment.pdf)

</div>

---

## Why SpatialPulse?

AR/VR & 3D game engines emit **mixed-frequency, heterogeneous telemetry**:
- **High-frequency 6-DoF pose streams (~47% of volume)**: headset/controller position (`pos_x/y/z`), orientation (`rot_x/y/z`), and frame rate (`fps`).
- **Discrete gameplay & lifecycle events**: `session_start`, `level_start`, `interaction`, `level_complete`, and `session_end`.
- **Rare diagnostic faults (~5% of sessions)**: `crash` events carrying `error_code`, `stack_trace`, and low `fps`.

**SpatialPulse** ingests the **exact same 7 canonical event types** into three competing PostgreSQL 16 physical schemas simultaneously, verifies **100% analytical result equivalence** across all three, and measures real `COPY` ingestion throughput, Funnel & Retention query latency, and disk footprint.

---

## Key Features (4-Tab Analytics Studio)

| Tab | Module | Capabilities |
| :-: | :--- | :--- |
| **1** | **Schema Explorer** | Interactive 4-event switcher (`Session Start`, `Object Interaction`, `Pose Sample`, `Crash Event`) showing real-time `NULL` sparsity percentages in Wide Table, Foreign Key links in Event Table, and clean nested JSONB payloads in Document Table. |
| **2** | **3D VR Simulator** | Interactive **Three.js** dark sci-fi WebGL arena with 6 floating glowing targets, raycast click scoring, orbit camera controls, **2 Hz live pose streaming**, simulated `GPU_OOM` / `TRACKING_LOST` crashes, and 3-second auto-flush with per-schema write latency. |
| **3** | **Benchmark Studio** | Deterministic 14-day synthetic cohort/funnel generator (`10k` to `500k` events via PostgreSQL `COPY FROM STDIN`), animated 3-step stepper, cross-schema equivalence verification strip, Winner KPI cards, 3 **Recharts** bar charts, and **CSV export**. |
| **4** | **SQL Query Inspector** | Side-by-side PostgreSQL 16 SQL for the **4-Step Ordered Funnel** (`t1 < t2 < t3 < t4`) and **Day-1 / Day-7 Cohort Retention** queries with `avg / min / max ms` timings, architectural notes, and 1-click **Copy SQL**. |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    subgraph FE["Frontend — React 19 + Vite (:5173)"]
        T1["1. Schema Explorer"]
        T2["2. Three.js 3D VR Arena\n(2 Hz Pose + Raycast)"]
        T3["3. Benchmark Studio\n(Recharts + CSV)"]
        T4["4. SQL Query Inspector"]
    end

    subgraph BE["Backend — FastAPI + psycopg v3 (:8001)"]
        API["REST API\n/api/events · /api/generate\n/api/benchmarks · /api/health"]
        COPY["PostgreSQL COPY\nBulk Loader + ANALYZE"]
        BENCH["3-Run Timing Harness\n+ Equivalence Verifier"]
    end

    subgraph DB["Database — PostgreSQL 16 Docker (:5432)"]
        WA["Schema A: Wide\ntelemetry_wide (20 cols)"]
        EV["Schema B: Event\nevents_core + 3 subtypes"]
        DOC["Schema C: Document\ntelemetry_doc (JSONB + GIN)"]
    end

    FE -- "Vite /api Proxy (JSON)" --> API
    API --> COPY
    API --> BENCH
    COPY -- "COPY FROM STDIN" --> WA & EV & DOC
    BENCH -- "Funnel / Retention / pg_relation_size" --> WA & EV & DOC
```

---

## 📊 Verified 100,000-Event Benchmark Findings

Measured on **PostgreSQL 16** (`telemetry_db`) with `POST /api/generate?count=100000&reset=true` and `GET /api/benchmarks?runs=3` (post-`ANALYZE`, **`✓ Query Equivalence Verified`** across all 3 schemas):

- **4-Step Ordered Funnel (`t1 < t2 < t3 < t4`)**: `11,762` (`session_start`) → `9,407` (`level_start`) → `7,640` (`interaction`, `level_id IS NOT NULL`) → `4,742` (`level_complete`)
- **UTC Cohort Retention**: **Day-1**: `49.75%` · **Day-7**: `26.68%`

| Schema Design | Physical Tables | COPY Ingestion (events/sec) | Funnel Avg (ms) | Retention Avg (ms) | Table (MB) | Index (MB) | Total Storage (MB) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Wide Table** (Indigo) | `telemetry_wide` | **59,668** | **89.51** | 97.26 | 13.375 | 18.188 | **31.594** |
| **Event Table** (Emerald) | `events_core` + 3 subtypes | 44,603 | 96.02 | 87.78 | 16.703 | 21.414 | 38.219 |
| **Document (JSONB)** (Amber) | `telemetry_doc` + GIN | 36,913 | 123.91 | **82.35** | 32.125 | 26.289 | 58.461 |

### Key Takeaways
1. **Fastest Ingestion & Smallest Disk Footprint — Wide Table**: Single-table `COPY` reaches **59,668 events/sec** (**62% faster** than Document) and uses **31.594 MB** (**46% smaller** than Document) thanks to PostgreSQL's compact 1-bit-per-column `NULL` bitmap.
2. **Lowest Combined Analytical Latency — Event Table (`183.80 ms`)**: Keeping `events_core` narrow accelerates envelope-only cohort retention scans (`87.78 ms` vs. Wide's `97.26 ms`), while paying a small `LEFT JOIN event_interactions` cost on attribute-filtered funnels (`96.02 ms`).
3. **Schemaless Evolution vs. Storage Overhead — Document (JSONB)**: Avoids `ALTER TABLE` migrations for evolving VR hardware telemetry and achieves fast functional-index retention (`82.35 ms`), at the cost of **1.85×** Wide's disk footprint (`58.461 MB`) from repeated JSON keys + `GIN (payload jsonb_path_ops)`.

---

## 🚀 Quickstart

### Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- Python 3.11+
- Node.js 20+

### Option A — 1-Click Windows Launch
After first-time dependency setup, simply double-click [`start-project.bat`](./start-project.bat) to boot PostgreSQL 16, FastAPI (`:8001`), and Vite (`:5173`) automatically.

### Option B — Manual Setup (3 Terminals)

**1. Start PostgreSQL 16 & Deploy Schemas**
```bash
docker compose up -d --wait
docker exec -i telemetry_db psql -U admin -d telemetry -v ON_ERROR_STOP=1 < backend/schemas.sql
```

**2. Setup & Start FastAPI Backend (Port `8001`)**
```bash
cp backend/.env.example backend/.env
python -m venv backend/.venv

# Windows PowerShell
backend\.venv\Scripts\pip.exe install -r backend\requirements.txt
cd backend && .\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8001 --reload

# macOS / Linux
# backend/.venv/bin/pip install -r backend/requirements.txt
# cd backend && ./.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8001 --reload
```

**3. Setup & Start React / Vite Frontend (Port `5173`)**
```bash
cp frontend/.env.example frontend/.env
cd frontend
npm install
npm run dev
```

Open **[http://localhost:5173](http://localhost:5173)** — the top-right status pill turns green (`Connected · ... events`).

---

## 🔌 API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Verifies PostgreSQL connectivity (`SELECT 1`) and returns exact row counts across all 6 tables. |
| `POST` | `/api/events` | Ingests a live batch of canonical `TelemetryEvent`s into all 3 schemas and returns per-schema write latency (`ms`). |
| `DELETE` | `/api/events` | Truncates all telemetry tables cleanly (`RESTART IDENTITY CASCADE`). |
| `POST` | `/api/generate?count=100000&reset=true` | Generates deterministic 14-day synthetic AR/VR telemetry, bulk-loads all 3 schemas via `COPY`, runs `ANALYZE`, and returns throughput (`events/sec`). |
| `GET` | `/api/benchmarks?runs=3` | Runs timed Funnel & Day-1/Day-7 Retention queries across all 3 schemas, verifies output equivalence, measures table/index storage (`MB`), and returns inspectable SQL. |

Interactive Swagger UI available at `http://localhost:8001/docs`.

---

## 📁 Project Structure

```text
.
├── backend/
│   ├── schemas.sql         # Idempotent PostgreSQL 16 DDL (6 tables, 16 indexes)
│   ├── db.py               # psycopg v3 connection helper, counts, truncate
│   ├── models.py           # Pydantic v2 telemetry & benchmark schemas
│   ├── generator.py        # 14-day synthetic cohort/funnel generator + COPY bulk loaders
│   ├── benchmark.py        # Equivalent Funnel & Retention SQL, timing harness, storage
│   ├── main.py             # FastAPI app with CORS & live ingestion pipeline
│   ├── requirements.txt    # Python dependencies
│   └── tests/              # Automated API, generator, benchmark & audit test scripts
├── frontend/
│   ├── src/
│   │   ├── api.js          # Resilient Vite /api proxy + fallback client
│   │   ├── constants/schemas.js
│   │   ├── App.jsx         # Sticky top navbar + 5s /api/health poller
│   │   └── components/     # SchemaExplorer, VRSimulator, BenchmarkStudio, QueryInspector
│   └── vite.config.js      # Vite 6 + Tailwind v4 + /api proxy config
├── docker-compose.yml      # PostgreSQL 16 container (telemetry_db)
├── start-project.bat       # Windows 1-click full-stack launcher
├── Team12_CSE311_DBMS_Assignment.pdf  # Q1-style Research Paper Report
├── LICENSE                 # MIT License
└── README.md
```

---

## Authors & License

Built by **Turjoy Datta Chowdhury** & **Tenveer Ahmed Fahim** — *Department of Computer Science and Engineering, Daffodil International University (CSE311: Database Management System, Team 12)*.

Released under the [MIT License](./LICENSE).
