"""Synthetic AR/VR telemetry generator and PostgreSQL COPY bulk loader."""

from __future__ import annotations

import json
import os
import random
import tempfile
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

try:
    from db import get_conn, truncate_all_schemas
except ImportError:
    from backend.db import get_conn, truncate_all_schemas

LAST_INGESTION_PATH = (
    Path(tempfile.gettempdir()) / "last_ingestion.json"
    if os.getenv("VERCEL")
    else Path(__file__).resolve().parent / "last_ingestion.json"
)

INTERACTION_EVENT_TYPES: frozenset[str] = frozenset(
    {"level_start", "interaction", "level_complete"}
)

DEVICES: tuple[str, ...] = (
    "Meta Quest 3",
    "Apple Vision Pro",
    "PSVR 2",
    "HTC Vive Pro 2",
    "PC WebXR",
)

DEVICE_WEIGHTS: tuple[float, ...] = (0.34, 0.16, 0.18, 0.14, 0.18)

APP_VERSIONS: tuple[str, ...] = ("1.0.0", "1.1.0", "1.2.0", "1.3.1")
LEVEL_IDS: tuple[str, ...] = ("lvl_1", "lvl_2", "lvl_3")
INTERACTION_TYPES: tuple[str, ...] = ("grab", "click", "teleport")
TARGET_IDS: tuple[str, ...] = (
    "orb_alpha",
    "relic_cube",
    "portal_gate",
    "beacon_north",
    "shield_node",
    "console_panel",
    "crystal_core",
    "turret_switch",
)

CRASH_TEMPLATES: tuple[tuple[str, str], ...] = (
    (
        "GPU_OOM",
        "VulkanMemoryAllocator::AllocDeviceMemory(size=512MB) failed at vk_heap.cpp:318",
    ),
    (
        "TRACKING_LOST",
        "OpenXR::LocateSpace returned XR_SPACE_LOCATION_INVALID at slam_tracker.cpp:142",
    ),
    (
        "SHADER_TIMEOUT",
        "RenderPipeline::WaitForFence exceeded 2000ms on pass=VolumetricFog at render_graph.cpp:509",
    ),
)


def _deterministic_uuid(rng: random.Random) -> str:
    """Generate a deterministic RFC 4122 v4 UUID string from a seeded RNG."""
    return str(uuid.UUID(int=rng.getrandbits(128), version=4))


def _make_base_event(
    *,
    rng: random.Random,
    user_id: str,
    session_id: str,
    event_type: str,
    ts: datetime,
    device_model: str,
    app_version: str,
) -> dict[str, Any]:
    return {
        "event_id": _deterministic_uuid(rng),
        "user_id": user_id,
        "session_id": session_id,
        "event_type": event_type,
        "ts": ts,
        "device_model": device_model,
        "app_version": app_version,
        "level_id": None,
        "target_id": None,
        "interaction_type": None,
        "score": None,
        "pos_x": None,
        "pos_y": None,
        "pos_z": None,
        "rot_x": None,
        "rot_y": None,
        "rot_z": None,
        "fps": None,
        "error_code": None,
        "stack_trace": None,
    }


def _make_pose_event(
    *,
    rng: random.Random,
    user_id: str,
    session_id: str,
    ts: datetime,
    device_model: str,
    app_version: str,
) -> dict[str, Any]:
    ev = _make_base_event(
        rng=rng,
        user_id=user_id,
        session_id=session_id,
        event_type="pose",
        ts=ts,
        device_model=device_model,
        app_version=app_version,
    )
    ev["pos_x"] = round(rng.uniform(-4.5, 4.5), 3)
    ev["pos_y"] = round(rng.uniform(0.8, 2.1), 3)
    ev["pos_z"] = round(rng.uniform(-4.5, 4.5), 3)
    ev["rot_x"] = round(rng.uniform(-1.57, 1.57), 3)
    ev["rot_y"] = round(rng.uniform(-3.14, 3.14), 3)
    ev["rot_z"] = round(rng.uniform(-0.78, 0.78), 3)
    ev["fps"] = round(rng.uniform(55.0, 120.0), 1)
    return ev


