"""Deterministic evidence verification and verifiable achievement rule engine."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from app.services.speech_analysis import SpeechAnalysisResult

MIN_EVIDENCE_WORDS = 20
MIN_EVIDENCE_DURATION_SECONDS = 5.0
MIN_EVIDENCE_CLARITY_SCORE = 60
MIN_EVIDENCE_WPM = 85.0
MAX_EVIDENCE_WPM = 200.0
MIN_EVIDENCE_STRUCTURE_SCORE = 45

EvidenceStatus = Literal["verified", "needs_practice"]


@dataclass(frozen=True, slots=True)
class EvidenceCheckItem:
    """Single deterministic pass/fail criterion audited on a student speaking session."""

    rule_id: str
    label: str
    passed: bool
    actual: str
    requirement: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "rule_id": self.rule_id,
            "label": self.label,
            "passed": self.passed,
            "actual": self.actual,
            "requirement": self.requirement,
        }


@dataclass(frozen=True, slots=True)
class SessionEvidenceEvaluation:
    """Aggregate deterministic verdict controlling passport & achievement eligibility."""

    evidence_status: EvidenceStatus
    qualifies_for_passport: bool
    checks: list[EvidenceCheckItem]
    failed_reasons: list[str]


@dataclass(frozen=True, slots=True)
class AchievementRuleDefinition:
    """Transparent achievement rule specification shown to students and evaluated server-side."""

    rule_code: str
    title: str
    badge_label: str
    description: str
    criteria_summary: str


ACHIEVEMENT_CATALOG: tuple[AchievementRuleDefinition, ...] = (
    AchievementRuleDefinition(
        rule_code="first_verified_pitch",
        title="First Verified Pitch",
        badge_label="First Verified Pitch",
        description="Complete your first speaking run passing all 5 evidence verification checks.",
        criteria_summary=">= 1 verified speaking session",
    ),
    AchievementRuleDefinition(
        rule_code="clarity_commander",
        title="Clarity Commander",
        badge_label="Clarity Commander (85%+)",
        description="Deliver a verified speech with >= 85% clarity and at most 1 filler word.",
        criteria_summary="Verified session with clarity >= 85% & fillers <= 1",
    ),
    AchievementRuleDefinition(
        rule_code="keynote_cadence",
        title="Keynote Cadence",
        badge_label="Keynote Cadence",
        description="Reach Keynote speaking fluency with strong rhetorical structure.",
        criteria_summary="Verified session at Keynote tier & structure >= 65",
    ),
    AchievementRuleDefinition(
        rule_code="audio_podium_verified",
        title="Live Audio Verified",
        badge_label="Live Audio Verified",
        description="Complete a verified session backed by SHA-256 hashed microphone audio.",
        criteria_summary="Verified session with SHA-256 audio upload evidence",
    ),
    AchievementRuleDefinition(
        rule_code="consistent_speaker_3",
        title="3-Session Momentum",
        badge_label="3-Session Momentum",
        description="Build repeatable stage mastery with 3 independent verified speaking sessions.",
        criteria_summary=">= 3 verified speaking sessions saved",
    ),
)

ACHIEVEMENT_BY_CODE: dict[str, AchievementRuleDefinition] = {
    rule.rule_code: rule for rule in ACHIEVEMENT_CATALOG
}


def evaluate_session_evidence(
    *,
    analysis: SpeechAnalysisResult,
    duration_seconds: float,
) -> SessionEvidenceEvaluation:
    """Verify whether a completed speaking session passes every required deterministic check."""
    checks: list[EvidenceCheckItem] = [
        EvidenceCheckItem(
            rule_id="min_word_count",
            label="Substantive spoken response",
            passed=analysis.word_count >= MIN_EVIDENCE_WORDS,
            actual=f"{analysis.word_count} words",
            requirement=f">= {MIN_EVIDENCE_WORDS} words",
        ),
        EvidenceCheckItem(
            rule_id="min_duration_seconds",
            label="Minimum speaking duration",
            passed=duration_seconds >= MIN_EVIDENCE_DURATION_SECONDS,
            actual=f"{duration_seconds:.1f}s",
            requirement=f">= {MIN_EVIDENCE_DURATION_SECONDS:.1f}s",
        ),
        EvidenceCheckItem(
            rule_id="min_clarity_score",
            label="Articulation clarity threshold",
            passed=analysis.clarity_score >= MIN_EVIDENCE_CLARITY_SCORE,
            actual=f"{analysis.clarity_score}%",
            requirement=f">= {MIN_EVIDENCE_CLARITY_SCORE}%",
        ),
        EvidenceCheckItem(
            rule_id="healthy_pace_window",
            label="Audible pacing window",
            passed=MIN_EVIDENCE_WPM <= analysis.wpm <= MAX_EVIDENCE_WPM,
            actual=f"{analysis.wpm:.1f} WPM",
            requirement=f"{int(MIN_EVIDENCE_WPM)}-{int(MAX_EVIDENCE_WPM)} WPM",
        ),
        EvidenceCheckItem(
            rule_id="structure_threshold",
            label="Structured argument framing",
            passed=analysis.structure_score >= MIN_EVIDENCE_STRUCTURE_SCORE,
            actual=f"{analysis.structure_score}/100",
            requirement=f">= {MIN_EVIDENCE_STRUCTURE_SCORE}/100",
        ),
    ]

    failed = [
        f"{item.label} ({item.actual}; need {item.requirement})"
        for item in checks
        if not item.passed
    ]
    passed_all = len(failed) == 0

    return SessionEvidenceEvaluation(
        evidence_status="verified" if passed_all else "needs_practice",
        qualifies_for_passport=passed_all,
        checks=checks,
        failed_reasons=failed,
    )


def enforce_trusted_audio_evidence(
    evaluation: SessionEvidenceEvaluation,
    *,
    environment: str,
    input_mode: str,
    stt_provider: str,
    audio_sha256: str | None,
) -> SessionEvidenceEvaluation:
    """Block transcript-only sessions from earning real credentials.

    The isolated test environment supports deterministic guided transcripts for
    integration tests. Outside test, independent server-side STT on uploaded
    audio is required; a browser-supplied transcript cannot establish that its
    text matches the audio bytes.
    """
    if environment == "test":
        return evaluation

    trusted = (
        input_mode == "audio_upload"
        and stt_provider in {"openai_whisper", "deepgram"}
        and bool(audio_sha256)
    )
    if trusted:
        return evaluation

    provenance_check = EvidenceCheckItem(
        rule_id="trusted_audio_provenance",
        label="Independent audio transcription",
        passed=False,
        actual="Transcript or audio provenance not independently verified",
        requirement="Uploaded audio transcribed by a configured server-side STT provider",
    )
    return SessionEvidenceEvaluation(
        evidence_status="needs_practice",
        qualifies_for_passport=False,
        checks=[*evaluation.checks, provenance_check],
        failed_reasons=[*evaluation.failed_reasons, provenance_check.requirement],
    )


def evaluate_newly_eligible_achievements(
    *,
    session_doc: dict[str, Any],
    verified_session_ids: list[str],
    existing_rule_codes: set[str],
) -> list[tuple[AchievementRuleDefinition, list[str], dict[str, Any]]]:
    """Return newly earned achievements strictly grounded in verified session evidence."""
    if session_doc.get("evidence_status") != "verified":
        return []

    session_id = str(session_doc["session_id"])
    clarity_score = int(session_doc.get("clarity_score", 0))
    filler_count = int(session_doc.get("filler_count", 0))
    confidence_tier = str(session_doc.get("confidence_tier", "Foundations"))
    structure_score = int(session_doc.get("structure_score", 0))
    audio_sha256 = session_doc.get("audio_sha256")

    unlocked: list[tuple[AchievementRuleDefinition, list[str], dict[str, Any]]] = []

    def _try_unlock(
        rule_code: str,
        evidence_ids: list[str],
        snapshot: dict[str, Any],
    ) -> None:
        if rule_code not in existing_rule_codes:
            unlocked.append((ACHIEVEMENT_BY_CODE[rule_code], evidence_ids, snapshot))

    # 1. First Verified Pitch
    if len(verified_session_ids) >= 1:
        _try_unlock(
            "first_verified_pitch",
            [session_id],
            {"verified_sessions": len(verified_session_ids), "clarity_score": clarity_score},
        )

    # 2. Clarity Commander (85%+ clarity & <= 1 filler)
    if clarity_score >= 85 and filler_count <= 1:
        _try_unlock(
            "clarity_commander",
            [session_id],
            {"clarity_score": clarity_score, "filler_count": filler_count},
        )

    # 3. Keynote Cadence (Keynote tier & structure >= 65)
    if confidence_tier == "Keynote" and structure_score >= 65:
        _try_unlock(
            "keynote_cadence",
            [session_id],
            {"confidence_tier": confidence_tier, "structure_score": structure_score},
        )

    # 4. Live Audio Verified (real SHA-256 audio upload evidence)
    if isinstance(audio_sha256, str) and len(audio_sha256) == 64:
        _try_unlock(
            "audio_podium_verified",
            [session_id],
            {
                "audio_sha256_prefix": audio_sha256[:16],
                "stt_provider": session_doc.get("stt_provider"),
            },
        )

    # 5. Consistent Speaker (3+ verified sessions)
    if len(verified_session_ids) >= 3:
        _try_unlock(
            "consistent_speaker_3",
            verified_session_ids[:3],
            {"verified_sessions": len(verified_session_ids)},
        )

    return unlocked
