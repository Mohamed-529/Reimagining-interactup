"""Strict environment configuration powered by Pydantic v2 Settings."""

from __future__ import annotations

import json
from functools import lru_cache
from typing import Literal

from jwcrypto import jwk
from pydantic import AliasChoices, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

MIN_SESSION_SECRET_LENGTH = 32


def validate_es256_private_jwk(raw_jwk_json: str) -> jwk.JWK:
    """Validate that a JSON string represents a valid EC P-256 private signing JWK."""
    cleaned = raw_jwk_json.strip()
    if not cleaned:
        raise ValueError("ES256 issuer private JWK must not be empty.")

    try:
        parsed_obj = json.loads(cleaned)
    except ValueError as exc:
        raise ValueError("SD_JWT_ISSUER_JWK_JSON must be valid JSON.") from exc

    if not isinstance(parsed_obj, dict):
        raise ValueError("SD_JWT_ISSUER_JWK_JSON must be a JSON object.")

    alg = parsed_obj.get("alg")
    if alg is not None and alg != "ES256":
        raise ValueError("SD_JWT_ISSUER_JWK_JSON 'alg' must be 'ES256' when specified.")

    use = parsed_obj.get("use")
    if use is not None and use != "sig":
        raise ValueError("SD_JWT_ISSUER_JWK_JSON 'use' must be 'sig' when specified.")

    try:
        signing_key = jwk.JWK.from_json(cleaned)
    except Exception as exc:
        raise ValueError("SD_JWT_ISSUER_JWK_JSON is not a valid JWK.") from exc

    if signing_key.get("kty") != "EC" or signing_key.get("crv") != "P-256":
        raise ValueError("SD_JWT_ISSUER_JWK_JSON must be an EC P-256 key for ES256 signing.")

    if not signing_key.has_private:
        raise ValueError(
            "SD_JWT_ISSUER_JWK_JSON must include the private key component ('d') for signing."
        )

    return signing_key