def _emit_session_events(
    *,
    rng: random.Random,
    user_id: str,
    session_id: str,
    session_start_ts: datetime,
    device_model: str,
    app_version: str,
) -> list[dict[str, Any]]:
    """Generate a single realistic AR/VR session with strictly increasing timestamps."""
    session_events: list[dict[str, Any]] = []
    current_ts = session_start_ts

    def advance_ts(min_ms: int = 120, max_ms: int = 2400) -> datetime:
        nonlocal current_ts
        current_ts = current_ts + timedelta(milliseconds=rng.randint(min_ms, max_ms))
        return current_ts

    # 1. 100% emit session_start
    session_events.append(
        _make_base_event(
            rng=rng,
            user_id=user_id,
            session_id=session_id,
            event_type="session_start",
            ts=current_ts,
            device_model=device_model,
            app_version=app_version,
        )
    )

    # Plan high-frequency pose stream (~40-50% of all generated events; avg ~4.0 per session)
    total_poses = rng.randint(2, 6)
    poses_emitted = 0

    def emit_poses(count: int) -> None:
        nonlocal poses_emitted
        for _ in range(count):
            if poses_emitted >= total_poses:
                break
            session_events.append(
                _make_pose_event(
                    rng=rng,
                    user_id=user_id,
                    session_id=session_id,
                    ts=advance_ts(80, 750),
                    device_model=device_model,
                    app_version=app_version,
                )
            )
            poses_emitted += 1

    emit_poses(1)

    # 2. ~80% emit level_start
    did_level_start = rng.random() < 0.80
    level_id = rng.choice(LEVEL_IDS)
    if did_level_start:
        ev = _make_base_event(
            rng=rng,
            user_id=user_id,
            session_id=session_id,
            event_type="level_start",
            ts=advance_ts(400, 3000),
            device_model=device_model,
            app_version=app_version,
        )
        ev["level_id"] = level_id
        session_events.append(ev)

        emit_poses(1)

        # 3. ~65% of all sessions emit 1-3 interaction events (0.65 / 0.80 = 0.8125 given level_start)
        did_interact = rng.random() < 0.8125
        if did_interact:
            num_interactions = rng.randint(1, 3)
            cumulative_score = 0
            for _ in range(num_interactions):
                step_score = rng.randint(25, 250)
                cumulative_score += step_score
                ev = _make_base_event(
                    rng=rng,
                    user_id=user_id,
                    session_id=session_id,
                    event_type="interaction",
                    ts=advance_ts(300, 2500),
                    device_model=device_model,
                    app_version=app_version,
                )
                ev["level_id"] = level_id
                ev["target_id"] = rng.choice(TARGET_IDS)
                ev["interaction_type"] = rng.choice(INTERACTION_TYPES)
                ev["score"] = step_score
                session_events.append(ev)
                emit_poses(1)

            # 4. ~40% of all sessions emit level_complete (0.40 / 0.65 = 0.6154 given interaction)
            if rng.random() < 0.6154:
                ev = _make_base_event(
                    rng=rng,
                    user_id=user_id,
                    session_id=session_id,
                    event_type="level_complete",
                    ts=advance_ts(500, 3500),
                    device_model=device_model,
                    app_version=app_version,
                )
                ev["level_id"] = level_id
                ev["score"] = cumulative_score + rng.randint(100, 500)
                session_events.append(ev)

    # Emit remaining pose ticks for this session before termination
    emit_poses(total_poses - poses_emitted)

    # 5. ~5% end with crash, ~95% end with session_end
    if rng.random() < 0.05:
        error_code, stack_trace = rng.choice(CRASH_TEMPLATES)
        ev = _make_base_event(
            rng=rng,
            user_id=user_id,
            session_id=session_id,
            event_type="crash",
            ts=advance_ts(150, 1500),
            device_model=device_model,
            app_version=app_version,
        )
        ev["error_code"] = error_code
        ev["stack_trace"] = stack_trace
        ev["fps"] = round(rng.uniform(8.0, 25.0), 1)
        session_events.append(ev)
    else:
        session_events.append(
            _make_base_event(
                rng=rng,
                user_id=user_id,
                session_id=session_id,
                event_type="session_end",
                ts=advance_ts(200, 2000),
                device_model=device_model,
                app_version=app_version,
            )
        )

    return session_events


