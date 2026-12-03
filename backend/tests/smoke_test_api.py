"""End-to-end HTTP smoke test for the team12-telemetry FastAPI ingestion API."""

from __future__ import annotations

import json
import os
import sys
import time

import httpx

BASE_URL = os.getenv("BASE_URL", "http://localhost:8000")


def wait_for_server(client: httpx.Client, timeout_s: float = 15.0) -> None:
    deadline = time.monotonic() + timeout_s
    last_detail: str = "no response"
    while time.monotonic() < deadline:
        try:
            resp = client.get(f"{BASE_URL}/api/health")
            if resp.status_code == 200:
                return
            last_detail = f"HTTP {resp.status_code}: {resp.text[:200]}"
        except Exception as exc:
            last_detail = repr(exc)
        time.sleep(0.25)
    raise RuntimeError(f"Server at {BASE_URL} did not become ready within {timeout_s}s: {last_detail}")


def main() -> int:
    with httpx.Client(timeout=10.0) as client:
        wait_for_server(client)

        # 1. Baseline health check
        r1 = client.get(f"{BASE_URL}/api/health")
        assert r1.status_code == 200, f"Expected 200, got {r1.status_code}: {r1.text}"
        health_before = r1.json()
        assert health_before["status"] == "ok"
        assert health_before["database"] == "connected"
        before_counts = health_before["counts"]
        print("[PASS] 1. GET /api/health (baseline):", json.dumps(health_before))

        # 2. Ingest 5 mixed canonical events
        batch = {
            "events": [
                {
                    "user_id": "user_smoke_01",
                    "session_id": "sess_smoke_01",
                    "event_type": "session_start",
                    "device_model": "Meta Quest 3",
                    "app_version": "1.2.0",
                },
                {
                    "user_id": "user_smoke_01",
                    "session_id": "sess_smoke_01",
                    "event_type": "level_start",
                    "level_id": "arena_01",
                },
                {
                    "user_id": "user_smoke_01",
                    "session_id": "sess_smoke_01",
                    "event_type": "interaction",
                    "level_id": "arena_01",
                    "target_id": "cube_blue_07",
                    "interaction_type": "grab",
                    "score": 150,
                },
                {
                    "user_id": "user_smoke_01",
                    "session_id": "sess_smoke_01",
                    "event_type": "pose",
                    "pos_x": 1.25,
                    "pos_y": 1.68,
                    "pos_z": -2.4,
                    "rot_x": 0.01,
                    "rot_y": 0.42,
                    "rot_z": -0.02,
                    "fps": 90.0,
                },
                {
                    "user_id": "user_smoke_01",
                    "session_id": "sess_smoke_01",
                    "event_type": "crash",
                    "fps": 11.5,
                    "error_code": "ERR_OPENXR_SYNC",
                    "stack_trace": "XRSession::EndFrame at xr_loop.cpp:204",
                },
            ]
        }
        r2 = client.post(f"{BASE_URL}/api/events", json=batch)
        assert r2.status_code == 200, f"Expected 200, got {r2.status_code}: {r2.text}"
        ingest_data = r2.json()
        assert ingest_data["inserted"] == 5, f"Unexpected inserted count: {ingest_data}"
        for key in ("wide", "event", "document"):
            assert key in ingest_data["timing_ms"]
            assert isinstance(ingest_data["timing_ms"][key], (int, float))
            assert ingest_data["timing_ms"][key] >= 0
        print("[PASS] 2. POST /api/events (5 mixed events):", json.dumps(ingest_data))

        # 3. Verify exact row count deltas across all 6 tables
        r3 = client.get(f"{BASE_URL}/api/health")
        assert r3.status_code == 200, f"Expected 200, got {r3.status_code}: {r3.text}"
        after_counts = r3.json()["counts"]
        expected_deltas = {
            "telemetry_wide": 5,
            "events_core": 5,
            "event_interactions": 2,  # level_start + interaction
            "event_poses": 1,         # pose
            "event_crashes": 1,       # crash
            "telemetry_doc": 5,
        }
        for table, expected_delta in expected_deltas.items():
            actual_delta = after_counts[table] - before_counts[table]
            assert actual_delta == expected_delta, (
                f"Table {table}: expected delta {expected_delta}, got {actual_delta} "
                f"(before={before_counts[table]}, after={after_counts[table]})"
            )
        print("[PASS] 3. GET /api/health (post-ingest counts):", json.dumps(after_counts))

        # 4. Clear all schemas and confirm empty state
        r4 = client.delete(f"{BASE_URL}/api/events")
        assert r4.status_code == 200, f"Expected 200, got {r4.status_code}: {r4.text}"
        assert r4.json() == {"status": "cleared"}
        print("[PASS] 4. DELETE /api/events:", json.dumps(r4.json()))

        r5 = client.get(f"{BASE_URL}/api/health")
        assert r5.status_code == 200
        clean_counts = r5.json()["counts"]
        assert all(v == 0 for v in clean_counts.values()), f"Expected all 0s: {clean_counts}"
        print("[PASS] 5. GET /api/health (post-clear counts):", json.dumps(clean_counts))

    return 0


if __name__ == "__main__":
    sys.exit(main())
