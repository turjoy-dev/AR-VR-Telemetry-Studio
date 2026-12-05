"""PostgreSQL connection and schema utility helpers for team12-telemetry."""

from __future__ import annotations

import os
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import psycopg
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent / ".env"
if ENV_PATH.exists():
    load_dotenv(dotenv_path=ENV_PATH)

TABLE_NAMES: tuple[str, ...] = (
    "telemetry_wide",
    "events_core",
    "event_interactions",
    "event_poses",
    "event_crashes",
    "telemetry_doc",
)


def get_database_url() -> str:
    """Return the PostgreSQL connection string from environment configuration."""
    database_url = os.getenv("DATABASE_URL", "").strip()
    if not database_url:
        raise RuntimeError("DATABASE_URL environment variable is not configured.")
    # Ensure SSL is enabled automatically for Supabase cloud hosts
    if "supabase." in database_url and "sslmode=" not in database_url:
        sep = "&" if "?" in database_url else "?"
        database_url = f"{database_url}{sep}sslmode=require"
    return database_url


@contextmanager
def get_conn() -> Iterator[psycopg.Connection]:
    """Yield a PostgreSQL connection with automatic commit/rollback and cleanup."""
    conn = psycopg.connect(
        get_database_url(),
        connect_timeout=10,
        prepare_threshold=None,
    )
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def check_db_connection() -> bool:
    """Execute a lightweight health probe against PostgreSQL."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
            row = cur.fetchone()
            return bool(row and row[0] == 1)


def get_table_counts() -> dict[str, int]:
    """Return exact row counts across all 6 benchmark telemetry tables."""
    query = """
        SELECT
            (SELECT COUNT(*) FROM telemetry_wide)     AS telemetry_wide,
            (SELECT COUNT(*) FROM events_core)        AS events_core,
            (SELECT COUNT(*) FROM event_interactions) AS event_interactions,
            (SELECT COUNT(*) FROM event_poses)        AS event_poses,
            (SELECT COUNT(*) FROM event_crashes)      AS event_crashes,
            (SELECT COUNT(*) FROM telemetry_doc)      AS telemetry_doc;
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(query)
            row = cur.fetchone()
            if row is None:
                return {table: 0 for table in TABLE_NAMES}
            return {table: int(count) for table, count in zip(TABLE_NAMES, row)}


def truncate_all_schemas() -> None:
    """Truncate all three telemetry schema families cleanly."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "TRUNCATE TABLE telemetry_wide, events_core, telemetry_doc "
                "RESTART IDENTITY CASCADE;"
            )
