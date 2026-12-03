"""FastAPI backend and multi-schema live telemetry ingestion pipeline."""

from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from psycopg.types.json import Jsonb

try:
    from benchmark import NoTelemetryDataError, run_benchmarks
    from db import check_db_connection, get_conn, get_table_counts, truncate_all_schemas
    from generator import generate_and_load
    from models import (
        BenchmarkResponse,
        ClearResponse,
        EventBatchRequest,
        GenerateResponse,
        HealthResponse,
        IngestResponse,
        SchemaTimingMs,
        TelemetryEvent,
    )
except ImportError:
    from backend.benchmark import NoTelemetryDataError, run_benchmarks
    from backend.db import (
        check_db_connection,
        get_conn,
        get_table_counts,
        truncate_all_schemas,
    )
    from backend.generator import generate_and_load
    from backend.models import (
        BenchmarkResponse,
        ClearResponse,
        EventBatchRequest,
        GenerateResponse,
        HealthResponse,
        IngestResponse,
        SchemaTimingMs,
        TelemetryEvent,
    )

load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env")

INTERACTION_EVENT_TYPES: frozenset[str] = frozenset(
    {"level_start", "interaction", "level_complete"}
)


def _get_allowed_origins() -> list[str]:
    origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    env_origin = os.getenv("FRONTEND_ORIGIN", "").strip()
    if env_origin:
        for candidate in env_origin.split(","):
            cleaned = candidate.strip()
            if cleaned and cleaned not in origins:
                origins.append(cleaned)
    return origins


app = FastAPI(
    title="Team 12: AR/VR & Game Telemetry Schema Benchmark API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _to_wide_row(event: TelemetryEvent) -> tuple[Any, ...]:
    is_interaction = event.event_type in INTERACTION_EVENT_TYPES
    is_pose = event.event_type == "pose"
    is_crash = event.event_type == "crash"

    return (
        event.event_id,
        event.user_id,
        event.session_id,
        event.event_type,
        event.ts,
        event.device_model,
        event.app_version,
        event.level_id if is_interaction else None,
        event.target_id if is_interaction else None,
        event.interaction_type if is_interaction else None,
        event.score if is_interaction else None,
        event.pos_x if is_pose else None,
        event.pos_y if is_pose else None,
        event.pos_z if is_pose else None,
        event.rot_x if is_pose else None,
        event.rot_y if is_pose else None,
        event.rot_z if is_pose else None,
        event.fps if (is_pose or is_crash) else None,
        event.error_code if is_crash else None,
        event.stack_trace if is_crash else None,
    )


def _build_doc_payload(event: TelemetryEvent) -> dict[str, Any]:
    device: dict[str, Any] = {}
    if event.device_model is not None:
        device["model"] = event.device_model
    if event.app_version is not None:
        device["app_version"] = event.app_version

    payload: dict[str, Any] = {
        "user_id": event.user_id,
        "session_id": event.session_id,
        "event_type": event.event_type,
        "device": device,
    }

    if event.event_type in INTERACTION_EVENT_TYPES:
        interaction = {
            key: value
            for key, value in (
                ("level_id", event.level_id),
                ("target_id", event.target_id),
                ("interaction_type", event.interaction_type),
                ("score", event.score),
            )
            if value is not None
        }
        if interaction:
            payload["interaction"] = interaction
    elif event.event_type == "pose":
        pose = {
            key: value
            for key, value in (
                ("pos_x", event.pos_x),
                ("pos_y", event.pos_y),
                ("pos_z", event.pos_z),
                ("rot_x", event.rot_x),
                ("rot_y", event.rot_y),
                ("rot_z", event.rot_z),
                ("fps", event.fps),
            )
            if value is not None
        }
        if pose:
            payload["pose"] = pose
    elif event.event_type == "crash":
        crash = {
            key: value
            for key, value in (
                ("error_code", event.error_code),
                ("stack_trace", event.stack_trace),
                ("fps", event.fps),
            )
            if value is not None
        }
        if crash:
            payload["crash"] = crash

    return payload


def _insert_wide(conn: Any, events: list[TelemetryEvent]) -> float:
    rows = [_to_wide_row(event) for event in events]
    sql = """
        INSERT INTO telemetry_wide (
            event_id, user_id, session_id, event_type, ts,
            device_model, app_version,
            level_id, target_id, interaction_type, score,
            pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, fps,
            error_code, stack_trace
        ) VALUES (
            %s, %s, %s, %s, %s,
            %s, %s,
            %s, %s, %s, %s,
            %s, %s, %s, %s, %s, %s, %s,
            %s, %s
        )
    """
    t0 = time.perf_counter()
    with conn.cursor() as cur:
        cur.executemany(sql, rows)
    conn.commit()
    return round((time.perf_counter() - t0) * 1000.0, 3)


def _insert_normalized(conn: Any, events: list[TelemetryEvent]) -> float:
    core_rows: list[tuple[Any, ...]] = []
    interaction_rows: list[tuple[Any, ...]] = []
    pose_rows: list[tuple[Any, ...]] = []
    crash_rows: list[tuple[Any, ...]] = []

    for event in events:
        core_rows.append(
            (
                event.event_id,
                event.user_id,
                event.session_id,
                event.event_type,
                event.ts,
                event.device_model,
                event.app_version,
            )
        )
        if event.event_type in INTERACTION_EVENT_TYPES:
            interaction_rows.append(
                (
                    event.event_id,
                    event.level_id,
                    event.target_id,
                    event.interaction_type,
                    event.score,
                )
            )
        elif event.event_type == "pose":
            pose_rows.append(
                (
                    event.event_id,
                    event.pos_x,
                    event.pos_y,
                    event.pos_z,
                    event.rot_x,
                    event.rot_y,
                    event.rot_z,
                    event.fps,
                )
            )
        elif event.event_type == "crash":
            crash_rows.append(
                (
                    event.event_id,
                    event.error_code,
                    event.stack_trace,
                    event.fps,
                )
            )

    t0 = time.perf_counter()
    with conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO events_core (
                event_id, user_id, session_id, event_type, ts,
                device_model, app_version
            ) VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            core_rows,
        )
        if interaction_rows:
            cur.executemany(
                """
                INSERT INTO event_interactions (
                    event_id, level_id, target_id, interaction_type, score
                ) VALUES (%s, %s, %s, %s, %s)
                """,
                interaction_rows,
            )
        if pose_rows:
            cur.executemany(
                """
                INSERT INTO event_poses (
                    event_id, pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, fps
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """,
                pose_rows,
            )
        if crash_rows:
            cur.executemany(
                """
                INSERT INTO event_crashes (
                    event_id, error_code, stack_trace, fps
                ) VALUES (%s, %s, %s, %s)
                """,
                crash_rows,
            )
    conn.commit()
    return round((time.perf_counter() - t0) * 1000.0, 3)


