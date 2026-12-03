"""Live HTTP smoke test for POST /api/generate (20,000 events) and DB verification."""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

import httpx

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from db import get_conn  # noqa: E402

BASE_URL = os.getenv("BASE_URL", "http://localhost:8000")
LAST_INGESTION_FILE = BACKEND_DIR / "last_ingestion.json"


def wait_for_server(client: httpx.Client, timeout_s: float = 15.0) -> None:
    deadline = time.monotonic() + timeout_s
    last_detail = "no response"
    while time.monotonic() < deadline:
        try:
            resp = client.get(f"{BASE_URL}/api/health")
            if resp.status_code == 200:
                return
            last_detail = f"HTTP {resp.status_code}: {resp.text[:200]}"
        except Exception as exc:
            last_detail = repr(exc)
        time.sleep(0.25)
    raise RuntimeError(f"Server at {BASE_URL} not ready in {timeout_s}s: {last_detail}")


def main() -> int:
    with httpx.Client(timeout=120.0) as client:
        wait_for_server(client)

        # 1. Trigger 20,000-event synthetic generation + COPY load
        resp = client.post(f"{BASE_URL}/api/generate", params={"count": 20000, "reset": "true"})
        assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text}"
        gen_data = resp.json()
        assert gen_data["total_events"] == 20000, f"Expected 20000, got {gen_data}"
        assert gen_data["unique_users"] > 0
        assert gen_data["unique_sessions"] > 0
        for schema_key in ("wide", "event", "document"):
            stats = gen_data["ingestion"][schema_key]
            assert stats["seconds"] > 0, f"Invalid seconds for {schema_key}: {stats}"
            assert stats["events_per_sec"] > 0, f"Invalid rate for {schema_key}: {stats}"
        print("[PASS] 1. POST /api/generate?count=20000&reset=true:", json.dumps(gen_data))

        # 2. Verify counts via GET /api/health
        h_resp = client.get(f"{BASE_URL}/api/health")
        assert h_resp.status_code == 200, f"Expected 200, got {h_resp.status_code}: {h_resp.text}"
        counts = h_resp.json()["counts"]
        assert counts["telemetry_wide"] == 20000, f"telemetry_wide mismatch: {counts}"
        assert counts["events_core"] == 20000, f"events_core mismatch: {counts}"
        assert counts["telemetry_doc"] == 20000, f"telemetry_doc mismatch: {counts}"
        assert counts["event_interactions"] > 0, f"event_interactions empty: {counts}"
        assert counts["event_poses"] > 0, f"event_poses empty: {counts}"
        assert counts["event_crashes"] > 0, f"event_crashes empty: {counts}"
        pose_pct = counts["event_poses"] / 20000.0 * 100.0
        assert 35.0 <= pose_pct <= 55.0, f"Unexpected pose share: {pose_pct:.2f}%"
        print(
            f"[PASS] 2. GET /api/health counts verified (pose share: {pose_pct:.1f}%):",
            json.dumps(counts),
        )

    # 3. Verify backend/last_ingestion.json exists and has valid numbers
    assert LAST_INGESTION_FILE.exists(), f"Missing {LAST_INGESTION_FILE}"
    persisted = json.loads(LAST_INGESTION_FILE.read_text(encoding="utf-8"))
    assert persisted["total_events"] == 20000
    for schema_key in ("wide", "event", "document"):
        assert persisted["ingestion"][schema_key]["seconds"] > 0
        assert persisted["ingestion"][schema_key]["events_per_sec"] > 0
    print("[PASS] 3. backend/last_ingestion.json verified:", LAST_INGESTION_FILE.name)

    # 4. Verify funnel monotonicity, zero in-session timestamp ties, and Day-1 / Day-7 retention
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT COUNT(*) FROM (
                    SELECT session_id, ts
                    FROM telemetry_wide
                    GROUP BY session_id, ts
                    HAVING COUNT(*) > 1
                ) dupes;
                """
            )
            tie_count = cur.fetchone()[0]
            assert tie_count == 0, f"Found {tie_count} timestamp ties within sessions!"

            cur.execute(
                """
                SELECT
                    COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'session_start') AS s_start,
                    COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'level_start')   AS l_start,
                    COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'interaction')   AS interact,
                    COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'level_complete') AS l_done,
                    COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'crash')         AS crashes
                FROM telemetry_wide;
                """
            )
            funnel = cur.fetchone()
            assert funnel[0] > funnel[1] > funnel[2] > funnel[3] > 0, f"Bad funnel: {funnel}"
            assert funnel[4] > 0, f"No crashes found: {funnel}"

            cur.execute(
                """
                WITH first_seen AS (
                    SELECT user_id, MIN(DATE(ts AT TIME ZONE 'UTC')) AS cohort_day
                    FROM events_core
                    GROUP BY user_id
                ),
                activity AS (
                    SELECT DISTINCT user_id, DATE(ts AT TIME ZONE 'UTC') AS active_day
                    FROM events_core
                )
                SELECT
                    COUNT(DISTINCT CASE WHEN a.active_day = f.cohort_day + 1 THEN f.user_id END) AS d1_users,
                    COUNT(DISTINCT CASE WHEN a.active_day = f.cohort_day + 7 THEN f.user_id END) AS d7_users
                FROM first_seen f
                JOIN activity a ON a.user_id = f.user_id;
                """
            )
            d1_users, d7_users = cur.fetchone()
            assert d1_users > 0 and d7_users > 0, f"Missing retention: d1={d1_users}, d7={d7_users}"

    print(
        f"[PASS] 4. Data realism verified: 0 timestamp ties, funnel={funnel}, "
        f"D1 returning users={d1_users}, D7 returning users={d7_users}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