def generate_synthetic_events(
    target_count: int,
    seed: int = 42,
) -> list[dict[str, Any]]:
    """Generate exactly `target_count` realistic AR/VR telemetry events over 14 days."""
    if target_count <= 0:
        return []

    rng = random.Random(seed)
    now_utc = datetime.now(timezone.utc)
    # 14-day window: Day 0 .. Day 13 (Day 13 is today; keep session starts safely before now)
    day_zero = now_utc.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=13)
    max_start_offset_today = max(60, int((now_utc - (day_zero + timedelta(days=13))).total_seconds()) - 300)

    def pick_session_start(day_offset: int) -> datetime:
        day_base = day_zero + timedelta(days=day_offset)
        if day_offset == 13:
            sec_offset = rng.randint(0, max_start_offset_today)
        else:
            sec_offset = rng.randint(0, 86400 - 600)
        return day_base + timedelta(seconds=sec_offset)

    events: list[dict[str, Any]] = []
    user_index = 0
    session_counter = 0

    while len(events) < target_count:
        user_index += 1
        user_id = f"user_{user_index:06d}"
        device_model = rng.choices(DEVICES, weights=DEVICE_WEIGHTS, k=1)[0]
        app_version = rng.choice(APP_VERSIONS)

        # User's cohort day across Days 0-13
        first_day = rng.randint(0, 13)
        active_days: list[int] = [first_day]

        # Day+1 retention: ~50% (target 45-55%) for eligible users
        if first_day + 1 <= 13 and rng.random() < 0.50:
            active_days.append(first_day + 1)

        # Day+7 retention: ~25% (target 20-30%) for eligible users
        if first_day + 7 <= 13 and rng.random() < 0.25:
            active_days.append(first_day + 7)

        # Optional random return day (Days +2..13) for richer multi-day trajectories
        if first_day + 2 <= 13 and rng.random() < 0.30:
            extra_day = rng.randint(first_day + 2, 13)
            if extra_day not in active_days:
                active_days.append(extra_day)

        active_days.sort()

        for day_offset in active_days:
            if len(events) >= target_count:
                break
            session_counter += 1
            session_id = f"sess_{session_counter:07d}"
            start_ts = pick_session_start(day_offset)
            session_events = _emit_session_events(
                rng=rng,
                user_id=user_id,
                session_id=session_id,
                session_start_ts=start_ts,
                device_model=device_model,
                app_version=app_version,
            )
            events.extend(session_events)

    if len(events) > target_count:
        del events[target_count:]

    return events


def _build_document_payload_json(ev: dict[str, Any]) -> str:
    """Serialize a canonical event dict to Schema C's nested JSONB format."""
    payload: dict[str, Any] = {
        "user_id": ev["user_id"],
        "session_id": ev["session_id"],
        "event_type": ev["event_type"],
        "device": {
            "model": ev["device_model"],
            "app_version": ev["app_version"],
        },
    }

    event_type = ev["event_type"]
    if event_type in INTERACTION_EVENT_TYPES:
        interaction: dict[str, Any] = {}
        if ev["level_id"] is not None:
            interaction["level_id"] = ev["level_id"]
        if ev["target_id"] is not None:
            interaction["target_id"] = ev["target_id"]
        if ev["interaction_type"] is not None:
            interaction["interaction_type"] = ev["interaction_type"]
        if ev["score"] is not None:
            interaction["score"] = ev["score"]
        if interaction:
            payload["interaction"] = interaction
    elif event_type == "pose":
        payload["pose"] = {
            "pos_x": ev["pos_x"],
            "pos_y": ev["pos_y"],
            "pos_z": ev["pos_z"],
            "rot_x": ev["rot_x"],
            "rot_y": ev["rot_y"],
            "rot_z": ev["rot_z"],
            "fps": ev["fps"],
        }
    elif event_type == "crash":
        payload["crash"] = {
            "error_code": ev["error_code"],
            "stack_trace": ev["stack_trace"],
            "fps": ev["fps"],
        }

    return json.dumps(payload, separators=(",", ":"))


def bulk_load_wide(conn: Any, events: list[dict[str, Any]]) -> dict[str, float]:
    """Bulk load events into Schema A (`telemetry_wide`) via PostgreSQL COPY."""
    t0 = time.perf_counter()
    with conn.cursor() as cur:
        with cur.copy(
            """
            COPY telemetry_wide (
                event_id, user_id, session_id, event_type, ts,
                device_model, app_version,
                level_id, target_id, interaction_type, score,
                pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, fps,
                error_code, stack_trace
            ) FROM STDIN
            """
        ) as copy:
            for ev in events:
                copy.write_row(
                    (
                        ev["event_id"],
                        ev["user_id"],
                        ev["session_id"],
                        ev["event_type"],
                        ev["ts"],
                        ev["device_model"],
                        ev["app_version"],
                        ev["level_id"],
                        ev["target_id"],
                        ev["interaction_type"],
                        ev["score"],
                        ev["pos_x"],
                        ev["pos_y"],
                        ev["pos_z"],
                        ev["rot_x"],
                        ev["rot_y"],
                        ev["rot_z"],
                        ev["fps"],
                        ev["error_code"],
                        ev["stack_trace"],
                    )
                )
    conn.commit()
    elapsed = max(time.perf_counter() - t0, 1e-6)
    return {
        "seconds": round(elapsed, 4),
        "events_per_sec": round(len(events) / elapsed, 2),
    }


