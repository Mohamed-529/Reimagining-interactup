import secrets

import httpx
import pytest

from app.core.config import Settings
from app.services.transcription import (
    SpeechTranscriptionService,
    TranscriptionUnavailableError,
    validate_audio_upload,
)
from tests.test_phase2_student_journey import _build_valid_wav_bytes


@pytest.mark.parametrize("status,attempts", [(503, 3), (401, 1), (429, 1)])
async def test_safe_provider_retries(monkeypatch, status, attempts):
    count = 0

    async def post(_client, url, **kwargs):
        nonlocal count
        count += 1
        return httpx.Response(status, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    artifact = validate_audio_upload(
        raw_bytes=_build_valid_wav_bytes(),
        content_type="audio/wav",
        filename="personal-name.wav",
        max_bytes=1024 * 1024,
    )
    settings = Settings(stt_provider="openai_whisper", openai_api_key=secrets.token_hex(24))
    with pytest.raises(TranscriptionUnavailableError):
        await SpeechTranscriptionService().transcribe_audio(artifact=artifact, settings=settings)
    assert count == attempts
    assert artifact.filename == "recording.wav"
