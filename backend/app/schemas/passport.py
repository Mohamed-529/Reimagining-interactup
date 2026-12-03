"""Strict Pydantic v2 schemas for Growth Passports and AI Speaker Booth."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

FluencyTier = Literal["Foundations", "Articulate", "Persuasive", "Keynote"]

CircleId = Literal[
    "fluency-debates",
    "wellness-circles",
    "startup-launchpad",
    "mind-nutrients",
    "university-immersion",
]

RankTier = Literal["Warmup", "Fluent", "Keynote", "Sovereign"]

PublicDisclosableClaim = Literal[
    "fluency_tier",
    "streak_count",
    "appreciation_points",
    "circle_badges",
]


class StrictBaseModel(BaseModel):
    """Base schema rejecting unknown fields and implicit type coercion."""

    model_config = ConfigDict(strict=True, extra="forbid")


class PassportIssueRequest(StrictBaseModel):
    """Internal server-side DTO used exclusively to mint an SD-JWT from persisted DB state."""

    student_id: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    college_id: Annotated[str, Field(min_length=3, max_length=64)] | None = None
    display_alias: str = Field(min_length=2, max_length=64)
    fluency_tier: FluencyTier
    streak_count: int = Field(ge=0, le=3650)
    appreciation_points: int = Field(ge=0, le=1_000_000)
    circle_badges: list[str] = Field(default_factory=list, max_length=12)
    # Private fields: hashed as salted SD-JWT disclosures, NEVER exposed in recruiter presentations
    private_demerit_points: int = Field(ge=0, le=1000)
    private_demerit_notes: list[str] = Field(default_factory=list, max_length=20)
    private_email: Annotated[str, Field(min_length=5, max_length=254)] | None = None


class PassportPresentRequest(StrictBaseModel):
    """Authenticated student request to derive a selective-disclosure token by passport_id."""

    passport_id: str = Field(min_length=6, max_length=64, pattern=r"^gp_[a-zA-Z0-9_-]+$")
    disclose_claims: list[PublicDisclosableClaim] = Field(
        default_factory=lambda: ["fluency_tier", "streak_count", "appreciation_points"],
        min_length=1,
        max_length=4,
    )


class PassportPresentResponse(StrictBaseModel):
    """Derived selective-disclosure presentation safe to share with recruiters."""

    passport_id: str
    public_presentation_token: str
    public_passport_url: str
    disclosed_claims: list[str]


class PassportRevokeResponse(StrictBaseModel):
    """Confirmation returned when a Growth Passport credential is revoked server-side."""

    passport_id: str
    status: Literal["revoked"] = "revoked"
    revoked_at: str


class PassportVerifyRequest(StrictBaseModel):
    """Recruiter verification payload containing only the public presentation token."""

    presentation_token: str = Field(min_length=20, max_length=16384)


class PassportVerifyResponse(StrictBaseModel):
    """Cryptographically verified public claims decoded for a recruiter."""

    verified: bool
    passport_id: str
    issuer: str
    subject: str
    college_id: str | None = None
    display_alias: str
    disclosed_claims: dict[str, str | int | list[str]]
    hidden_digest_count: int
    algorithm: str


class SpeakerBoothAnalyzeRequest(StrictBaseModel):
    """Strict input for the rate-limited AI Speaker Booth diagnostic endpoint."""

    transcript_chunk: str = Field(min_length=1, max_length=4000)
    elapsed_seconds: float = Field(gt=0.0, le=120.0)


class SpeakerBoothAnalyzeResponse(StrictBaseModel):
    """Diagnostic metrics returned by the Speaker Booth analyzer."""

    words_per_minute: float
    filler_word_count: int
    detected_fillers: list[str]
    confidence_score: int = Field(ge=0, le=100)
    suggested_fluency_tier: FluencyTier


class SpeakerBoothStreamRequest(StrictBaseModel):
    """Strict input for the authenticated SSE 30s AI Speaker Booth diagnostic stream."""

    topic: str = Field(min_length=3, max_length=240)
    transcript: str = Field(min_length=5, max_length=5000)
    duration_seconds: float = Field(gt=0.5, le=120.0)


class SpeakerBoothStreamEvent(StrictBaseModel):
    """Progressive or final diagnostic payload streamed over SSE."""

    event_type: Literal["chunk_metrics", "final_summary"]
    chunk_index: int = Field(ge=1)
    total_chunks: int = Field(ge=1)
    wpm: float = Field(ge=0.0)
    filler_words: list[str]
    filler_count: int = Field(ge=0)
    clarity_score: int = Field(ge=0, le=100)
    confidence_score: int = Field(ge=0, le=100)
    confidence_tier: FluencyTier
    actionable_coach_tip: str
    latency_ms: float = Field(ge=0.0)
    session_id: str | None = None


class SpeakerBadgeMintRequest(StrictBaseModel):
    """Strict anti-forgery request accepting ONLY a verified persisted speaker session_id."""

    session_id: str = Field(min_length=6, max_length=64, pattern=r"^ses_[a-zA-Z0-9_-]+$")


class PublicPassportMintResponse(StrictBaseModel):
    """Browser-safe passport mint payload exposing ZERO private claim names or raw disclosures."""

    passport_id: str
    issuer: str
    public_presentation_token: str
    public_passport_url: str
    disclosed_claims: list[str]
    redacted_digest_count: int = Field(ge=0)
    fluency_tier: FluencyTier
    streak_count: int = Field(ge=0)
    appreciation_points: int = Field(ge=0)
    circle_badges: list[str]


class StudentPublicStateResponse(StrictBaseModel):
    """Persisted public student journey state (strictly excludes private demerits & PII)."""

    student_id: str
    college_id: str | None = None
    display_alias: str
    joined_circles: list[CircleId]
    earned_badges: list[str] = Field(default_factory=list)
    fluency_tier: FluencyTier
    streak_count: int = Field(ge=0, le=3650)
    streak_paused: bool
    rank_tier: RankTier
    appreciation_points: int = Field(ge=0, le=1_000_000)
    completed_sessions: int = Field(ge=0)
    updated_at: str


class CircleMembershipRequest(StrictBaseModel):
    """Request to persist joining or leaving one of the 5 InteractUp circles."""

    circle_id: CircleId
    action: Literal["join", "leave"]


class StreakUpdateRequest(StrictBaseModel):
    """Admin-only match adjudication payload for Pause-on-Loss streak outcomes."""

    outcome: Literal["win", "loss"]


class HealthResponse(StrictBaseModel):
    """Service readiness payload."""

    status: Literal["ok", "unavailable"]
    service: str
    version: str
    environment: str
    mongodb_connected: bool
    storage_backend: str
    sd_jwt_algorithm: str
