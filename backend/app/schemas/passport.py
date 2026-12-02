"""Strict Pydantic v2 schemas for Growth Passports and AI Speaker Booth."""

from __future__ import annotations

from typing import Literal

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
    """Input required to mint a student's full SD-JWT Growth Passport."""

    student_id: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    display_alias: str = Field(min_length=2, max_length=64)
    fluency_tier: FluencyTier
    streak_count: int = Field(ge=0, le=3650)
    appreciation_points: int = Field(ge=0, le=1_000_000)
    circle_badges: list[str] = Field(default_factory=list, max_length=12)
    # Private fields: hashed as salted SD-JWT disclosures, NEVER exposed in recruiter presentations
    private_demerit_points: int = Field(ge=0, le=1000)
    private_demerit_notes: list[str] = Field(default_factory=list, max_length=20)
    private_email: str = Field(min_length=5, max_length=254)


class PassportIssueResponse(StrictBaseModel):
    """Response returned when a Growth Passport is issued to the student holder."""

    passport_id: str
    issuer: str
    full_sd_jwt: str
    public_presentation_token: str
    public_passport_url: str
    disclosed_claims: list[str]
    hidden_claims: list[str]


class PassportPresentRequest(StrictBaseModel):
    """Request to derive a selective-disclosure recruiter token from a holder SD-JWT."""

    full_sd_jwt: str = Field(min_length=20, max_length=16384)
    disclose_claims: list[PublicDisclosableClaim] = Field(
        default_factory=lambda: ["fluency_tier", "streak_count", "appreciation_points"],
        min_length=1,
        max_length=4,
    )


class PassportPresentResponse(StrictBaseModel):
    """Derived selective-disclosure presentation safe to share with recruiters."""

    public_presentation_token: str
    public_passport_url: str
    disclosed_claims: list[str]


class PassportVerifyRequest(StrictBaseModel):
    """Recruiter verification payload containing only the public presentation token."""

    presentation_token: str = Field(min_length=20, max_length=16384)


class PassportVerifyResponse(StrictBaseModel):
    """Cryptographically verified public claims decoded for a recruiter."""

    verified: bool
    issuer: str
    subject: str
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
    """Strict input for the Server-Sent Events 30s AI Speaker Booth diagnostic stream."""

    topic: str = Field(min_length=3, max_length=240)
    transcript: str = Field(min_length=5, max_length=5000)
    duration_seconds: float = Field(gt=0.5, le=120.0)
    student_id: str = Field(
        default="stu_ananya_2026",
        min_length=3,
        max_length=64,
        pattern=r"^[a-zA-Z0-9_-]+$",
    )
    display_alias: str = Field(default="Ananya K.", min_length=2, max_length=64)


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


class SpeakerBadgeMintRequest(StrictBaseModel):
    """Strict payload to mint a verified Speaker Booth badge into an SD-JWT Growth Passport."""

    student_id: str = Field(
        default="stu_ananya_2026",
        min_length=3,
        max_length=64,
        pattern=r"^[a-zA-Z0-9_-]+$",
    )
    display_alias: str = Field(default="Ananya K.", min_length=2, max_length=64)
    fluency_tier: FluencyTier
    clarity_score: int = Field(ge=0, le=100)
    confidence_score: int = Field(ge=0, le=100)
    wpm: float = Field(ge=0.0, le=400.0)
    streak_count: int = Field(default=43, ge=1, le=3650)
    appreciation_points: int = Field(default=1340, ge=0, le=1_000_000)
    circle_badges: list[str] = Field(
        default_factory=lambda: ["30s Speaker Booth", "Fluency Debates"],
        max_length=12,
    )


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
    """Request to persist a Pause-on-Loss streak match outcome."""

    outcome: Literal["win", "loss"]


class HealthResponse(StrictBaseModel):
    """Service readiness payload."""

    status: Literal["ok"]
    service: str
    version: str
    environment: str
    mongodb_connected: bool
    storage_backend: str
    sd_jwt_algorithm: str
