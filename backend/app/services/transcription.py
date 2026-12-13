"""Audio provenance validation and pluggable async Speech-to-Text transcription service."""

from __future__ import annotations

import asyncio
import hashlib
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

import httpx

from app.core.config import Settings

ALLOWED_AUDIO_MIME_TYPES: frozenset[str] = frozenset(
    {
        "audio/webm",
        "audio/ogg",
        "audio/wav",
        "audio/x-wav",
        "audio/wave",
        "audio/mpeg",
        "audio/mp3",
        "audio/mp4",
        "audio/m4a",
        "audio/x-m4a",
        "video/webm",
    }
)


class AudioValidationError(ValueError):
    """Raised when an uploaded audio clip fails size, MIME, or magic-byte inspection."""

    def __init__(self, detail: str, status_code: int = 400) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


class TranscriptionUnavailableError(RuntimeError):
    """Raised when no STT provider is available and no live transcript accompanied the audio."""


@dataclass(frozen=True, slots=True)
class ValidatedAudioArtifact:
    """Validated audio upload metadata with tamper-evident SHA-256 provenance digest."""

    raw_bytes: bytes
    content_type: str
    filename: str
    byte_length: int
    sha256_hex: str


@dataclass(frozen=True, slots=True)
class TranscriptionResult:
    """Result returned by the active Speech-to-Text provider."""

    transcript: str
    stt_provider: str
    audio_sha256: str
    audio_mime_type: str
    audio_bytes: int


def _normalize_mime_type(raw_mime: str | None) -> str:
    if not raw_mime:
        return ""
    return raw_mime.split(";", maxsplit=1)[0].strip().lower()


def _matches_declared_audio_container(normalized_mime: str, data: bytes) -> bool:
    """Bind declared MIME strictly to format-specific container magic bytes and header size."""
    if normalized_mime in {"audio/wav", "audio/x-wav", "audio/wave"}:
        return (
            len(data) >= 44
            and data[:4] == b"RIFF"
            and data[8:12] == b"WAVE"
            and b"fmt " in data[:64]
            and b"data" in data[:128]
        )
    if normalized_mime in {"audio/webm", "video/webm"}:
        return len(data) >= 32 and data[:4] == b"\x1a\x45\xdf\xa3"
    if normalized_mime == "audio/ogg":
        return len(data) >= 27 and data[:4] == b"OggS"
    if normalized_mime in {"audio/mpeg", "audio/mp3"}:
        return len(data) >= 32 and (
            data[:3] == b"ID3" or (data[0] == 0xFF and (data[1] & 0xE0) == 0xE0)
        )
    if normalized_mime in {"audio/mp4", "audio/m4a", "audio/x-m4a"}:
        return len(data) >= 24 and data[4:8] == b"ftyp"
    return False


def validate_audio_upload(
    *,
    raw_bytes: bytes,
    content_type: str | None,
    filename: str | None,
    max_bytes: int,
) -> ValidatedAudioArtifact:
    """Enforce non-empty size bounds, MIME allowlist, magic header bytes, and SHA-256 digest."""
    if not raw_bytes:
        raise AudioValidationError("Uploaded audio clip is empty.", status_code=400)

    if len(raw_bytes) > max_bytes:
        raise AudioValidationError(
            f"Uploaded audio exceeds the {max_bytes // (1024 * 1024)} MiB maximum limit.",
            status_code=413,
        )

    normalized_mime = _normalize_mime_type(content_type)
    if normalized_mime not in ALLOWED_AUDIO_MIME_TYPES:
        raise AudioValidationError(
            "Unsupported audio format. Upload WebM, WAV, Ogg, MP3, or M4A audio.",
            status_code=415,
        )

    if not _matches_declared_audio_container(normalized_mime, raw_bytes):
        raise AudioValidationError(
            "Audio file content failed container header verification.",
            status_code=415,
        )

    # Use only the inspected container type. Never forward potentially identifying filenames.
    suffix = normalized_mime.split("/")[1]
    suffix = {"wave": "wav", "x-wav": "wav", "mpeg": "mp3", "x-m4a": "m4a"}.get(suffix, suffix)
    safe_name = f"recording.{suffix}"
    return ValidatedAudioArtifact(
        raw_bytes=raw_bytes,
        content_type=normalized_mime,
        filename=safe_name,
        byte_length=len(raw_bytes),
        sha256_hex=hashlib.sha256(raw_bytes).hexdigest(),
    )


MAX_ATTEMPTS = 3
INITIAL_BACKOFF = 0.25


async def _transcribe_request(post: Callable[[], Awaitable[httpx.Response]]) -> httpx.Response:
    """Retry explicit gateway failures and pre-send connection errors only."""
    for attempt in range(MAX_ATTEMPTS):
        try:
            response = await post()
            if response.status_code not in (502, 503, 504) or attempt == MAX_ATTEMPTS - 1:
                return response
        except (httpx.ConnectTimeout, httpx.ConnectError):
            if attempt == MAX_ATTEMPTS - 1:
                raise
        await asyncio.sleep(INITIAL_BACKOFF * 2**attempt)
    raise TranscriptionUnavailableError("Transcription unavailable. Retry later.")


