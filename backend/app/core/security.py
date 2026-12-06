"""Cryptographic SD-JWT Growth Passport authority, SlowAPI rate limiter, and log redaction."""

from __future__ import annotations

import base64
import json
import logging
import re
import secrets
import time
from typing import Any
from urllib.parse import quote

from jwcrypto import jwk
from sd_jwt.common import SDObj
from sd_jwt.holder import SDJWTHolder
from sd_jwt.issuer import SDJWTIssuer
from sd_jwt.verifier import SDJWTVerifier
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import Settings, get_settings, validate_es256_private_jwk
from app.schemas.passport import PassportIssueRequest

SD_JWT_ALGORITHM = "ES256"

ALLOWED_PUBLIC_DISCLOSABLE_CLAIMS: frozenset[str] = frozenset(
    {
        "fluency_tier",
        "streak_count",
        "appreciation_points",
        "circle_badges",
    }
)

PRIVATE_PROTECTED_CLAIMS: frozenset[str] = frozenset(
    {
        "private_demerit_points",
        "private_demerit_notes",
        "private_email",
    }
)

DEFAULT_RECRUITER_DISCLOSURE: tuple[str, ...] = (
    "fluency_tier",
    "streak_count",
    "appreciation_points",
)

# SlowAPI rate limiter shared across rate-limited endpoints
limiter = Limiter(key_func=get_remote_address)


class PassportVerificationError(ValueError):
    """Raised when an SD-JWT presentation fails cryptographic or policy verification."""


