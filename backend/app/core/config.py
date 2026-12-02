"""Strict environment configuration powered by Pydantic v2 Settings."""

from functools import lru_cache
from typing import Literal

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings with strict defaults for security hardening."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: Literal["development", "production", "test"] = "development"
    app_name: str = "InteractUp Nexus 3D API"
    app_version: str = "0.1.0"

    # Database
    mongodb_uri: str = ""
    mongodb_db_name: str = "interactup_nexus"

    # Strict CORS (comma-separated string; accepts ALLOWED_ORIGINS or CORS_ORIGINS)
    allowed_origins: str = Field(
        default="http://localhost:5173,https://interactup-nexus-3d.vercel.app",
        validation_alias=AliasChoices("ALLOWED_ORIGINS", "CORS_ORIGINS"),
    )
    public_frontend_url: str = "http://localhost:5173"

    # SD-JWT cryptographic issuer settings
    sd_jwt_issuer: str = "https://api.interactup-nexus.local"
    sd_jwt_issuer_jwk_json: str = ""
    sd_jwt_ttl_seconds: int = Field(default=604800, ge=60, le=31_536_000)

    # HttpOnly cookie settings (never store sensitive tokens in localStorage)
    cookie_name: str = "interactup_passport_session"
    cookie_secure: bool = True
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cookie_max_age_seconds: int = Field(default=604800, ge=60, le=31_536_000)

    # SlowAPI rate limits
    speaker_booth_rate_limit: str = "10/minute"
    passport_issue_rate_limit: str = "30/minute"

    @field_validator("allowed_origins")
    @classmethod
    def reject_wildcard_cors(cls, value: str) -> str:
        origins = [origin.strip() for origin in value.split(",") if origin.strip()]
        if not origins:
            raise ValueError("ALLOWED_ORIGINS must specify at least one explicit origin.")
        if any(origin == "*" for origin in origins):
            raise ValueError("Wildcard '*' CORS origin is prohibited when credentials are enabled.")
        return ",".join(origins)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def effective_cookie_secure(self) -> bool:
        # In local development over HTTP, browsers drop Secure cookies on non-HTTPS origins
        # other than localhost in some configurations; production always forces Secure=True.
        if self.environment == "production":
            return True
        return self.cookie_secure


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
