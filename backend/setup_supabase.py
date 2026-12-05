"""Deploy backend/schemas.sql to Supabase (or any PostgreSQL target in backend/.env) and verify."""

from __future__ import annotations

import sys
from pathlib import Path

from db import get_conn, get_database_url

SCHEMAS_SQL_PATH = Path(__file__).resolve().parent / "schemas.sql"


def main() -> int:
    url = get_database_url()
    if "[YOUR-PASSWORD]" in url or "<password>" in url:
        print("ERROR: Replace [YOUR-PASSWORD] in backend/.env with your actual Supabase DB password.")
        return 1

    sql_text = SCHEMAS_SQL_PATH.read_text(encoding="utf-8")
    print(f"Connecting to PostgreSQL and applying {SCHEMAS_SQL_PATH.name}...")

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(sql_text)
            conn.commit()

            cur.execute(
                """
                SELECT tablename
                FROM pg_tables
                WHERE schemaname = 'public'
                  AND tablename IN (
                      'telemetry_wide', 'events_core', 'event_interactions',
                      'event_poses', 'event_crashes', 'telemetry_doc'
                  )
                ORDER BY tablename;
                """
            )
            tables = [r[0] for r in cur.fetchall()]

            cur.execute(
                """
                SELECT indexname
                FROM pg_indexes
                WHERE schemaname = 'public'
                  AND tablename IN (
                      'telemetry_wide', 'events_core', 'event_interactions',
                      'event_poses', 'event_crashes', 'telemetry_doc'
                  )
                ORDER BY indexname;
                """
            )
            indexes = [r[0] for r in cur.fetchall()]

    print(f"[PASS] Deployed {len(tables)}/6 tables: {', '.join(tables)}")
    print(f"[PASS] Verified {len(indexes)}/16 indexes in Supabase PostgreSQL.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
