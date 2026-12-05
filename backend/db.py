"""PostgreSQL connection and schema utility helpers for SpatialPulse."""

from __future__ import annotations

import os
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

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

DATABASE_URL_ENV_VARS: tuple[str, ...] = (
    "DATABASE_URL",
    "POSTGRES_URL",
    "POSTGRES_PRISMA_URL",
    "SUPABASE_DB_URL",
    "POSTGRES_URL_NON_POOLING",
    "DIRECT_URL",
)

NON_LIBPQ_QUERY_PARAMS: frozenset[str] = frozenset(
    {
        "pgbouncer",
        "supa",
        "connection_limit",
        "pool_timeout",
        "schema",
        "statement_cache_size",
        "prepared_statements",
    }
)

LOCAL_DB_HOSTS: frozenset[str] = frozenset(
    {"localhost", "127.0.0.1", "::1", "host.docker.internal"}
)

STRONG_SSL_MODES: frozenset[str] = frozenset({"require", "verify-ca", "verify-full"})


def _normalize_database_url(raw_url: str) -> str:
    """Strip quotes/whitespace, remove non-libpq query params, and enforce SSL for cloud hosts."""
    cleaned = raw_url.strip().strip('"').strip("'").strip()
    if not cleaned:
        return ""

    parts = urlsplit(cleaned)
    query_items = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if k.lower() not in NON_LIBPQ_QUERY_PARAMS
    ]

    host = (parts.hostname or "").lower()
    is_local = (not host) or (host in LOCAL_DB_HOSTS) or ("." not in host)

    if not is_local:
        ssl_idx = next(
            (i for i, (k, _) in enumerate(query_items) if k.lower() == "sslmode"),
            None,
        )
        if ssl_idx is None:
            query_items.append(("sslmode", "require"))
        elif query_items[ssl_idx][1].lower() not in STRONG_SSL_MODES:
            query_items[ssl_idx] = ("sslmode", "require")

    new_query = urlencode(query_items)
    return urlunsplit((parts.scheme, parts.netloc, parts.path, new_query, parts.fragment))


def get_database_url() -> str:
    """Return a psycopg3-safe PostgreSQL connection string from environment variables."""
    for var_name in DATABASE_URL_ENV_VARS:
        raw_value = os.getenv(var_name, "")
        normalized = _normalize_database_url(raw_value)
        if normalized:
            return normalized

    checked = ", ".join(DATABASE_URL_ENV_VARS)
    raise RuntimeError(
        f"No PostgreSQL connection URL configured. Set one of: {checked}."
    )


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
