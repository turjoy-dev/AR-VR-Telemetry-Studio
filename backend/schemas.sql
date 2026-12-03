-- =============================================================================
-- Team 12: AR/VR & Game Telemetry Schema Benchmark
-- File: backend/schemas.sql
-- Target: PostgreSQL 16
-- =============================================================================
-- Models the exact same 7 canonical AR/VR event types across three competing
-- physical schema designs for storage, ingest, and query benchmarking:
--   1. session_start
--   2. level_start
--   3. interaction
--   4. pose
--   5. level_complete
--   6. crash
--   7. session_end
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Idempotent Cleanup
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS event_crashes CASCADE;
DROP TABLE IF EXISTS event_poses CASCADE;
DROP TABLE IF EXISTS event_interactions CASCADE;
DROP TABLE IF EXISTS events_core CASCADE;
DROP TABLE IF EXISTS telemetry_wide CASCADE;
DROP TABLE IF EXISTS telemetry_doc CASCADE;

-- =============================================================================
-- SCHEMA A: Wide Table (Single Denormalized Sparse Table)
-- =============================================================================
-- All 7 canonical event types land in a single flat table; attributes not
-- applicable to a given event_type are stored as NULL.
-- =============================================================================
CREATE TABLE telemetry_wide (
    event_id         UUID PRIMARY KEY,
    user_id          VARCHAR(64) NOT NULL,
    session_id       VARCHAR(64) NOT NULL,
    event_type       VARCHAR(32) NOT NULL,
    ts               TIMESTAMPTZ NOT NULL,
    device_model     VARCHAR(64),
    app_version      VARCHAR(32),
    level_id         VARCHAR(32),
    target_id        VARCHAR(64),
    interaction_type VARCHAR(32),
    score            INT,
    pos_x            REAL,
    pos_y            REAL,
    pos_z            REAL,
    rot_x            REAL,
    rot_y            REAL,
    rot_z            REAL,
    fps              REAL,
    error_code       VARCHAR(64),
    stack_trace      TEXT,

    CONSTRAINT chk_wide_event_type CHECK (
        event_type IN (
            'session_start',
            'level_start',
            'interaction',
            'pose',
            'level_complete',
            'crash',
            'session_end'
        )
    )
);

CREATE INDEX idx_wide_type_ts
    ON telemetry_wide (event_type, ts);

CREATE INDEX idx_wide_user_ts
    ON telemetry_wide (user_id, ts);

CREATE INDEX idx_wide_session_type_ts
    ON telemetry_wide (session_id, event_type, ts);

-- =============================================================================
-- SCHEMA B: Normalized Event Table (Core + 3 Subtype Tables)
-- =============================================================================
-- Shared envelope attributes live in events_core. Event-specific payloads are
-- factored into 1:0..1 subtype tables keyed by event_id with cascading deletes:
--   - event_interactions : level_start, interaction, level_complete
--   - event_poses        : pose
--   - event_crashes      : crash
--   - (core-only)        : session_start, session_end
-- =============================================================================
CREATE TABLE events_core (
    event_id     UUID PRIMARY KEY,
    user_id      VARCHAR(64) NOT NULL,
    session_id   VARCHAR(64) NOT NULL,
    event_type   VARCHAR(32) NOT NULL,
    ts           TIMESTAMPTZ NOT NULL,
    device_model VARCHAR(64),
    app_version  VARCHAR(32),

    CONSTRAINT chk_core_event_type CHECK (
        event_type IN (
            'session_start',
            'level_start',
            'interaction',
            'pose',
            'level_complete',
            'crash',
            'session_end'
        )
    )
);

CREATE TABLE event_interactions (
    event_id         UUID PRIMARY KEY REFERENCES events_core (event_id) ON DELETE CASCADE,
    level_id         VARCHAR(32),
    target_id        VARCHAR(64),
    interaction_type VARCHAR(32),
    score            INT
);

CREATE TABLE event_poses (
    event_id UUID PRIMARY KEY REFERENCES events_core (event_id) ON DELETE CASCADE,
    pos_x    REAL,
    pos_y    REAL,
    pos_z    REAL,
    rot_x    REAL,
    rot_y    REAL,
    rot_z    REAL,
    fps      REAL
);

CREATE TABLE event_crashes (
    event_id    UUID PRIMARY KEY REFERENCES events_core (event_id) ON DELETE CASCADE,
    error_code  VARCHAR(64),
    stack_trace TEXT,
    fps         REAL
);

CREATE INDEX idx_core_type_ts
    ON events_core (event_type, ts);

CREATE INDEX idx_core_user_ts
    ON events_core (user_id, ts);

CREATE INDEX idx_core_session_type_ts
    ON events_core (session_id, event_type, ts);

-- =============================================================================
-- SCHEMA C: Document Design (JSONB Payload)
-- =============================================================================
-- Document Convention for `payload` (JSONB):
--   Every document contains top-level envelope keys:
--     - "user_id"    : string (e.g., "user_001")
--     - "session_id" : string (e.g., "sess_abc123")
--     - "event_type" : one of the 7 canonical event types
--     - "device"     : { "model": "<string>", "app_version": "<string>" }
--   Plus ONLY the relevant nested object for the event type (omitted when N/A):
--     - "interaction": { "level_id": "...", "target_id": "...", "interaction_type": "...", "score": 100 }
--     - "pose"       : { "pos_x": 0.0, "pos_y": 1.6, "pos_z": -2.1, "rot_x": 0.0, "rot_y": 0.1, "rot_z": 0.0, "fps": 90.0 }
--     - "crash"      : { "error_code": "ERR_GPU_LOST", "stack_trace": "...", "fps": 12.5 }
--   Events `session_start` and `session_end` carry only the envelope + `device`.
-- =============================================================================
CREATE TABLE telemetry_doc (
    event_id UUID PRIMARY KEY,
    ts       TIMESTAMPTZ NOT NULL,
    payload  JSONB NOT NULL,

    CONSTRAINT chk_doc_payload_object CHECK (
        jsonb_typeof(payload) = 'object'
    ),
    CONSTRAINT chk_doc_required_keys CHECK (
        payload ? 'user_id'
        AND payload ? 'session_id'
        AND payload ? 'event_type'
    ),
    CONSTRAINT chk_doc_event_type CHECK (
        (payload->>'event_type') IN (
            'session_start',
            'level_start',
            'interaction',
            'pose',
            'level_complete',
            'crash',
            'session_end'
        )
    )
);

CREATE INDEX idx_doc_payload_gin
    ON telemetry_doc USING GIN (payload jsonb_path_ops);

CREATE INDEX idx_doc_type_ts
    ON telemetry_doc ((payload->>'event_type'), ts);

CREATE INDEX idx_doc_user_ts
    ON telemetry_doc ((payload->>'user_id'), ts);

CREATE INDEX idx_doc_session_type_ts
    ON telemetry_doc ((payload->>'session_id'), (payload->>'event_type'), ts);
