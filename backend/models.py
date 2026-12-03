"""Pydantic v2 request and response models for AR/VR telemetry ingestion."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal, Optional
from uuid import UUID, uuid4

from pydantic import BaseModel, Field, field_validator

EventType = Literal[
    "session_start",
    "level_start",
    "interaction",
    "pose",
    "level_complete",
    "crash",
    "session_end",
]


class TelemetryEvent(BaseModel):
    """Canonical AR/VR telemetry event written across all three benchmark schemas."""

    event_id: str = Field(default_factory=lambda: str(uuid4()))
    user_id: str = Field(..., min_length=1, max_length=64)
    session_id: str = Field(..., min_length=1, max_length=64)
    event_type: EventType
    ts: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    device_model: Optional[str] = Field(default="Meta Quest 3", max_length=64)
    app_version: Optional[str] = Field(default="1.0.0", max_length=32)

    # Interaction / progression fields (level_start, interaction, level_complete)
    level_id: Optional[str] = Field(default=None, max_length=32)
    target_id: Optional[str] = Field(default=None, max_length=64)
    interaction_type: Optional[str] = Field(default=None, max_length=32)
    score: Optional[int] = None

    # Pose & frame performance fields (pose; fps also shared by crash)
    pos_x: Optional[float] = None
    pos_y: Optional[float] = None
    pos_z: Optional[float] = None
    rot_x: Optional[float] = None
    rot_y: Optional[float] = None
    rot_z: Optional[float] = None
    fps: Optional[float] = None

    # Crash diagnostic fields (crash)
    error_code: Optional[str] = Field(default=None, max_length=64)
    stack_trace: Optional[str] = None

    @field_validator("event_id", mode="before")
    @classmethod
    def ensure_valid_uuid(cls, value: object) -> str:
        if value is None or value == "":
            return str(uuid4())
        return str(UUID(str(value)))

    @field_validator("ts", mode="before")
    @classmethod
    def ensure_timestamp(cls, value: object) -> object:
        if value is None:
            return datetime.now(timezone.utc)
        return value


class EventBatchRequest(BaseModel):
    """Batch ingestion payload containing at least one telemetry event."""

    events: list[TelemetryEvent] = Field(..., min_length=1)


class HealthResponse(BaseModel):
    """Health check response reporting database connectivity and table counts."""

    status: Literal["ok"]
    database: Literal["connected"]
    counts: dict[str, int]


class SchemaTimingMs(BaseModel):
    """Per-schema write latency measured in milliseconds."""

    wide: float
    event: float
    document: float


class IngestResponse(BaseModel):
    """Batch ingestion summary with row count and per-schema write timings."""

    inserted: int
    timing_ms: SchemaTimingMs


class ClearResponse(BaseModel):
    """Response confirming all telemetry tables were truncated."""

    status: Literal["cleared"]


class SchemaIngestionMetrics(BaseModel):
    """Bulk COPY ingestion duration and throughput for a single schema."""

    seconds: float
    events_per_sec: float


class IngestionMetrics(BaseModel):
    """Bulk ingestion metrics across Wide, Event, and Document schemas."""

    wide: SchemaIngestionMetrics
    event: SchemaIngestionMetrics
    document: SchemaIngestionMetrics


class GenerateResponse(BaseModel):
    """Summary returned after generating and bulk-loading synthetic telemetry."""

    total_events: int
    unique_users: int
    unique_sessions: int
    ingestion: IngestionMetrics


class QueryTimingStats(BaseModel):
    """Query latency summary across repeated benchmark runs."""

    avg_ms: float
    min_ms: float
    max_ms: float


class SchemaQueryLatency(BaseModel):
    """Funnel and retention latency stats for a single schema."""

    funnel: QueryTimingStats
    retention: QueryTimingStats


class LatencyComparison(BaseModel):
    """Query latency comparison across all three schemas."""

    wide: SchemaQueryLatency
    event: SchemaQueryLatency
    document: SchemaQueryLatency


class SchemaStorageStats(BaseModel):
    """Disk footprint breakdown in MB for a single schema."""

    table_mb: float
    index_mb: float
    total_mb: float


class StorageComparison(BaseModel):
    """Disk footprint comparison across all three schemas."""

    wide: SchemaStorageStats
    event: SchemaStorageStats
    document: SchemaStorageStats


class FunnelResult(BaseModel):
    """4-step chronological session funnel counts."""

    step1_session_start: int
    step2_level_start: int
    step3_interaction: int
    step4_level_complete: int


class RetentionResult(BaseModel):
    """Day-1 and Day-7 UTC cohort retention metrics."""

    total_users: int
    d1_eligible_users: int
    d1_retained_users: int
    d1_retention_pct: float
    d7_eligible_users: int
    d7_retained_users: int
    d7_retention_pct: float


class BenchmarkAnalyticalResults(BaseModel):
    """Analytical query outputs and cross-schema equivalence verification."""

    funnel: FunnelResult
    retention: RetentionResult
    equivalent_across_schemas: bool


class SchemaSqlMap(BaseModel):
    """Equivalent SQL statements across all three schemas."""

    wide: str
    event: str
    document: str


class BenchmarkSqlBundle(BaseModel):
    """Inspectable SQL queries for funnel and retention benchmarks."""

    funnel: SchemaSqlMap
    retention: SchemaSqlMap


class SchemaNotes(BaseModel):
    """Concise performance explanation per schema."""

    wide: str
    event: str
    document: str


class BenchmarkResponse(BaseModel):
    """Complete benchmark payload returned by GET /api/benchmarks."""

    total_events: int
    ingestion: Optional[IngestionMetrics] = None
    latency_ms: LatencyComparison
    storage_mb: StorageComparison
    results: BenchmarkAnalyticalResults
    sql: BenchmarkSqlBundle
    notes: SchemaNotes