class Settings(BaseSettings):
    """Application settings with fail-fast defaults for production security hardening."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: Literal["development", "production", "test"] = "development"
    app_name: str = "InteractUp Nexus 3D API"
    app_version: str = "0.1.0"

    # Database & explicit fallback gate (strictly prohibited in production)
    mongodb_uri: str = Field(default="", repr=False)
    mongodb_db_name: str = "interactup_nexus"
    allow_in_memory_fallback: bool = False

    # Session signing / cryptographic secret (required, minimum 32 non-whitespace characters)
    session_secret: SecretStr = Field(default=SecretStr(""))

    # Strict CORS (comma-separated string; accepts ALLOWED_ORIGINS or CORS_ORIGINS)
    allowed_origins: str = Field(
        default="http://localhost:5173,https://interactup-nexus-3d.vercel.app",
        validation_alias=AliasChoices("ALLOWED_ORIGINS", "CORS_ORIGINS"),
    )
    public_frontend_url: str = "http://localhost:5173"

    # SD-JWT cryptographic issuer settings
    sd_jwt_issuer: str = "https://api.interactup-nexus.local"
    sd_jwt_issuer_jwk_json: str = Field(default="", repr=False)
    sd_jwt_ttl_seconds: int = Field(default=604800, ge=60, le=31_536_000)

    # HttpOnly session & CSRF cookie settings (never store auth tokens in localStorage)
    cookie_name: str = "interactup_passport_session"
    session_cookie_name: str = "interactup_session"
    csrf_cookie_name: str = "interactup_csrf"
    cookie_secure: bool = True
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cookie_max_age_seconds: int = Field(default=604800, ge=60, le=31_536_000)
    session_ttl_seconds: int = Field(default=604800, ge=300, le=2_592_000)

    # SlowAPI rate limits
    speaker_booth_rate_limit: str = "10/minute"
    passport_issue_rate_limit: str = "30/minute"
    passport_verify_rate_limit: str = "60/minute"
    student_mutation_rate_limit: str = "30/minute"
    auth_login_rate_limit: str = "10/minute"
    auth_register_rate_limit: str = "5/minute"

    # Phase 2 Speech-to-Text & audio evidence settings
    stt_provider: Literal["auto", "openai_whisper", "deepgram", "web_speech_hybrid"] = "auto"
    openai_api_key: SecretStr = Field(default=SecretStr(""))
    openai_stt_model: str = "whisper-1"
    deepgram_api_key: SecretStr = Field(default=SecretStr(""))
    deepgram_stt_model: str = "nova-2"
    stt_timeout_seconds: float = Field(default=25.0, ge=3.0, le=60.0)
    max_audio_upload_bytes: int = Field(default=5_242_880, ge=16_384, le=26_214_400)

    @field_validator("allowed_origins")
    @classmethod
    def reject_wildcard_cors(cls, value: str) -> str:
        origins = [origin.strip() for origin in value.split(",") if origin.strip()]
        if not origins:
            raise ValueError("ALLOWED_ORIGINS must specify at least one explicit origin.")
        if any(origin == "*" for origin in origins):
            raise ValueError("Wildcard '*' CORS origin is prohibited when credentials are enabled.")
        return ",".join(origins)

    @field_validator("mongodb_uri")
    @classmethod
    def validate_mongodb_uri_scheme(cls, value: str) -> str:
        cleaned = value.strip()
        if cleaned and not cleaned.startswith(("mongodb://", "mongodb+srv://")):
            raise ValueError("MONGODB_URI must start with 'mongodb://' or 'mongodb+srv://'.")
        return cleaned

    @field_validator("session_secret")
    @classmethod
    def validate_session_secret(cls, value: SecretStr) -> SecretStr:
        raw = value.get_secret_value().strip()
        if len(raw) < MIN_SESSION_SECRET_LENGTH:
            raise ValueError(
                f"SESSION_SECRET is required and must be at least "
                f"{MIN_SESSION_SECRET_LENGTH} non-whitespace characters."
            )
        return SecretStr(raw)

    @model_validator(mode="after")
    def validate_environment_invariants(self) -> Settings:
        has_mongo = bool(self.mongodb_uri.strip())
        has_jwk = bool(self.sd_jwt_issuer_jwk_json.strip())

        # Validate any provided issuer JWK immediately in all environments
        if has_jwk:
            validate_es256_private_jwk(self.sd_jwt_issuer_jwk_json)

        if self.environment == "production":
            if self.allow_in_memory_fallback:
                raise ValueError(
                    "ALLOW_IN_MEMORY_FALLBACK is prohibited when ENVIRONMENT=production."
                )
            if not has_mongo:
                raise ValueError("MONGODB_URI is required when ENVIRONMENT=production.")
            if not has_jwk:
                raise ValueError("SD_JWT_ISSUER_JWK_JSON is required when ENVIRONMENT=production.")
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true when ENVIRONMENT=production.")
            if any(not origin.startswith("https://") for origin in self.cors_origin_list):
                raise ValueError("All ALLOWED_ORIGINS must use HTTPS when ENVIRONMENT=production.")
            if not self.public_frontend_url.startswith("https://"):
                raise ValueError("PUBLIC_FRONTEND_URL must use HTTPS when ENVIRONMENT=production.")
            issuer_trimmed = self.sd_jwt_issuer.rstrip("/")
            if not issuer_trimmed.startswith("https://") or issuer_trimmed.endswith(".local"):
                raise ValueError(
                    "SD_JWT_ISSUER must be a non-local HTTPS URL when ENVIRONMENT=production."
                )
        elif not has_mongo and not self.allow_in_memory_fallback:
            raise ValueError(
                "MONGODB_URI is required unless ALLOW_IN_MEMORY_FALLBACK=true is explicitly "
                "configured in development or test."
            )

        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def effective_cookie_secure(self) -> bool:
        if self.environment == "production":
            return True
        return self.cookie_secure


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