def decode_jwt_segment_unverified(segment: str) -> dict[str, Any]:
    """Decode a base64url JWT header or payload without verification (for audit/inspection)."""
    padding = "=" * (-len(segment) % 4)
    try:
        raw_bytes = base64.urlsafe_b64decode(f"{segment}{padding}")
        parsed: Any = json.loads(raw_bytes.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise PassportVerificationError(f"Malformed base64url JSON JWT segment: {exc}") from exc
    if not isinstance(parsed, dict):
        raise PassportVerificationError("Malformed JWT segment: expected JSON object.")
    return parsed


class GrowthPassportAuthority:
    """Issues, selectively discloses, and verifies RFC-compliant ES256 SD-JWT Growth Passports."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._signing_jwk = self._load_or_generate_signing_key(self._settings)
        self._public_jwk = jwk.JWK.from_json(self._signing_jwk.export_public())
        self._key_id = self._signing_jwk.thumbprint()

    @staticmethod
    def _load_or_generate_signing_key(settings: Settings) -> jwk.JWK:
        if settings.sd_jwt_issuer_jwk_json.strip():
            return validate_es256_private_jwk(settings.sd_jwt_issuer_jwk_json)
        if settings.environment == "production":
            raise ValueError(
                "Ephemeral ES256 signing keys are prohibited in production; "
                "configure SD_JWT_ISSUER_JWK_JSON."
            )
        return jwk.JWK.generate(kty="EC", crv="P-256")

    @property
    def issuer(self) -> str:
        return self._settings.sd_jwt_issuer

    @property
    def algorithm(self) -> str:
        return SD_JWT_ALGORITHM

    def export_public_jwk(self) -> dict[str, Any]:
        """Return the public ES256 JWK for external recruiter verification."""
        public_dict: dict[str, Any] = json.loads(self._public_jwk.export_public())
        public_dict["kid"] = self._key_id
        public_dict["alg"] = SD_JWT_ALGORITHM
        public_dict["use"] = "sig"
        return public_dict

    def issue_growth_passport(
        self,
        payload: PassportIssueRequest,
    ) -> tuple[str, str]:
        """Mint a full holder SD-JWT containing salted selective disclosures for all claims.

        Returns `(passport_id, full_sd_jwt)`.
        """
        now = int(time.time())
        passport_id = f"gp_{secrets.token_urlsafe(12)}"

        user_claims: dict[Any, Any] = {
            "iss": self.issuer,
            "sub": payload.student_id,
            "jti": passport_id,
            "iat": now,
            "exp": now + self._settings.sd_jwt_ttl_seconds,
            "display_alias": payload.display_alias,
            # Publicly disclosable candidate achievements (wrapped in SDObj)
            SDObj("fluency_tier"): payload.fluency_tier,
            SDObj("streak_count"): payload.streak_count,
            SDObj("appreciation_points"): payload.appreciation_points,
            SDObj("circle_badges"): list(payload.circle_badges),
            # Strictly private claims: stored ONLY as salted SHA-256 digests in the signed JWT
            SDObj("private_demerit_points"): payload.private_demerit_points,
            SDObj("private_demerit_notes"): list(payload.private_demerit_notes),
        }
        if payload.college_id is not None:
            user_claims["college_id"] = payload.college_id
        if payload.private_email is not None:
            user_claims[SDObj("private_email")] = payload.private_email

        issuer = SDJWTIssuer(
            user_claims=user_claims,
            issuer_key=self._signing_jwk,
            sign_alg=SD_JWT_ALGORITHM,
            add_decoy_claims=True,
            serialization_format="compact",
            extra_header_parameters={
                "typ": "vc+sd-jwt",
                "kid": self._key_id,
            },
        )
        return passport_id, issuer.sd_jwt_issuance

    def create_public_presentation(
        self,
        full_sd_jwt: str,
        disclose_claims: list[str] | tuple[str, ...] = DEFAULT_RECRUITER_DISCLOSURE,
    ) -> tuple[str, list[str]]:
        """Derive a recruiter-safe presentation disclosing ONLY allowlisted public claims.

        Any private claim (such as `private_demerit_points` or `private_email`) is rejected
        so its plaintext disclosure is never attached to the public token.
        """
        requested = list(dict.fromkeys(disclose_claims))
        disallowed = [
            claim for claim in requested if claim not in ALLOWED_PUBLIC_DISCLOSABLE_CLAIMS
        ]
        if disallowed:
            raise PassportVerificationError(
                f"Refused to disclose non-public claims in Growth Passport presentation: "
                f"{', '.join(disallowed)}"
            )
        if not requested:
            raise PassportVerificationError("At least one public claim must be disclosed.")

        # Reject presenting expired issuer credentials before deriving recruiter URLs
        raw_jwt = full_sd_jwt.split("~", maxsplit=1)[0]
        jwt_segments = raw_jwt.split(".")
        if len(jwt_segments) != 3:
            raise PassportVerificationError("Malformed issuer SD-JWT credential.")
        raw_claims = decode_jwt_segment_unverified(jwt_segments[1])
        exp_claim = raw_claims.get("exp")
        if not isinstance(exp_claim, int) or exp_claim < int(time.time()):
            raise PassportVerificationError("SD-JWT Growth Passport has expired.")

        claims_to_disclose: dict[str, bool] = {claim: True for claim in requested}
        try:
            holder = SDJWTHolder(full_sd_jwt, serialization_format="compact")
            holder.create_presentation(claims_to_disclose=claims_to_disclose)
        except Exception as exc:
            raise PassportVerificationError(
                f"Failed to construct SD-JWT presentation: {exc}"
            ) from exc

        return holder.sd_jwt_presentation, requested

    def build_public_passport_url(self, presentation_token: str) -> str:
        """Build a shareable recruiter Growth Passport verification URL."""
        base = self._settings.public_frontend_url.rstrip("/")
        return f"{base}/verify?passport={quote(presentation_token, safe='')}"

    def verify_presentation(self, presentation_token: str) -> dict[str, Any]:
        """Cryptographically verify an SD-JWT presentation and return verified claims + metadata."""
        if "~" not in presentation_token or not presentation_token.endswith("~"):
            raise PassportVerificationError("Invalid SD-JWT compact serialization format.")

        compact_parts = presentation_token.split("~")
        # Require <issuer_jwt>~<disclosure_1>[~...]~ with empty trailing KB-JWT slot
        if len(compact_parts) < 3 or any(not part for part in compact_parts[1:-1]):
            raise PassportVerificationError("Invalid SD-JWT disclosure framing.")

        raw_jwt = compact_parts[0]
        jwt_parts = raw_jwt.split(".")
        if len(jwt_parts) != 3:
            raise PassportVerificationError("Malformed JWT structure inside SD-JWT presentation.")

        def _resolve_issuer_key(issuer: str, header: dict[str, Any]) -> jwk.JWK:
            if issuer != self.issuer:
                raise PassportVerificationError(f"Untrusted SD-JWT issuer: {issuer}")
            if header.get("alg") != SD_JWT_ALGORITHM:
                raise PassportVerificationError("Unsupported SD-JWT signing algorithm.")
            if header.get("kid") != self._key_id:
                raise PassportVerificationError("Untrusted SD-JWT signing key identifier.")
            return self._public_jwk

        # Verify cryptographic ES256 signature and disclosure digests BEFORE inspecting raw payload
        try:
            verifier = SDJWTVerifier(
                sd_jwt_presentation=presentation_token,
                cb_get_issuer_key=_resolve_issuer_key,
                serialization_format="compact",
            )
            verified_payload: dict[str, Any] = verifier.get_verified_payload()
        except PassportVerificationError:
            raise
        except Exception as exc:
            raise PassportVerificationError(
                f"SD-JWT cryptographic verification failed: {exc}"
            ) from exc

        now = int(time.time())
        exp = verified_payload.get("exp")
        if not isinstance(exp, int) or exp < now:
            raise PassportVerificationError("SD-JWT Growth Passport has expired.")

        iat = verified_payload.get("iat")
        if not isinstance(iat, int) or iat > now + 60:
            raise PassportVerificationError("SD-JWT Growth Passport issued-at claim is invalid.")

        passport_id = str(verified_payload.get("jti", "")).strip()
        if not passport_id:
            raise PassportVerificationError("SD-JWT Growth Passport is missing a valid jti.")

        # Enforce zero leakage of private claims on recruiter verification output
        for forbidden_key in PRIVATE_PROTECTED_CLAIMS:
            if forbidden_key in verified_payload:
                raise PassportVerificationError(
                    "Policy violation: non-public vault claims must not be presented publicly."
                )

        raw_payload = decode_jwt_segment_unverified(jwt_parts[1])
        sd_entries = raw_payload.get("_sd", [])
        total_sd_digests = len(sd_entries) if isinstance(sd_entries, list) else 0

        disclosed_public: dict[str, str | int | list[str]] = {}
        for claim_name in ALLOWED_PUBLIC_DISCLOSABLE_CLAIMS:
            if claim_name in verified_payload:
                disclosed_public[claim_name] = verified_payload[claim_name]

        if not disclosed_public:
            raise PassportVerificationError(
                "SD-JWT Growth Passport must disclose at least one public claim."
            )

        hidden_digest_count = max(0, total_sd_digests - len(disclosed_public))
        raw_college_id = verified_payload.get("college_id")

        return {
            "verified": True,
            "passport_id": passport_id,
            "issuer": str(verified_payload["iss"]),
            "subject": str(verified_payload["sub"]),
            "college_id": str(raw_college_id) if raw_college_id is not None else None,
            "display_alias": str(verified_payload.get("display_alias", "")),
            "disclosed_claims": disclosed_public,
            "hidden_digest_count": hidden_digest_count,
            "algorithm": SD_JWT_ALGORITHM,
        }


_SENSITIVE_LOG_PATTERN = re.compile(
    r"(private_demerit_points|private_demerit_notes|private_email|"
    r"confidential coaching note[^\n]*|internal mentor flag[^\n]*|"
    r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|"
    r"eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:~[A-Za-z0-9_-]*)+|"
    r"(?:password_hash|password|session_token|interactup_session|csrf_token|x-csrf-token)"
    r"\s*[=:]\s*[^\s,;\"']+)",
    re.IGNORECASE,
)

_LOG_FACTORY_INSTALLED = False


class PrivacyRedactionFilter(logging.Filter):
    """Logging filter that strips private demerit/PII/secret fields from every emitted log."""

    def filter(self, record: logging.LogRecord) -> bool:
        rendered = record.getMessage()
        if _SENSITIVE_LOG_PATTERN.search(rendered):
            record.msg = _SENSITIVE_LOG_PATTERN.sub("[REDACTED_PRIVATE_CLAIM]", rendered)
            record.args = ()
        return True


def install_privacy_log_filters() -> None:
    """Install process-wide log redaction and clamp third-party sd_jwt debug logging."""
    global _LOG_FACTORY_INSTALLED

    # Third-party sd_jwt emits plaintext claim values at DEBUG level; clamp to WARNING+.
    for third_party in ("sd_jwt", "sd_jwt.holder", "sd_jwt.issuer", "sd_jwt.verifier"):
        lib_logger = logging.getLogger(third_party)
        lib_logger.setLevel(logging.WARNING)

    if not _LOG_FACTORY_INSTALLED:
        previous_factory = logging.getLogRecordFactory()

        def _redacting_record_factory(*args: Any, **kwargs: Any) -> logging.LogRecord:
            record = previous_factory(*args, **kwargs)
            rendered = record.getMessage()
            if _SENSITIVE_LOG_PATTERN.search(rendered):
                record.msg = _SENSITIVE_LOG_PATTERN.sub("[REDACTED_PRIVATE_CLAIM]", rendered)
                record.args = ()
            return record

        logging.setLogRecordFactory(_redacting_record_factory)
        _LOG_FACTORY_INSTALLED = True

    target_names = ("", "app", "fastapi", "uvicorn", "uvicorn.access", "uvicorn.error", "sd_jwt")
    for name in target_names:
        logger = logging.getLogger(name)
        if not any(isinstance(existing, PrivacyRedactionFilter) for existing in logger.filters):
            logger.addFilter(PrivacyRedactionFilter())


passport_authority = GrowthPassportAuthority()
