"""Analytics benchmark engine comparing Wide, Normalized Event, and Document schemas."""

from __future__ import annotations

import json
import os
import tempfile
import time
from pathlib import Path
from typing import Any

try:
    from db import get_conn
except ImportError:
    from backend.db import get_conn

LAST_INGESTION_PATH = (
    Path(tempfile.gettempdir()) / "last_ingestion.json"
    if os.getenv("VERCEL")
    else Path(__file__).resolve().parent / "last_ingestion.json"
)
BYTES_PER_MB = 1024.0 * 1024.0

SCHEMAS: tuple[str, ...] = ("wide", "event", "document")

FUNNEL_SQL: dict[str, str] = {
    "wide": """WITH s1 AS (
    SELECT session_id, MIN(ts) AS t1
    FROM telemetry_wide
    WHERE event_type = 'session_start'
    GROUP BY session_id
),
s2 AS (
    SELECT w.session_id, MIN(w.ts) AS t2
    FROM telemetry_wide w
    JOIN s1 ON w.session_id = s1.session_id
    WHERE w.event_type = 'level_start'
      AND w.ts > s1.t1
    GROUP BY w.session_id
),
s3 AS (
    SELECT w.session_id, MIN(w.ts) AS t3
    FROM telemetry_wide w
    JOIN s2 ON w.session_id = s2.session_id
    WHERE w.event_type = 'interaction'
      AND w.level_id IS NOT NULL
      AND w.ts > s2.t2
    GROUP BY w.session_id
),
s4 AS (
    SELECT w.session_id, MIN(w.ts) AS t4
    FROM telemetry_wide w
    JOIN s3 ON w.session_id = s3.session_id
    WHERE w.event_type = 'level_complete'
      AND w.ts > s3.t3
    GROUP BY w.session_id
)
SELECT
    (SELECT COUNT(*) FROM s1) AS step1_session_start,
    (SELECT COUNT(*) FROM s2) AS step2_level_start,
    (SELECT COUNT(*) FROM s3) AS step3_interaction,
    (SELECT COUNT(*) FROM s4) AS step4_level_complete;""",
    "event": """WITH s1 AS (
    SELECT session_id, MIN(ts) AS t1
    FROM events_core
    WHERE event_type = 'session_start'
    GROUP BY session_id
),
s2 AS (
    SELECT c.session_id, MIN(c.ts) AS t2
    FROM events_core c
    JOIN s1 ON c.session_id = s1.session_id
    WHERE c.event_type = 'level_start'
      AND c.ts > s1.t1
    GROUP BY c.session_id
),
s3 AS (
    SELECT c.session_id, MIN(c.ts) AS t3
    FROM events_core c
    LEFT JOIN event_interactions ei ON ei.event_id = c.event_id
    JOIN s2 ON c.session_id = s2.session_id
    WHERE c.event_type = 'interaction'
      AND ei.level_id IS NOT NULL
      AND c.ts > s2.t2
    GROUP BY c.session_id
),
s4 AS (
    SELECT c.session_id, MIN(c.ts) AS t4
    FROM events_core c
    JOIN s3 ON c.session_id = s3.session_id
    WHERE c.event_type = 'level_complete'
      AND c.ts > s3.t3
    GROUP BY c.session_id
)
SELECT
    (SELECT COUNT(*) FROM s1) AS step1_session_start,
    (SELECT COUNT(*) FROM s2) AS step2_level_start,
    (SELECT COUNT(*) FROM s3) AS step3_interaction,
    (SELECT COUNT(*) FROM s4) AS step4_level_complete;""",
    "document": """WITH s1 AS (
    SELECT payload->>'session_id' AS session_id, MIN(ts) AS t1
    FROM telemetry_doc
    WHERE payload->>'event_type' = 'session_start'
    GROUP BY payload->>'session_id'
),
s2 AS (
    SELECT d.payload->>'session_id' AS session_id, MIN(d.ts) AS t2
    FROM telemetry_doc d
    JOIN s1 ON (d.payload->>'session_id') = s1.session_id
    WHERE d.payload->>'event_type' = 'level_start'
      AND d.ts > s1.t1
    GROUP BY d.payload->>'session_id'
),
s3 AS (
    SELECT d.payload->>'session_id' AS session_id, MIN(d.ts) AS t3
    FROM telemetry_doc d
    JOIN s2 ON (d.payload->>'session_id') = s2.session_id
    WHERE d.payload->>'event_type' = 'interaction'
      AND (d.payload->'interaction'->>'level_id') IS NOT NULL
      AND d.ts > s2.t2
    GROUP BY d.payload->>'session_id'
),
s4 AS (
    SELECT d.payload->>'session_id' AS session_id, MIN(d.ts) AS t4
    FROM telemetry_doc d
    JOIN s3 ON (d.payload->>'session_id') = s3.session_id
    WHERE d.payload->>'event_type' = 'level_complete'
      AND d.ts > s3.t3
    GROUP BY d.payload->>'session_id'
)
SELECT
    (SELECT COUNT(*) FROM s1) AS step1_session_start,
    (SELECT COUNT(*) FROM s2) AS step2_level_start,
    (SELECT COUNT(*) FROM s3) AS step3_interaction,
    (SELECT COUNT(*) FROM s4) AS step4_level_complete;""",
}