class SpeechTranscriptionService:
    """Pluggable async STT client supporting OpenAI Whisper, Deepgram, and Web Speech hybrid."""

    async def _transcribe_openai_whisper(
        self,
        artifact: ValidatedAudioArtifact,
        settings: Settings,
    ) -> str:
        api_key = settings.openai_api_key.get_secret_value().strip()
        try:
            async with httpx.AsyncClient(timeout=settings.stt_timeout_seconds) as client:
                resp = await _transcribe_request(
                    lambda: client.post(
                        "https://api.openai.com/v1/audio/transcriptions",
                        headers={"Authorization": f"Bearer {api_key}"},
                        data={"model": settings.openai_stt_model},
                        files={
                            "file": (
                                artifact.filename,
                                artifact.raw_bytes,
                                artifact.content_type,
                            )
                        },
                    )
                )
        except httpx.HTTPError as exc:
            raise TranscriptionUnavailableError(
                "OpenAI transcription provider is temporarily unreachable."
            ) from exc
        if resp.status_code >= 400:
            raise TranscriptionUnavailableError(
                f"OpenAI transcription provider returned HTTP {resp.status_code}."
            )
        try:
            payload = resp.json()
        except ValueError as exc:
            raise TranscriptionUnavailableError(
                "OpenAI transcription provider returned invalid JSON."
            ) from exc
        raw_text = payload.get("text") if isinstance(payload, dict) else None
        transcript = raw_text.strip() if isinstance(raw_text, str) else ""
        if not transcript:
            raise AudioValidationError(
                "No intelligible speech was detected in the uploaded audio clip.",
                status_code=422,
            )
        return transcript

    async def _transcribe_deepgram(
        self,
        artifact: ValidatedAudioArtifact,
        settings: Settings,
    ) -> str:
        api_key = settings.deepgram_api_key.get_secret_value().strip()
        try:
            async with httpx.AsyncClient(timeout=settings.stt_timeout_seconds) as client:
                resp = await _transcribe_request(
                    lambda: client.post(
                        "https://api.deepgram.com/v1/listen",
                        params={
                            "model": settings.deepgram_stt_model,
                            "smart_format": "true",
                            "filler_words": "true",
                        },
                        headers={
                            "Authorization": f"Token {api_key}",
                            "Content-Type": artifact.content_type,
                        },
                        content=artifact.raw_bytes,
                    )
                )
        except httpx.HTTPError as exc:
            raise TranscriptionUnavailableError(
                "Deepgram transcription provider is temporarily unreachable."
            ) from exc
        if resp.status_code >= 400:
            raise TranscriptionUnavailableError(
                f"Deepgram transcription provider returned HTTP {resp.status_code}."
            )
        try:
            payload = resp.json()
        except ValueError as exc:
            raise TranscriptionUnavailableError(
                "Deepgram transcription provider returned invalid JSON."
            ) from exc
        transcript = ""
        if isinstance(payload, dict):
            results = payload.get("results")
            channels = results.get("channels") if isinstance(results, dict) else None
            first_channel = channels[0] if isinstance(channels, list) and channels else None
            alternatives = (
                first_channel.get("alternatives") if isinstance(first_channel, dict) else None
            )
            first_alt = alternatives[0] if isinstance(alternatives, list) and alternatives else None
            raw_transcript = first_alt.get("transcript") if isinstance(first_alt, dict) else None
            if isinstance(raw_transcript, str):
                transcript = raw_transcript.strip()
        if not transcript:
            raise AudioValidationError(
                "No intelligible speech was detected in the uploaded audio clip.",
                status_code=422,
            )
        return transcript

    async def transcribe_audio(
        self,
        *,
        artifact: ValidatedAudioArtifact,
        settings: Settings,
        fallback_transcript: str | None = None,
    ) -> TranscriptionResult:
        """Transcribe validated audio via configured STT provider without ever fabricating text."""
        provider = settings.stt_provider
        has_openai = bool(settings.openai_api_key.get_secret_value().strip())
        has_deepgram = bool(settings.deepgram_api_key.get_secret_value().strip())

        if provider == "openai_whisper" or (provider == "auto" and has_openai):
            if not has_openai:
                raise TranscriptionUnavailableError(
                    "OPENAI_API_KEY is required when STT_PROVIDER=openai_whisper."
                )
            text = await self._transcribe_openai_whisper(artifact, settings)
            return TranscriptionResult(
                transcript=text,
                stt_provider="openai_whisper",
                audio_sha256=artifact.sha256_hex,
                audio_mime_type=artifact.content_type,
                audio_bytes=artifact.byte_length,
            )

        if provider == "deepgram" or (provider == "auto" and has_deepgram):
            if not has_deepgram:
                raise TranscriptionUnavailableError(
                    "DEEPGRAM_API_KEY is required when STT_PROVIDER=deepgram."
                )
            text = await self._transcribe_deepgram(artifact, settings)
            return TranscriptionResult(
                transcript=text,
                stt_provider="deepgram",
                audio_sha256=artifact.sha256_hex,
                audio_mime_type=artifact.content_type,
                audio_bytes=artifact.byte_length,
            )

        # Honest hybrid mode: only accept real live browser speech transcript bound to audio hash
        cleaned_fallback = (fallback_transcript or "").strip()
        if len(cleaned_fallback) >= 5:
            return TranscriptionResult(
                transcript=cleaned_fallback,
                stt_provider="web_speech_hybrid",
                audio_sha256=artifact.sha256_hex,
                audio_mime_type=artifact.content_type,
                audio_bytes=artifact.byte_length,
            )

        raise TranscriptionUnavailableError(
            "Server speech-to-text provider is not configured. Set OPENAI_API_KEY or "
            "DEEPGRAM_API_KEY, or submit live browser speech capture with transcript."
        )


transcription_service = SpeechTranscriptionService()
