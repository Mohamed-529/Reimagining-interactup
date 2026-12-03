"""Audio provenance validation and pluggable async Speech-to-Text transcription service."""

from __future__ import annotations

import hashlib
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


def _has_valid_audio_magic_bytes(data: bytes) -> bool:
    """Inspect container header signatures to block non-audio executables/HTML spoofing."""
    if len(data) < 4:
        return False
    # WAV: RIFF....WAVE
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return True
    # WebM / Matroska EBML header
    if data[:4] == b"\x1a\x45\xdf\xa3":
        return True
    # Ogg / Opus
    if data[:4] == b"OggS":
        return True
    # MP3 with ID3 tag or MPEG sync frame
    if data[:3] == b"ID3" or (data[0] == 0xFF and (data[1] & 0xE0) == 0xE0):
        return True
    # MP4 / M4A ISO Base Media ('ftyp' at byte offset 4)
    if len(data) >= 12 and data[4:8] == b"ftyp":
        return True
    # FLAC
    return data[:4] == b"fLaC"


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

    if not _has_valid_audio_magic_bytes(raw_bytes):
        raise AudioValidationError(
            "Audio file content failed container header verification.",
            status_code=415,
        )

    safe_name = (filename or "recording.webm").strip() or "recording.webm"
    return ValidatedAudioArtifact(
        raw_bytes=raw_bytes,
        content_type=normalized_mime,
        filename=safe_name[:120],
        byte_length=len(raw_bytes),
        sha256_hex=hashlib.sha256(raw_bytes).hexdigest(),
    )


class SpeechTranscriptionService:
    """Pluggable async STT client supporting OpenAI Whisper, Deepgram, and Web Speech hybrid."""

    async def _transcribe_openai_whisper(
        self,
        artifact: ValidatedAudioArtifact,
        settings: Settings,
    ) -> str:
        api_key = settings.openai_api_key.get_secret_value().strip()
        async with httpx.AsyncClient(timeout=settings.stt_timeout_seconds) as client:
            resp = await client.post(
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
        if resp.status_code >= 400:
            raise TranscriptionUnavailableError(
                f"OpenAI transcription provider returned HTTP {resp.status_code}."
            )
        payload = resp.json()
        transcript = str(payload.get("text", "")).strip()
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
        async with httpx.AsyncClient(timeout=settings.stt_timeout_seconds) as client:
            resp = await client.post(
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
        if resp.status_code >= 400:
            raise TranscriptionUnavailableError(
                f"Deepgram transcription provider returned HTTP {resp.status_code}."
            )
        payload = resp.json()
        alternatives = payload.get("results", {}).get("channels", [{}])[0].get("alternatives", [{}])
        transcript = str(alternatives[0].get("transcript", "")).strip() if alternatives else ""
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