RETENTION_SQL: dict[str, str] = {
    "wide": """WITH user_days AS (
    SELECT DISTINCT
        user_id,
        (ts AT TIME ZONE 'UTC')::date AS active_day
    FROM telemetry_wide
),
cohorts AS (
    SELECT user_id, MIN(active_day) AS cohort_day
    FROM user_days
    GROUP BY user_id
),
bounds AS (
    SELECT MAX(active_day) AS max_date
    FROM user_days
),
retention AS (
    SELECT
        c.user_id,
        c.cohort_day,
        b.max_date,
        (d1.user_id IS NOT NULL) AS retained_d1,
        (d7.user_id IS NOT NULL) AS retained_d7
    FROM cohorts c
    CROSS JOIN bounds b
    LEFT JOIN user_days d1
        ON d1.user_id = c.user_id
       AND d1.active_day = (c.cohort_day + INTERVAL '1 day')::date
    LEFT JOIN user_days d7
        ON d7.user_id = c.user_id
       AND d7.active_day = (c.cohort_day + INTERVAL '7 days')::date
)
SELECT
    COUNT(*) AS total_users,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date) AS d1_eligible_users,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date AND retained_d1) AS d1_retained_users,
    COALESCE(
        ROUND(
            100.0 * COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date AND retained_d1)
            / NULLIF(COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date), 0),
            2
        ),
        0.0
    ) AS d1_retention_pct,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date) AS d7_eligible_users,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date AND retained_d7) AS d7_retained_users,
    COALESCE(
        ROUND(
            100.0 * COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date AND retained_d7)
            / NULLIF(COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date), 0),
            2
        ),
        0.0
    ) AS d7_retention_pct
FROM retention;""",
    "event": """WITH user_days AS (
    SELECT DISTINCT
        user_id,
        (ts AT TIME ZONE 'UTC')::date AS active_day
    FROM events_core
),
cohorts AS (
    SELECT user_id, MIN(active_day) AS cohort_day
    FROM user_days
    GROUP BY user_id
),
bounds AS (
    SELECT MAX(active_day) AS max_date
    FROM user_days
),
retention AS (
    SELECT
        c.user_id,
        c.cohort_day,
        b.max_date,
        (d1.user_id IS NOT NULL) AS retained_d1,
        (d7.user_id IS NOT NULL) AS retained_d7
    FROM cohorts c
    CROSS JOIN bounds b
    LEFT JOIN user_days d1
        ON d1.user_id = c.user_id
       AND d1.active_day = (c.cohort_day + INTERVAL '1 day')::date
    LEFT JOIN user_days d7
        ON d7.user_id = c.user_id
       AND d7.active_day = (c.cohort_day + INTERVAL '7 days')::date
)
SELECT
    COUNT(*) AS total_users,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date) AS d1_eligible_users,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date AND retained_d1) AS d1_retained_users,
    COALESCE(
        ROUND(
            100.0 * COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date AND retained_d1)
            / NULLIF(COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date), 0),
            2
        ),
        0.0
    ) AS d1_retention_pct,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date) AS d7_eligible_users,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date AND retained_d7) AS d7_retained_users,
    COALESCE(
        ROUND(
            100.0 * COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date AND retained_d7)
            / NULLIF(COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date), 0),
            2
        ),
        0.0
    ) AS d7_retention_pct
FROM retention;""",
    "document": """WITH user_days AS (
    SELECT DISTINCT
        payload->>'user_id' AS user_id,
        (ts AT TIME ZONE 'UTC')::date AS active_day
    FROM telemetry_doc
),
cohorts AS (
    SELECT user_id, MIN(active_day) AS cohort_day
    FROM user_days
    GROUP BY user_id
),
bounds AS (
    SELECT MAX(active_day) AS max_date
    FROM user_days
),
retention AS (
    SELECT
        c.user_id,
        c.cohort_day,
        b.max_date,
        (d1.user_id IS NOT NULL) AS retained_d1,
        (d7.user_id IS NOT NULL) AS retained_d7
    FROM cohorts c
    CROSS JOIN bounds b
    LEFT JOIN user_days d1
        ON d1.user_id = c.user_id
       AND d1.active_day = (c.cohort_day + INTERVAL '1 day')::date
    LEFT JOIN user_days d7
        ON d7.user_id = c.user_id
       AND d7.active_day = (c.cohort_day + INTERVAL '7 days')::date
)
SELECT
    COUNT(*) AS total_users,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date) AS d1_eligible_users,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date AND retained_d1) AS d1_retained_users,
    COALESCE(
        ROUND(
            100.0 * COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date AND retained_d1)
            / NULLIF(COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '1 day')::date), 0),
            2
        ),
        0.0
    ) AS d1_retention_pct,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date) AS d7_eligible_users,
    COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date AND retained_d7) AS d7_retained_users,
    COALESCE(
        ROUND(
            100.0 * COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date AND retained_d7)
            / NULLIF(COUNT(*) FILTER (WHERE cohort_day <= (max_date - INTERVAL '7 days')::date), 0),
            2
        ),
        0.0
    ) AS d7_retention_pct
FROM retention;""",
}