def _insert_document(conn: Any, events: list[TelemetryEvent]) -> float:
    doc_rows = [
        (event.event_id, event.ts, Jsonb(_build_doc_payload(event)))
        for event in events
    ]
    sql = """
        INSERT INTO telemetry_doc (event_id, ts, payload)
        VALUES (%s, %s, %s)
    """
    t0 = time.perf_counter()
    with conn.cursor() as cur:
        cur.executemany(sql, doc_rows)
    conn.commit()
    return round((time.perf_counter() - t0) * 1000.0, 3)


@app.get("/api/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Verify PostgreSQL connectivity and report current row counts across schemas."""
    try:
        connected = check_db_connection()
        if not connected:
            raise RuntimeError("Database health probe returned unexpected result")
        counts = get_table_counts()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database unavailable: {exc}",
        ) from exc

    return HealthResponse(status="ok", database="connected", counts=counts)


@app.post("/api/events", response_model=IngestResponse)
def ingest_events(batch: EventBatchRequest) -> IngestResponse:
    """Ingest a batch of telemetry events into Wide, Normalized, and Document schemas."""
    events = batch.events
    try:
        with get_conn() as conn:
            wide_ms = _insert_wide(conn, events)
            event_ms = _insert_normalized(conn, events)
            doc_ms = _insert_document(conn, events)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to ingest telemetry batch: {exc}",
        ) from exc

    return IngestResponse(
        inserted=len(events),
        timing_ms=SchemaTimingMs(wide=wide_ms, event=event_ms, document=doc_ms),
    )


@app.delete("/api/events", response_model=ClearResponse)
def clear_events() -> ClearResponse:
    """Truncate all telemetry tables across all three schema designs."""
    try:
        truncate_all_schemas()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to clear telemetry tables: {exc}",
        ) from exc

    return ClearResponse(status="cleared")


@app.post("/api/generate", response_model=GenerateResponse)
def generate_events_endpoint(
    count: int = Query(100000, ge=1000, le=1000000),
    reset: bool = True,
) -> GenerateResponse:
    """Generate synthetic AR/VR telemetry and bulk-load all three schemas via COPY."""
    try:
        result = generate_and_load(target_count=count, reset=reset)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate and load synthetic events: {exc}",
        ) from exc

    return GenerateResponse(**result)


@app.get("/api/benchmarks", response_model=BenchmarkResponse)
def benchmarks_endpoint(
    runs: int = Query(3, ge=1, le=10),
) -> BenchmarkResponse:
    """Run Funnel, Retention, and Storage benchmarks across all three schemas."""
    try:
        result = run_benchmarks(runs=runs)
    except NoTelemetryDataError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to execute benchmarks: {exc}",
        ) from exc

    return BenchmarkResponse(**result)
