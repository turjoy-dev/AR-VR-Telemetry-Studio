"""Live HTTP verification script for GET /api/benchmarks?runs=3."""

from __future__ import annotations

import os
import sys
import time

import httpx

BASE_URL = os.getenv("BASE_URL", "http://localhost:8001")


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
    with httpx.Client(timeout=60.0) as client:
        wait_for_server(client)

        resp = client.get(f"{BASE_URL}/api/benchmarks", params={"runs": 3})
        assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text}"
        data = resp.json()

        assert data["total_events"] == 20000, f"Expected 20000 events, got {data['total_events']}"
        assert data["results"]["equivalent_across_schemas"] is True, (
            f"Schema results diverged! Payload: {data['results']}"
        )

        funnel = data["results"]["funnel"]
        assert (
            funnel["step1_session_start"]
            > funnel["step2_level_start"]
            > funnel["step3_interaction"]
            > funnel["step4_level_complete"]
            > 0
        ), f"Invalid funnel progression: {funnel}"

        ret = data["results"]["retention"]
        assert ret["total_users"] > 0
        assert ret["d1_eligible_users"] > 0 and ret["d1_retention_pct"] > 0
        assert ret["d7_eligible_users"] > 0 and ret["d7_retention_pct"] > 0

        assert data["ingestion"] is not None
        for schema in ("wide", "event", "document"):
            assert schema in data["latency_ms"]
            assert schema in data["storage_mb"]
            assert schema in data["sql"]["funnel"]
            assert schema in data["sql"]["retention"]
            assert schema in data["notes"]

        print("[PASS] GET /api/benchmarks?runs=3 -> HTTP 200")
        print(f"[PASS] total_events = {data['total_events']}")
        print(f"[PASS] equivalent_across_schemas = {data['results']['equivalent_across_schemas']}")
        print(
            "[PASS] Funnel:",
            f"S1={funnel['step1_session_start']}, "
            f"S2={funnel['step2_level_start']}, "
            f"S3={funnel['step3_interaction']}, "
            f"S4={funnel['step4_level_complete']}",
        )
        print(
            "[PASS] Retention:",
            f"users={ret['total_users']}, "
            f"D1={ret['d1_retained_users']}/{ret['d1_eligible_users']} ({ret['d1_retention_pct']}%), "
            f"D7={ret['d7_retained_users']}/{ret['d7_eligible_users']} ({ret['d7_retention_pct']}%)",
        )
        print("")
        print(
            f"{'Schema':<10} | {'Funnel avg (ms)':>15} | {'Retention avg (ms)':>18} | "
            f"{'Table (MB)':>10} | {'Index (MB)':>10} | {'Total (MB)':>10}"
        )
        print("-" * 86)
        for schema in ("wide", "event", "document"):
            f_ms = data["latency_ms"][schema]["funnel"]["avg_ms"]
            r_ms = data["latency_ms"][schema]["retention"]["avg_ms"]
            st = data["storage_mb"][schema]
            print(
                f"{schema:<10} | {f_ms:>15.2f} | {r_ms:>18.2f} | "
                f"{st['table_mb']:>10.3f} | {st['index_mb']:>10.3f} | {st['total_mb']:>10.3f}"
            )

    return 0


if __name__ == "__main__":
    sys.exit(main())