SCHEMA_NOTES: dict[str, str] = {
    "wide": (
        "Delivers fast single-table ingestion and zero-join funnels via flat B-tree indexes, "
        "at the cost of wide sparse tuples and schema migrations for new event attributes."
    ),
    "event": (
        "Keeps events_core narrow for rapid cohort scans and strict relational integrity, "
        "while paying multi-table write fan-out and subtype JOIN overhead on attribute-filtered funnels."
    ),
    "document": (
        "Eliminates sparse NULL columns and supports schemaless evolution via JSONB, "
        "but incurs extra storage from repeated JSON keys/GIN indexes and runtime JSON extraction cost."
    ),
}


class NoTelemetryDataError(RuntimeError):
    """Raised when benchmarks are requested against an empty database."""


def _parse_funnel_row(row: tuple[Any, ...]) -> dict[str, int]:
    return {
        "step1_session_start": int(row[0]),
        "step2_level_start": int(row[1]),
        "step3_interaction": int(row[2]),
        "step4_level_complete": int(row[3]),
    }


def _parse_retention_row(row: tuple[Any, ...]) -> dict[str, int | float]:
    return {
        "total_users": int(row[0]),
        "d1_eligible_users": int(row[1]),
        "d1_retained_users": int(row[2]),
        "d1_retention_pct": float(row[3]),
        "d7_eligible_users": int(row[4]),
        "d7_retained_users": int(row[5]),
        "d7_retention_pct": float(row[6]),
    }