def bulk_load_event(conn: Any, events: list[dict[str, Any]]) -> dict[str, float]:
    """Bulk load events into Schema B (`events_core` + 3 subtype tables) via COPY."""
    t0 = time.perf_counter()
    with conn.cursor() as cur:
        with cur.copy(
            """
            COPY events_core (
                event_id, user_id, session_id, event_type, ts,
                device_model, app_version
            ) FROM STDIN
            """
        ) as copy:
            for ev in events:
                copy.write_row(
                    (
                        ev["event_id"],
                        ev["user_id"],
                        ev["session_id"],
                        ev["event_type"],
                        ev["ts"],
                        ev["device_model"],
                        ev["app_version"],
                    )
                )

        with cur.copy(
            """
            COPY event_interactions (
                event_id, level_id, target_id, interaction_type, score
            ) FROM STDIN
            """
        ) as copy:
            for ev in events:
                if ev["event_type"] in INTERACTION_EVENT_TYPES:
                    copy.write_row(
                        (
                            ev["event_id"],
                            ev["level_id"],
                            ev["target_id"],
                            ev["interaction_type"],
                            ev["score"],
                        )
                    )

        with cur.copy(
            """
            COPY event_poses (
                event_id, pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, fps
            ) FROM STDIN
            """
        ) as copy:
            for ev in events:
                if ev["event_type"] == "pose":
                    copy.write_row(
                        (
                            ev["event_id"],
                            ev["pos_x"],
                            ev["pos_y"],
                            ev["pos_z"],
                            ev["rot_x"],
                            ev["rot_y"],
                            ev["rot_z"],
                            ev["fps"],
                        )
                    )

        with cur.copy(
            """
            COPY event_crashes (
                event_id, error_code, stack_trace, fps
            ) FROM STDIN
            """
        ) as copy:
            for ev in events:
                if ev["event_type"] == "crash":
                    copy.write_row(
                        (
                            ev["event_id"],
                            ev["error_code"],
                            ev["stack_trace"],
                            ev["fps"],
                        )
                    )
    conn.commit()
    elapsed = max(time.perf_counter() - t0, 1e-6)
    return {
        "seconds": round(elapsed, 4),
        "events_per_sec": round(len(events) / elapsed, 2),
    }


def bulk_load_document(conn: Any, events: list[dict[str, Any]]) -> dict[str, float]:
    """Bulk load events into Schema C (`telemetry_doc`) via PostgreSQL COPY."""
    t0 = time.perf_counter()
    with conn.cursor() as cur:
        with cur.copy(
            """
            COPY telemetry_doc (event_id, ts, payload) FROM STDIN
            """
        ) as copy:
            for ev in events:
                copy.write_row(
                    (
                        ev["event_id"],
                        ev["ts"],
                        _build_document_payload_json(ev),
                    )
                )
    conn.commit()
    elapsed = max(time.perf_counter() - t0, 1e-6)
    return {
        "seconds": round(elapsed, 4),
        "events_per_sec": round(len(events) / elapsed, 2),
    }


def analyze_all_schemas(conn: Any) -> None:
    """Refresh PostgreSQL planner statistics across all 6 telemetry tables."""
    statements = (
        "ANALYZE telemetry_wide;",
        "ANALYZE events_core;",
        "ANALYZE event_interactions;",
        "ANALYZE event_poses;",
        "ANALYZE event_crashes;",
        "ANALYZE telemetry_doc;",
    )
    with conn.cursor() as cur:
        for stmt in statements:
            cur.execute(stmt)
    conn.commit()


def generate_and_load(
    target_count: int = 100000,
    reset: bool = True,
    seed: int | None = None,
) -> dict[str, Any]:
    """Generate synthetic events, bulk-load all 3 schemas, ANALYZE, and persist metrics."""
    if reset:
        truncate_all_schemas()
        effective_seed = 42 if seed is None else seed
    else:
        effective_seed = random.SystemRandom().randint(1, 2**31 - 1) if seed is None else seed

    events = generate_synthetic_events(target_count=target_count, seed=effective_seed)
    unique_users = len({ev["user_id"] for ev in events})
    unique_sessions = len({ev["session_id"] for ev in events})

    with get_conn() as conn:
        wide_stats = bulk_load_wide(conn, events)
        event_stats = bulk_load_event(conn, events)
        doc_stats = bulk_load_document(conn, events)
        analyze_all_schemas(conn)

    summary: dict[str, Any] = {
        "total_events": len(events),
        "unique_users": unique_users,
        "unique_sessions": unique_sessions,
        "ingestion": {
            "wide": wide_stats,
            "event": event_stats,
            "document": doc_stats,
        },
    }

    persisted = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "seed": effective_seed,
        **summary,
    }
    try:
        LAST_INGESTION_PATH.write_text(
            json.dumps(persisted, indent=2) + "\n",
            encoding="utf-8",
        )
    except OSError:
        pass

    return summary
