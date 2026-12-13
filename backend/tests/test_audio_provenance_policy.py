"""Credential policy: scripted and user-supplied transcripts are practice only."""

from __future__ import annotations

import pytest

from app.services.evidence_verifier import (
    SessionEvidenceEvaluation,
    enforce_trusted_audio_evidence,
)


@pytest.mark.parametrize(
    ("environment", "mode", "provider", "sha", "qualifies"),
    [
        ("production", "transcript_practice", "guided_transcript", None, False),
        ("development", "transcript_practice", "guided_transcript", None, False),
        ("production", "audio_upload", "web_speech_hybrid", "a" * 64, False),
        ("production", "audio_upload", "openai_whisper", None, False),
        ("production", "audio_upload", "openai_whisper", "a" * 64, True),
        ("production", "audio_upload", "deepgram", "a" * 64, True),
        ("test", "transcript_practice", "guided_transcript", None, True),
    ],
)
def test_trusted_audio_required_outside_isolated_test_environment(
    environment: str,
    mode: str,
    provider: str,
    sha: str | None,
    qualifies: bool,
) -> None:
    passing_checks = SessionEvidenceEvaluation(
        evidence_status="verified",
        qualifies_for_passport=True,
        checks=[],
        failed_reasons=[],
    )
    evaluated = enforce_trusted_audio_evidence(
        passing_checks,
        environment=environment,
        input_mode=mode,
        stt_provider=provider,
        audio_sha256=sha,
    )
    assert evaluated.qualifies_for_passport is qualifies
    assert evaluated.evidence_status == ("verified" if qualifies else "needs_practice")
    if not qualifies:
        assert evaluated.checks[-1].rule_id == "trusted_audio_provenance"
        assert evaluated.checks[-1].passed is False