def _run_timed_query(
    conn: Any,
    sql: str,
    runs: int,
) -> tuple[tuple[Any, ...], dict[str, float]]:
    durations_ms: list[float] = []
    last_row: tuple[Any, ...] | None = None

    with conn.cursor() as cur:
        for _ in range(runs):
            t0 = time.perf_counter()
            cur.execute(sql)
            last_row = cur.fetchone()
            durations_ms.append((time.perf_counter() - t0) * 1000.0)

    if last_row is None:
        raise RuntimeError("Benchmark query returned no rows.")

    stats = {
        "avg_ms": round(sum(durations_ms) / len(durations_ms), 2),
        "min_ms": round(min(durations_ms), 2),
        "max_ms": round(max(durations_ms), 2),
    }
    return last_row, stats


def measure_storage_mb(conn: Any) -> dict[str, dict[str, float]]:
    """Measure heap table, index, and total disk footprint (MB) per schema."""
    table_groups: dict[str, tuple[str, ...]] = {
        "wide": ("telemetry_wide",),
        "event": (
            "events_core",
            "event_interactions",
            "event_poses",
            "event_crashes",
        ),
        "document": ("telemetry_doc",),
    }
    storage: dict[str, dict[str, float]] = {}

    with conn.cursor() as cur:
        for schema_name, tables in table_groups.items():
            table_bytes = 0
            index_bytes = 0
            total_bytes = 0
            for table in tables:
                cur.execute(
                    """
                    SELECT
                        pg_relation_size(%s::regclass),
                        pg_indexes_size(%s::regclass),
                        pg_total_relation_size(%s::regclass);
                    """,
                    (table, table, table),
                )
                row = cur.fetchone()
                if row:
                    table_bytes += int(row[0])
                    index_bytes += int(row[1])
                    total_bytes += int(row[2])

            storage[schema_name] = {
                "table_mb": round(table_bytes / BYTES_PER_MB, 3),
                "index_mb": round(index_bytes / BYTES_PER_MB, 3),
                "total_mb": round(total_bytes / BYTES_PER_MB, 3),
            }

    return storage


def _load_last_ingestion() -> dict[str, Any] | None:
    if not LAST_INGESTION_PATH.exists():
        return None
    try:
        data = json.loads(LAST_INGESTION_PATH.read_text(encoding="utf-8"))
        ingestion = data.get("ingestion")
        if isinstance(ingestion, dict):
            return ingestion
        return None
    except (OSError, json.JSONDecodeError):
        return None


def run_benchmarks(runs: int = 3) -> dict[str, Any]:
    """Execute Funnel, Retention, and Storage benchmarks across all three schemas."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) FROM telemetry_wide;")
            total_events = int(cur.fetchone()[0])

        if total_events == 0:
            raise NoTelemetryDataError(
                "No telemetry data found. Run POST /api/generate first."
            )

        latency_ms: dict[str, dict[str, dict[str, float]]] = {}
        funnel_results: dict[str, dict[str, int]] = {}
        retention_results: dict[str, dict[str, int | float]] = {}

        for schema in SCHEMAS:
            funnel_row, funnel_timing = _run_timed_query(conn, FUNNEL_SQL[schema], runs)
            retention_row, retention_timing = _run_timed_query(
                conn, RETENTION_SQL[schema], runs
            )
            funnel_results[schema] = _parse_funnel_row(funnel_row)
            retention_results[schema] = _parse_retention_row(retention_row)
            latency_ms[schema] = {
                "funnel": funnel_timing,
                "retention": retention_timing,
            }

        storage_mb = measure_storage_mb(conn)

    funnel_equivalent = (
        funnel_results["wide"] == funnel_results["event"] == funnel_results["document"]
    )
    retention_equivalent = (
        retention_results["wide"]
        == retention_results["event"]
        == retention_results["document"]
    )
    equivalent_across_schemas = funnel_equivalent and retention_equivalent

    return {
        "total_events": total_events,
        "ingestion": _load_last_ingestion(),
        "latency_ms": latency_ms,
        "storage_mb": storage_mb,
        "results": {
            "funnel": funnel_results["wide"],
            "retention": retention_results["wide"],
            "equivalent_across_schemas": equivalent_across_schemas,
        },
        "sql": {
            "funnel": FUNNEL_SQL,
            "retention": RETENTION_SQL,
        },
        "notes": SCHEMA_NOTES,
    }
