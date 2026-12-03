"""Comprehensive Database & FastAPI backend audit script (port 8001)."""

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

BASE_URL = os.getenv("BASE_URL", "http://localhost:8001")
FRONTEND_ORIGIN = "http://localhost:5173"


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

        # ------------------------------------------------------------------
        # Audit 1: DELETE /api/events -> HTTP 200 and all 6 tables at 0 rows
        # ------------------------------------------------------------------
        r_del = client.delete(f"{BASE_URL}/api/events")
        assert r_del.status_code == 200, f"DELETE /api/events failed: {r_del.status_code} {r_del.text}"
        assert r_del.json() == {"status": "cleared"}, f"Unexpected DELETE body: {r_del.json()}"

        r_health0 = client.get(f"{BASE_URL}/api/health")
        assert r_health0.status_code == 200
        counts0 = r_health0.json()["counts"]
        expected_tables = {
            "telemetry_wide",
            "events_core",
            "event_interactions",
            "event_poses",
            "event_crashes",
            "telemetry_doc",
        }
        assert set(counts0.keys()) == expected_tables
        assert all(v == 0 for v in counts0.values()), f"Expected all 0 rows: {counts0}"
        print("[PASS] Check 1 — DELETE /api/events cleared all 6 tables to 0 rows.")

        # ------------------------------------------------------------------
        # Audit 2: GET /api/benchmarks on empty DB -> HTTP 400 (not 500)
        # ------------------------------------------------------------------
        r_empty_bench = client.get(f"{BASE_URL}/api/benchmarks")
        assert r_empty_bench.status_code == 400, (
            f"Expected HTTP 400 on empty DB, got {r_empty_bench.status_code}: {r_empty_bench.text}"
        )
        detail = r_empty_bench.json().get("detail", "")
        assert isinstance(detail, str) and len(detail) > 0, f"Missing error detail: {r_empty_bench.text}"
        print(f"[PASS] Check 2 — Empty DB GET /api/benchmarks returned HTTP 400: {detail!r}")

        # ------------------------------------------------------------------
        # Audit 3: POST /api/events with 5 mixed events -> HTTP 200 & parity
        # ------------------------------------------------------------------
        mixed_events = [
            {
                "user_id": "audit_user_01",
                "session_id": "audit_sess_01",
                "event_type": "session_start",
                "device_model": "Meta Quest 3",
                "app_version": "1.3.1",
            },
            {
                "user_id": "audit_user_01",
                "session_id": "audit_sess_01",
                "event_type": "level_start",
                "level_id": "lvl_1",
            },
            {
                "user_id": "audit_user_01",
                "session_id": "audit_sess_01",
                "event_type": "interaction",
                "level_id": "lvl_1",
                "target_id": "orb_alpha",
                "interaction_type": "grab",
                "score": 120,
            },
            {
                "user_id": "audit_user_01",
                "session_id": "audit_sess_01",
                "event_type": "pose",
                "pos_x": 0.5,
                "pos_y": 1.65,
                "pos_z": -1.2,
                "rot_x": 0.0,
                "rot_y": 0.3,
                "rot_z": 0.0,
                "fps": 90.0,
            },
            {
                "user_id": "audit_user_01",
                "session_id": "audit_sess_01",
                "event_type": "crash",
                "fps": 12.0,
                "error_code": "GPU_OOM",
                "stack_trace": "VulkanAllocator::Alloc failed at vk_heap.cpp:318",
            },
        ]
        r_ingest = client.post(f"{BASE_URL}/api/events", json={"events": mixed_events})
        assert r_ingest.status_code == 200, f"POST /api/events failed: {r_ingest.status_code} {r_ingest.text}"
        ingest_body = r_ingest.json()
        assert ingest_body["inserted"] == 5, f"Expected inserted==5, got {ingest_body}"

        r_health5 = client.get(f"{BASE_URL}/api/health")
        assert r_health5.status_code == 200
        counts5 = r_health5.json()["counts"]
        expected5 = {
            "telemetry_wide": 5,
            "events_core": 5,
            "event_interactions": 2,
            "event_poses": 1,
            "event_crashes": 1,
            "telemetry_doc": 5,
        }
        assert counts5 == expected5, f"Count mismatch: expected {expected5}, got {counts5}"

        # Verify identical event_ids and clean JSONB payloads across all 3 schemas
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT event_id FROM telemetry_wide ORDER BY event_id;")
                wide_ids = [str(r[0]) for r in cur.fetchall()]
                cur.execute("SELECT event_id FROM events_core ORDER BY event_id;")
                core_ids = [str(r[0]) for r in cur.fetchall()]
                cur.execute("SELECT event_id, payload FROM telemetry_doc ORDER BY event_id;")
                doc_rows = cur.fetchall()
                doc_ids = [str(r[0]) for r in doc_rows]
                assert wide_ids == core_ids == doc_ids and len(wide_ids) == 5

                for _, payload in doc_rows:
                    etype = payload["event_type"]
                    if etype == "session_start":
                        assert "interaction" not in payload and "pose" not in payload and "crash" not in payload
                    elif etype in ("level_start", "interaction"):
                        assert "interaction" in payload and "pose" not in payload and "crash" not in payload
                    elif etype == "pose":
                        assert "pose" in payload and "interaction" not in payload and "crash" not in payload
                    elif etype == "crash":
                        assert "crash" in payload and "interaction" not in payload and "pose" not in payload

        print(f"[PASS] Check 3 — POST /api/events ingested 5 mixed events with exact cross-schema parity: {counts5}")

        # ------------------------------------------------------------------
        # Audit 4: CORS Preflight OPTIONS /api/events and /api/benchmarks
        # ------------------------------------------------------------------
        for path, method in (("/api/events", "POST"), ("/api/benchmarks", "GET")):
            r_opt = client.options(
                f"{BASE_URL}{path}",
                headers={
                    "Origin": FRONTEND_ORIGIN,
                    "Access-Control-Request-Method": method,
                    "Access-Control-Request-Headers": "content-type",
                },
            )
            assert r_opt.status_code == 200, f"CORS preflight {path} failed: {r_opt.status_code} {r_opt.text}"
            acao = r_opt.headers.get("access-control-allow-origin")
            assert acao == FRONTEND_ORIGIN, (
                f"Expected Access-Control-Allow-Origin={FRONTEND_ORIGIN} on {path}, got {acao!r}"
            )
        print(
            f"[PASS] Check 4 — CORS preflight verified for OPTIONS /api/events and OPTIONS /api/benchmarks "
            f"(Access-Control-Allow-Origin: {FRONTEND_ORIGIN})."
        )

        # ------------------------------------------------------------------
        # Audit 5: Re-populate 20,000 rows & verify GET /api/benchmarks?runs=3
        # ------------------------------------------------------------------
        r_gen = client.post(f"{BASE_URL}/api/generate", params={"count": 20000, "reset": "true"})
        assert r_gen.status_code == 200, f"POST /api/generate failed: {r_gen.status_code} {r_gen.text}"
        gen_body = r_gen.json()
        assert gen_body["total_events"] == 20000

        r_bench = client.get(f"{BASE_URL}/api/benchmarks", params={"runs": 3})
        assert r_bench.status_code == 200, f"GET /api/benchmarks failed: {r_bench.status_code} {r_bench.text}"
        bench = r_bench.json()

        assert bench["total_events"] == 20000
        assert bench["results"]["equivalent_across_schemas"] is True
        for key in ("ingestion", "latency_ms", "storage_mb", "results", "sql", "notes"):
            assert bench.get(key) is not None, f"Missing top-level field {key}"

        for schema in ("wide", "event", "document"):
            assert bench["ingestion"][schema]["events_per_sec"] > 0
            assert bench["latency_ms"][schema]["funnel"]["avg_ms"] > 0
            assert bench["latency_ms"][schema]["retention"]["avg_ms"] > 0
            assert bench["storage_mb"][schema]["total_mb"] > 0
            assert len(bench["sql"]["funnel"][schema]) > 20
            assert len(bench["sql"]["retention"][schema]) > 20
            assert len(bench["notes"][schema]) > 10

        print(
            "[PASS] Check 5 — Re-populated 20,000 events and verified GET /api/benchmarks?runs=3 "
            f"(equivalent_across_schemas={bench['results']['equivalent_across_schemas']}, "
            f"funnel={json.dumps(bench['results']['funnel'])}, "
            f"D1={bench['results']['retention']['d1_retention_pct']}%, "
            f"D7={bench['results']['retention']['d7_retention_pct']}%)."
        )

    return 0


if __name__ == "__main__":
    sys.exit(main())
