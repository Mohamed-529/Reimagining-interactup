"""Motor async MongoDB connection manager and persistent student/passport/session store."""

from __future__ import annotations

import logging
import secrets
from copy import deepcopy
from datetime import UTC, datetime
from typing import Any, Literal

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING, ReturnDocument
from pymongo.errors import DuplicateKeyError

logger = logging.getLogger("app.db.mongodb")

RankTier = Literal["Warmup", "Fluent", "Keynote", "Sovereign"]

DEFAULT_INDEPENDENT_COLLEGE_ID = "col_independent"

CIRCLE_ID_TO_BADGE: dict[str, str] = {
    "fluency-debates": "Fluency Debates",
    "wellness-circles": "Wellness Circles",
    "startup-launchpad": "Startup Launchpad",
    "mind-nutrients": "Mind Nutrients",
    "university-immersion": "University Immersion",
}

PUBLIC_STUDENT_FIELDS: tuple[str, ...] = (
    "student_id",
    "college_id",
    "display_alias",
    "joined_circles",
    "earned_badges",
    "fluency_tier",
    "streak_count",
    "streak_paused",
    "rank_tier",
    "appreciation_points",
    "completed_sessions",
    "updated_at",
)

# Strictly excluded from every public query projection
PRIVATE_VAULT_FIELDS: frozenset[str] = frozenset(
    {
        "private_demerit_points",
        "private_demerit_notes",
        "private_email",
    }
)


class StorageUnavailableError(RuntimeError):
    """Raised when persistent storage is unavailable and in-memory fallback is disallowed."""


class StudentNotFoundError(LookupError):
    """Raised when a requested student profile does not exist."""


class StudentAlreadyExistsError(ValueError):
    """Raised when attempting to create a duplicate student profile."""


class UserAlreadyExistsError(ValueError):
    """Raised when attempting to register an account with an already registered email."""


class SessionNotFoundError(LookupError):
    """Raised when a session record does not exist or is no longer active."""


class CollegeAlreadyExistsError(ValueError):
    """Raised when attempting to create a duplicate college tenant slug or ID."""


class CollegeNotFoundError(LookupError):
    """Raised when a requested college tenant does not exist or is inactive."""


def compute_rank_tier(streak_count: int) -> RankTier:
    """Compute canonical Streak Ladder rank tier without demoting paused rungs."""
    if streak_count >= 60:
        return "Sovereign"
    if streak_count >= 30:
        return "Keynote"
    if streak_count >= 14:
        return "Fluent"
    return "Warmup"


def _initial_student_document(
    student_id: str,
    display_alias: str,
    private_email: str | None = None,
    *,
    college_id: str = DEFAULT_INDEPENDENT_COLLEGE_ID,
    private_demerit_points: int = 0,
    private_demerit_notes: list[str] | None = None,
) -> dict[str, Any]:
    """Construct a clean, zero-achievement initial student profile (no fabricated demo data)."""
    now = datetime.now(UTC).isoformat()
    return {
        "student_id": student_id,
        "college_id": college_id,
        "display_alias": display_alias,
        "joined_circles": [],
        "earned_badges": [],
        "fluency_tier": "Foundations",
        "streak_count": 0,
        "streak_paused": False,
        "rank_tier": compute_rank_tier(0),
        "appreciation_points": 0,
        "completed_sessions": 0,
        # Strictly private coaching/PII fields stored ONLY in server vault / MongoDB
        "private_demerit_points": private_demerit_points,
        "private_demerit_notes": list(private_demerit_notes or []),
        "private_email": private_email,
        "created_at": now,
        "updated_at": now,
    }


def strip_private_fields(document: dict[str, Any]) -> dict[str, Any]:
    """Return a strict public projection containing ZERO private demerit or PII fields."""
    return {key: deepcopy(document[key]) for key in PUBLIC_STUDENT_FIELDS if key in document}


class MongoManager:
    """Manages an async Motor client with explicit, non-production-only in-memory fallback."""

    def __init__(self) -> None:
        self._client: AsyncIOMotorClient[dict[str, Any]] | None = None
        self._db: AsyncIOMotorDatabase[dict[str, Any]] | None = None
        self._environment: str = "development"
        self._allow_in_memory_fallback: bool = False
        self._in_memory_enabled: bool = False
        self._memory_colleges: dict[str, dict[str, Any]] = {}
        self._memory_students: dict[str, dict[str, Any]] = {}
        self._memory_passports: dict[str, dict[str, Any]] = {}
        self._memory_sessions: list[dict[str, Any]] = []
        self._memory_activities: list[dict[str, Any]] = []
        self._memory_achievements: list[dict[str, Any]] = []
        self._memory_users: dict[str, dict[str, Any]] = {}
        self._memory_auth_sessions: dict[str, dict[str, Any]] = {}

    @property
    def is_connected(self) -> bool:
        return self._db is not None

    @property
    def in_memory_enabled(self) -> bool:
        return self._in_memory_enabled

    @property
    def storage_backend(self) -> str:
        if self._db is not None:
            return "mongodb-motor"
        if self._in_memory_enabled:
            return "in-memory-fallback"
        return "mongodb-unavailable"

    @staticmethod
    def _create_client(mongodb_uri: str) -> AsyncIOMotorClient[dict[str, Any]]:
        return AsyncIOMotorClient(
            mongodb_uri,
            serverSelectionTimeoutMS=3000,
        )

    @property
    def database(self) -> AsyncIOMotorDatabase:
        """Network workflows require durable storage even in development."""
        if self._db is None:
            raise StorageUnavailableError("MongoDB is unavailable.")
        return self._db

    def _require_in_memory_allowed(self) -> None:
        if self._environment == "production" or not self._in_memory_enabled:
            raise StorageUnavailableError(
                "MongoDB is unavailable and in-memory fallback is disabled."
            )

    async def _ensure_indexes(self) -> None:
        if self._db is None:
            raise StorageUnavailableError("Cannot create indexes without an active MongoDB handle.")

        # College multi-tenant indexes
        await self._db["colleges"].create_index(
            [("college_id", ASCENDING)],
            unique=True,
            name="uq_colleges_college_id",
        )
        await self._db["colleges"].create_index(
            [("slug", ASCENDING)],
            unique=True,
            name="uq_colleges_slug",
        )

        await self._db["student_profiles"].create_index(
            [("student_id", ASCENDING)],
            unique=True,
            name="uq_student_profiles_student_id",
        )
        await self._db["student_profiles"].create_index(
            [("college_id", ASCENDING), ("student_id", ASCENDING)],
            unique=True,
            name="uq_student_profiles_college_student",
        )

        await self._db["speaker_sessions"].create_index(
            [("session_id", ASCENDING)],
            unique=True,
            sparse=True,
            name="uq_speaker_sessions_session_id",
        )
        await self._db["speaker_sessions"].create_index(
            [("student_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_speaker_sessions_student_created",
        )
        await self._db["speaker_sessions"].create_index(
            [("college_id", ASCENDING), ("student_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_speaker_sessions_college_student_created",
        )

        await self._db["growth_passports"].create_index(
            [("passport_id", ASCENDING)],
            unique=True,
            name="uq_growth_passports_passport_id",
        )
        await self._db["growth_passports"].create_index(
            [("student_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_growth_passports_student_created",
        )
        await self._db["growth_passports"].create_index(
            [("college_id", ASCENDING), ("student_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_growth_passports_college_student_created",
        )

        # Auth & server-side session indexes (including TTL expiration on sessions)
        await self._db["users"].create_index(
            [("user_id", ASCENDING)],
            unique=True,
            name="uq_users_user_id",
        )
        await self._db["users"].create_index(
            [("email", ASCENDING)],
            unique=True,
            name="uq_users_email",
        )
        await self._db["users"].create_index(
            [("college_id", ASCENDING), ("role", ASCENDING)],
            name="idx_users_college_role",
        )

        await self._db["sessions"].create_index(
            [("token_hash", ASCENDING)],
            unique=True,
            name="uq_sessions_token_hash",
        )
        await self._db["sessions"].create_index(
            [("expires_at", ASCENDING)],
            expireAfterSeconds=0,
            name="ttl_sessions_expires_at",
        )
        await self._db["sessions"].create_index(
            [("user_id", ASCENDING)],
            name="idx_sessions_user_id",
        )

        # Phase 2 student activities & evidence-backed achievements indexes
        await self._db["student_activities"].create_index(
            [("activity_id", ASCENDING)],
            unique=True,
            name="uq_student_activities_activity_id",
        )
        await self._db["student_activities"].create_index(
            [("college_id", ASCENDING), ("student_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_student_activities_college_student_created",
        )

        await self._db["student_achievements"].create_index(
            [("achievement_id", ASCENDING)],
            unique=True,
            name="uq_student_achievements_achievement_id",
        )
        await self._db["student_achievements"].create_index(
            [("college_id", ASCENDING), ("student_id", ASCENDING), ("rule_code", ASCENDING)],
            unique=True,
            name="uq_student_achievements_college_student_rule",
        )
        await self._db["student_achievements"].create_index(
            [("college_id", ASCENDING), ("student_id", ASCENDING), ("earned_at", DESCENDING)],
            name="idx_student_achievements_college_student_earned",
        )

    async def connect(
        self,
        mongodb_uri: str,
        db_name: str,
        *,
        environment: str = "development",
        allow_in_memory_fallback: bool = False,
    ) -> None:
        """Connect to MongoDB, verify connectivity via ping, and ensure required indexes exist."""
        if self._client is not None:
            await self.disconnect()

        self._environment = environment
        self._allow_in_memory_fallback = allow_in_memory_fallback
        self._in_memory_enabled = False

        cleaned_uri = mongodb_uri.strip()
        if environment == "production":
            if allow_in_memory_fallback:
                raise StorageUnavailableError("In-memory fallback is prohibited in production.")
            if not cleaned_uri:
                raise StorageUnavailableError("MONGODB_URI is required in production.")

        if not cleaned_uri:
            if not allow_in_memory_fallback or environment not in {"development", "test"}:
                raise StorageUnavailableError(
                    "MONGODB_URI is not configured and in-memory fallback is disabled."
                )
            self._client = None
            self._db = None
            self._in_memory_enabled = True
            return

        client = self._create_client(cleaned_uri)
        try:
            ping_result = await client.admin.command("ping")
            if not isinstance(ping_result, dict) or ping_result.get("ok") != 1:
                raise StorageUnavailableError("MongoDB startup ping returned non-ok status.")
            self._client = client
            self._db = client[db_name]
            await self._ensure_indexes()
        except Exception as exc:
            client.close()
            self._client = None
            self._db = None
            self._in_memory_enabled = False
            if isinstance(exc, StorageUnavailableError):
                raise
            raise StorageUnavailableError("MongoDB startup connectivity check failed.") from exc

    async def ping(self) -> bool:
        """Execute a live MongoDB ping command and return True only when reachable."""
        if self._client is None or self._db is None:
            return False
        try:
            result = await self._client.admin.command("ping")
            return isinstance(result, dict) and result.get("ok") == 1
        except Exception:
            logger.warning("MongoDB ping check failed.")
            return False

    async def disconnect(self) -> None:
        """Close the Motor client cleanly on shutdown."""
        if self._client is not None:
            self._client.close()
        self._client = None
        self._db = None
        self._in_memory_enabled = False

    def enable_in_memory_for_test(self) -> None:
        """Explicitly enable isolated in-memory storage for automated test runs."""
        self._client = None
        self._db = None
        self._environment = "test"
        self._allow_in_memory_fallback = True
        self._in_memory_enabled = True
        self.clear_memory()

    @staticmethod
    def _student_filter(student_id: str, college_id: str | None = None) -> dict[str, Any]:
        query: dict[str, Any] = {"student_id": student_id}
        if college_id is not None:
            query["college_id"] = college_id
        return query

    def _get_memory_student(
        self,
        student_id: str,
        college_id: str | None = None,
    ) -> dict[str, Any] | None:
        vault = self._memory_students.get(student_id)
        if vault is None:
            return None
        if college_id is not None and vault.get("college_id") != college_id:
            return None
        return vault

    async def create_college(
        self,
        *,
        college_id: str,
        name: str,
        slug: str,
        domain: str | None = None,
    ) -> dict[str, Any]:
        """Create a new isolated college tenant workspace."""
        normalized_slug = slug.strip().lower()
        normalized_domain = domain.strip().lower() if domain is not None else None
        now = datetime.now(UTC).isoformat()
        document: dict[str, Any] = {
            "college_id": college_id,
            "name": name.strip(),
            "slug": normalized_slug,
            "domain": normalized_domain,
            "status": "active",
            "created_at": now,
            "updated_at": now,
        }
        if self._db is not None:
            try:
                await self._db["colleges"].insert_one(dict(document))
            except DuplicateKeyError as exc:
                raise CollegeAlreadyExistsError(
                    f"College with slug '{normalized_slug}' already exists."
                ) from exc
            return deepcopy(document)

        self._require_in_memory_allowed()
        if any(c["slug"] == normalized_slug for c in self._memory_colleges.values()):
            raise CollegeAlreadyExistsError(
                f"College with slug '{normalized_slug}' already exists."
            )
        if college_id in self._memory_colleges:
            raise CollegeAlreadyExistsError(f"College '{college_id}' already exists.")
        self._memory_colleges[college_id] = deepcopy(document)
        return deepcopy(document)

    async def get_college_by_slug(self, slug: str) -> dict[str, Any] | None:
        """Fetch an active college tenant by its unique lowercase slug."""
        normalized_slug = slug.strip().lower()
        if self._db is not None:
            found = await self._db["colleges"].find_one(
                {"slug": normalized_slug, "status": "active"},
                {"_id": 0},
            )
            return dict(found) if found is not None else None

        self._require_in_memory_allowed()
        for existing in self._memory_colleges.values():
            if existing["slug"] == normalized_slug and existing.get("status") == "active":
                return deepcopy(existing)
        return None

    async def get_college_by_id(self, college_id: str) -> dict[str, Any] | None:
        """Fetch a college tenant by its college_id."""
        if self._db is not None:
            found = await self._db["colleges"].find_one({"college_id": college_id}, {"_id": 0})
            return dict(found) if found is not None else None

        self._require_in_memory_allowed()
        found = self._memory_colleges.get(college_id)
        return deepcopy(found) if found is not None else None

    async def list_colleges(self, limit: int = 100) -> list[dict[str, Any]]:
        """List active college tenants sorted alphabetically by name."""
        safe_limit = max(1, min(200, limit))
        if self._db is not None:
            cursor = (
                self._db["colleges"].find({"status": "active"}, {"_id": 0}).sort("name", ASCENDING)
            )
            return await cursor.to_list(length=safe_limit)

        self._require_in_memory_allowed()
        active = [
            deepcopy(doc) for doc in self._memory_colleges.values() if doc.get("status") == "active"
        ]
        active.sort(key=lambda item: str(item.get("name", "")).lower())
        return active[:safe_limit]

    async def list_students_by_college(
        self,
        college_id: str,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Return strictly sanitized public student profiles scoped to a single college tenant."""
        safe_limit = max(1, min(200, limit))
        if self._db is not None:
            cursor = (
                self._db["student_profiles"]
                .find({"college_id": college_id}, {"_id": 0})
                .sort("updated_at", DESCENDING)
            )
            docs = await cursor.to_list(length=safe_limit)
            return [strip_private_fields(dict(doc)) for doc in docs]

        self._require_in_memory_allowed()
        matching = [
            strip_private_fields(doc)
            for doc in self._memory_students.values()
            if doc.get("college_id") == college_id
        ]
        matching.sort(key=lambda item: str(item.get("updated_at", "")), reverse=True)
        return matching[:safe_limit]

    async def create_student_profile(
        self,
        student_id: str,
        display_alias: str,
        private_email: str | None = None,
        *,
        college_id: str = DEFAULT_INDEPENDENT_COLLEGE_ID,
        private_demerit_points: int = 0,
        private_demerit_notes: list[str] | None = None,
    ) -> dict[str, Any]:
        """Explicitly create a clean initial student profile (zero fabricated demo achievements)."""
        document = _initial_student_document(
            student_id=student_id,
            display_alias=display_alias,
            private_email=private_email,
            college_id=college_id,
            private_demerit_points=private_demerit_points,
            private_demerit_notes=private_demerit_notes,
        )
        if self._db is not None:
            try:
                await self._db["student_profiles"].insert_one(dict(document))
            except DuplicateKeyError as exc:
                raise StudentAlreadyExistsError(
                    f"Student profile '{student_id}' already exists."
                ) from exc
            return deepcopy(document)

        self._require_in_memory_allowed()
        if student_id in self._memory_students:
            raise StudentAlreadyExistsError(f"Student profile '{student_id}' already exists.")
        self._memory_students[student_id] = deepcopy(document)
        return deepcopy(document)

    async def get_student_vault(
        self,
        student_id: str,
        *,
        college_id: str | None = None,
    ) -> dict[str, Any] | None:
        """Fetch an existing internal student document scoped by optional college_id."""
        if self._db is not None:
            found = await self._db["student_profiles"].find_one(
                self._student_filter(student_id, college_id),
                {"_id": 0},
            )
            return dict(found) if found is not None else None

        self._require_in_memory_allowed()
        existing = self._get_memory_student(student_id, college_id)
        return deepcopy(existing) if existing is not None else None

    async def get_student_public_state(
        self,
        student_id: str,
        *,
        college_id: str | None = None,
    ) -> dict[str, Any]:
        """Return strictly sanitized student state (NEVER includes private demerits or PII)."""
        vault = await self.get_student_vault(student_id=student_id, college_id=college_id)
        if vault is None:
            raise StudentNotFoundError(student_id)
        return strip_private_fields(vault)

    async def update_student_circle(
        self,
        student_id: str,
        circle_id: str,
        action: Literal["join", "leave"],
        *,
        college_id: str | None = None,
    ) -> dict[str, Any]:
        """Atomically persist circle membership changes and return sanitized public state."""
        now = datetime.now(UTC).isoformat()
        if self._db is not None:
            array_op = "$addToSet" if action == "join" else "$pull"
            updated = await self._db["student_profiles"].find_one_and_update(
                self._student_filter(student_id, college_id),
                {
                    array_op: {"joined_circles": circle_id},
                    "$set": {"updated_at": now},
                },
                projection={"_id": 0},
                return_document=ReturnDocument.AFTER,
            )
            if updated is None:
                raise StudentNotFoundError(student_id)
            return strip_private_fields(dict(updated))

        self._require_in_memory_allowed()
        vault = self._get_memory_student(student_id, college_id)
        if vault is None:
            raise StudentNotFoundError(student_id)
        circles: list[str] = list(vault.get("joined_circles", []))
        if action == "join" and circle_id not in circles:
            circles.append(circle_id)
        elif action == "leave" and circle_id in circles:
            circles.remove(circle_id)
        vault["joined_circles"] = circles
        vault["updated_at"] = now
        return strip_private_fields(vault)

    async def record_earned_badge(
        self,
        student_id: str,
        badge_label: str,
        *,
        college_id: str | None = None,
    ) -> list[str]:
        """Atomically persist an earned Speaker Booth or achievement badge on the profile."""
        now = datetime.now(UTC).isoformat()
        if self._db is not None:
            pipeline: list[dict[str, Any]] = [
                {
                    "$set": {
                        "earned_badges": {
                            "$slice": [
                                {
                                    "$concatArrays": [
                                        [badge_label],
                                        {
                                            "$filter": {
                                                "input": {"$ifNull": ["$earned_badges", []]},
                                                "as": "badge",
                                                "cond": {"$ne": ["$$badge", badge_label]},
                                            }
                                        },
                                    ]
                                },
                                12,
                            ]
                        },
                        "updated_at": now,
                    }
                }
            ]
            updated = await self._db["student_profiles"].find_one_and_update(
                self._student_filter(student_id, college_id),
                pipeline,
                projection={"_id": 0, "earned_badges": 1},
                return_document=ReturnDocument.AFTER,
            )
            if updated is None:
                raise StudentNotFoundError(student_id)
            return [str(b) for b in updated.get("earned_badges", [])]

        self._require_in_memory_allowed()
        vault = self._get_memory_student(student_id, college_id)
        if vault is None:
            raise StudentNotFoundError(student_id)
        existing: list[str] = list(vault.get("earned_badges", []))
        updated_badges = list(dict.fromkeys([badge_label, *existing]))[:12]
        vault["earned_badges"] = updated_badges
        vault["updated_at"] = now
        return list(updated_badges)

    async def record_streak_outcome(
        self,
        student_id: str,
        outcome: Literal["win", "loss"],
        *,
        college_id: str | None = None,
    ) -> dict[str, Any]:
        """Atomically persist Pause-on-Loss streak state transitions.

        - win: increments streak_count by 1, clears streak_paused, awards +35 points, updates rank.
        - loss: pauses streak without decrementing streak_count or demoting rank_tier.
        """
        now = datetime.now(UTC).isoformat()
        if self._db is not None:
            if outcome == "win":
                update_spec: dict[str, Any] | list[dict[str, Any]] = [
                    {
                        "$set": {
                            "streak_count": {"$add": ["$streak_count", 1]},
                            "streak_paused": False,
                            "appreciation_points": {"$add": ["$appreciation_points", 35]},
                            "updated_at": now,
                        }
                    },
                    {
                        "$set": {
                            "rank_tier": {
                                "$switch": {
                                    "branches": [
                                        {
                                            "case": {"$gte": ["$streak_count", 60]},
                                            "then": "Sovereign",
                                        },
                                        {
                                            "case": {"$gte": ["$streak_count", 30]},
                                            "then": "Keynote",
                                        },
                                        {
                                            "case": {"$gte": ["$streak_count", 14]},
                                            "then": "Fluent",
                                        },
                                    ],
                                    "default": "Warmup",
                                }
                            }
                        }
                    },
                ]
            else:
                # Pause-on-Loss invariant: preserve streak_count and rank_tier verbatim
                update_spec = {
                    "$set": {
                        "streak_paused": True,
                        "updated_at": now,
                    }
                }

            updated = await self._db["student_profiles"].find_one_and_update(
                self._student_filter(student_id, college_id),
                update_spec,
                projection={"_id": 0},
                return_document=ReturnDocument.AFTER,
            )
            if updated is None:
                raise StudentNotFoundError(student_id)
            return strip_private_fields(dict(updated))

        self._require_in_memory_allowed()
        vault = self._get_memory_student(student_id, college_id)
        if vault is None:
            raise StudentNotFoundError(student_id)

        if outcome == "win":
            next_streak = int(vault["streak_count"]) + 1
            vault["streak_count"] = next_streak
            vault["streak_paused"] = False
            vault["appreciation_points"] = int(vault["appreciation_points"]) + 35
            vault["rank_tier"] = compute_rank_tier(next_streak)
        else:
            vault["streak_paused"] = True

        vault["updated_at"] = now
        return strip_private_fields(vault)

    async def record_speaker_session(
        self,
        student_id: str,
        topic: str,
        wpm: float,
        filler_count: int,
        clarity_score: int,
        confidence_score: int,
        confidence_tier: str,
        latency_ms: float,
        *,
        college_id: str | None = None,
        advance_streak: bool = False,
        input_mode: str = "transcript_practice",
        transcript: str = "",
        duration_seconds: float = 0.0,
        word_count: int = 0,
        filler_words: list[str] | None = None,
        pacing_score: int = 0,
        structure_score: int = 0,
        vocabulary_diversity: float = 0.0,
        actionable_coach_tip: str = "",
        feedback_strengths: list[str] | None = None,
        feedback_improvements: list[str] | None = None,
        evidence_status: str = "verified",
        evidence_checks: list[dict[str, Any]] | None = None,
        qualifies_for_passport: bool = True,
        stt_provider: str = "guided_transcript",
        audio_sha256: str | None = None,
        audio_mime_type: str | None = None,
        audio_bytes: int | None = None,
    ) -> dict[str, Any]:
        """Persist a completed speaking session with evidence & atomically update student state."""
        now = datetime.now(UTC).isoformat()
        resolved_college_id = college_id or DEFAULT_INDEPENDENT_COLLEGE_ID

        def _build_session_doc(session_college_id: str) -> dict[str, Any]:
            return {
                "session_id": f"ses_{secrets.token_urlsafe(12)}",
                "student_id": student_id,
                "college_id": session_college_id,
                "topic": topic,
                "input_mode": input_mode,
                "transcript": transcript,
                "duration_seconds": duration_seconds,
                "word_count": word_count,
                "wpm": wpm,
                "filler_words": list(filler_words or []),
                "filler_count": filler_count,
                "clarity_score": clarity_score,
                "pacing_score": pacing_score,
                "structure_score": structure_score,
                "vocabulary_diversity": vocabulary_diversity,
                "confidence_score": confidence_score,
                "confidence_tier": confidence_tier,
                "actionable_coach_tip": actionable_coach_tip,
                "feedback_strengths": list(feedback_strengths or []),
                "feedback_improvements": list(feedback_improvements or []),
                "evidence_status": evidence_status,
                "evidence_checks": deepcopy(evidence_checks or []),
                "qualifies_for_passport": qualifies_for_passport,
                "stt_provider": stt_provider,
                "audio_sha256": audio_sha256,
                "audio_mime_type": audio_mime_type,
                "audio_bytes": audio_bytes,
                "latency_ms": latency_ms,
                "created_at": now,
            }

        if self._db is not None:
            if advance_streak and qualifies_for_passport:
                update_spec: dict[str, Any] | list[dict[str, Any]] = [
                    {
                        "$set": {
                            "fluency_tier": confidence_tier,
                            "completed_sessions": {"$add": ["$completed_sessions", 1]},
                            "appreciation_points": {
                                "$add": ["$appreciation_points", confidence_score]
                            },
                            "streak_count": {"$add": ["$streak_count", 1]},
                            "streak_paused": False,
                            "updated_at": now,
                        }
                    },
                    {
                        "$set": {
                            "rank_tier": {
                                "$switch": {
                                    "branches": [
                                        {
                                            "case": {"$gte": ["$streak_count", 60]},
                                            "then": "Sovereign",
                                        },
                                        {
                                            "case": {"$gte": ["$streak_count", 30]},
                                            "then": "Keynote",
                                        },
                                        {
                                            "case": {"$gte": ["$streak_count", 14]},
                                            "then": "Fluent",
                                        },
                                    ],
                                    "default": "Warmup",
                                }
                            }
                        }
                    },
                ]
            elif qualifies_for_passport:
                update_spec = {
                    "$set": {
                        "fluency_tier": confidence_tier,
                        "updated_at": now,
                    },
                    "$inc": {
                        "completed_sessions": 1,
                        "appreciation_points": confidence_score,
                    },
                }
            else:
                # Unverified practice runs log completion without forging tier or points
                update_spec = {
                    "$set": {
                        "updated_at": now,
                    },
                    "$inc": {
                        "completed_sessions": 1,
                    },
                }

            updated_profile = await self._db["student_profiles"].find_one_and_update(
                self._student_filter(student_id, college_id),
                update_spec,
                projection={"_id": 0, "student_id": 1, "college_id": 1},
                return_document=ReturnDocument.AFTER,
            )
            if updated_profile is None:
                raise StudentNotFoundError(student_id)
            session_college_id = str(updated_profile.get("college_id") or resolved_college_id)
            session_doc = _build_session_doc(session_college_id)
            await self._db["speaker_sessions"].insert_one(dict(session_doc))
            return session_doc

        self._require_in_memory_allowed()
        vault = self._get_memory_student(student_id, college_id)
        if vault is None:
            raise StudentNotFoundError(student_id)
        session_college_id = str(vault.get("college_id") or resolved_college_id)
        session_doc = _build_session_doc(session_college_id)
        vault["completed_sessions"] = int(vault.get("completed_sessions", 0)) + 1
        if qualifies_for_passport:
            vault["fluency_tier"] = confidence_tier
            vault["appreciation_points"] = int(vault["appreciation_points"]) + confidence_score
            if advance_streak:
                next_streak = int(vault["streak_count"]) + 1
                vault["streak_count"] = next_streak
                vault["streak_paused"] = False
                vault["rank_tier"] = compute_rank_tier(next_streak)
        vault["updated_at"] = now
        self._memory_sessions.append(deepcopy(session_doc))
        return session_doc

    async def record_student_activity(
        self,
        *,
        student_id: str,
        college_id: str,
        activity_type: str,
        summary: str,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Append an immutable, privacy-safe student activity record."""
        now = datetime.now(UTC).isoformat()
        document: dict[str, Any] = {
            "activity_id": f"act_{secrets.token_urlsafe(12)}",
            "student_id": student_id,
            "college_id": college_id,
            "activity_type": activity_type,
            "summary": summary,
            "metadata": deepcopy(metadata or {}),
            "created_at": now,
        }
        if self._db is not None:
            await self._db["student_activities"].insert_one(dict(document))
            return deepcopy(document)

        self._require_in_memory_allowed()
        self._memory_activities.append(deepcopy(document))
        return deepcopy(document)

    async def list_student_activities(
        self,
        student_id: str,
        limit: int = 50,
        *,
        college_id: str | None = None,
    ) -> list[dict[str, Any]]:
        """Return newest-first persisted student activity log scoped by optional college_id."""
        safe_limit = max(1, min(100, limit))
        query = self._student_filter(student_id, college_id)
        if self._db is not None:
            cursor = (
                self._db["student_activities"]
                .find(query, {"_id": 0})
                .sort("created_at", DESCENDING)
            )
            return await cursor.to_list(length=safe_limit)

        self._require_in_memory_allowed()
        matching = [
            deepcopy(item)
            for item in self._memory_activities
            if all(item.get(key) == val for key, val in query.items())
        ]
        matching.sort(key=lambda item: str(item.get("created_at", "")), reverse=True)
        return matching[:safe_limit]

    async def grant_student_achievement(
        self,
        *,
        student_id: str,
        college_id: str,
        rule_code: str,
        title: str,
        badge_label: str,
        evidence_session_ids: list[str],
        criteria_snapshot: dict[str, Any],
    ) -> dict[str, Any] | None:
        """Persist a verified achievement idempotently and sync its badge onto student_profiles."""
        now = datetime.now(UTC).isoformat()
        document: dict[str, Any] = {
            "achievement_id": f"ach_{secrets.token_urlsafe(10)}",
            "student_id": student_id,
            "college_id": college_id,
            "rule_code": rule_code,
            "title": title,
            "badge_label": badge_label,
            "status": "verified",
            "evidence_session_ids": list(evidence_session_ids),
            "criteria_snapshot": deepcopy(criteria_snapshot),
            "earned_at": now,
        }
        if self._db is not None:
            try:
                await self._db["student_achievements"].insert_one(dict(document))
            except DuplicateKeyError:
                return None
            await self.record_earned_badge(
                student_id=student_id,
                badge_label=badge_label,
                college_id=college_id,
            )
            return deepcopy(document)

        self._require_in_memory_allowed()
        already_earned = any(
            item.get("student_id") == student_id
            and item.get("college_id") == college_id
            and item.get("rule_code") == rule_code
            for item in self._memory_achievements
        )
        if already_earned:
            return None
        self._memory_achievements.append(deepcopy(document))
        await self.record_earned_badge(
            student_id=student_id,
            badge_label=badge_label,
            college_id=college_id,
        )
        return deepcopy(document)

    async def list_student_achievements(
        self,
        student_id: str,
        *,
        college_id: str | None = None,
    ) -> list[dict[str, Any]]:
        """Return newest-first verified achievements earned by a student."""
        query = self._student_filter(student_id, college_id)
        if self._db is not None:
            cursor = (
                self._db["student_achievements"]
                .find(query, {"_id": 0})
                .sort("earned_at", DESCENDING)
            )
            return await cursor.to_list(length=50)

        self._require_in_memory_allowed()
        matching = [
            deepcopy(item)
            for item in self._memory_achievements
            if all(item.get(key) == val for key, val in query.items())
        ]
        matching.sort(key=lambda item: str(item.get("earned_at", "")), reverse=True)
        return matching[:50]

    async def get_speaker_session_by_id(
        self,
        session_id: str,
        *,
        student_id: str | None = None,
        college_id: str | None = None,
    ) -> dict[str, Any] | None:
        """Fetch a persisted speaker session strictly scoped to optional student_id & college_id."""
        query: dict[str, Any] = {"session_id": session_id}
        if student_id is not None:
            query["student_id"] = student_id
        if college_id is not None:
            query["college_id"] = college_id

        if self._db is not None:
            found = await self._db["speaker_sessions"].find_one(query, {"_id": 0})
            return dict(found) if found is not None else None

        self._require_in_memory_allowed()
        for item in self._memory_sessions:
            if all(item.get(key) == val for key, val in query.items()):
                return deepcopy(item)
        return None

    async def list_speaker_sessions(
        self,
        student_id: str,
        limit: int = 50,
        *,
        college_id: str | None = None,
        evidence_status: str | None = None,
    ) -> list[dict[str, Any]]:
        """Return newest-first persisted speaker booth sessions for a student."""
        safe_limit = max(1, min(100, limit))
        query = self._student_filter(student_id, college_id)
        if evidence_status is not None:
            query["evidence_status"] = evidence_status
        if self._db is not None:
            cursor = (
                self._db["speaker_sessions"].find(query, {"_id": 0}).sort("created_at", DESCENDING)
            )
            return await cursor.to_list(length=safe_limit)

        self._require_in_memory_allowed()
        matching = [
            deepcopy(item)
            for item in self._memory_sessions
            if all(item.get(key) == val for key, val in query.items())
        ]
        matching.sort(key=lambda item: str(item.get("created_at", "")), reverse=True)
        return matching[:safe_limit]

    async def save_passport_record(
        self,
        passport_id: str,
        student_id: str,
        issuer_credential: str,
        fluency_tier: str,
        streak_count: int,
        appreciation_points: int,
        public_presentation_token: str = "",
        circle_badges: list[str] | None = None,
        *,
        college_id: str = DEFAULT_INDEPENDENT_COLLEGE_ID,
    ) -> dict[str, Any]:
        """Persist an immutable server-side SD-JWT passport record (full token stays sealed)."""
        now = datetime.now(UTC).isoformat()
        document: dict[str, Any] = {
            "passport_id": passport_id,
            "student_id": student_id,
            "college_id": college_id,
            "issuer_credential": issuer_credential,
            "public_presentation_token": public_presentation_token,
            "fluency_tier": fluency_tier,
            "streak_count": streak_count,
            "appreciation_points": appreciation_points,
            "circle_badges": list(circle_badges) if circle_badges is not None else [],
            "revoked_at": None,
            "created_at": now,
            "updated_at": now,
        }
        if self._db is not None:
            await self._db["growth_passports"].insert_one(dict(document))
            return document

        self._require_in_memory_allowed()
        self._memory_passports[passport_id] = deepcopy(document)
        return document

    async def get_passport_record(
        self,
        passport_id: str,
        *,
        student_id: str | None = None,
        college_id: str | None = None,
        active_only: bool = False,
    ) -> dict[str, Any] | None:
        """Fetch stored passport record scoped by optional student_id, college_id & active flag."""
        query: dict[str, Any] = {"passport_id": passport_id}
        if student_id is not None:
            query["student_id"] = student_id
        if college_id is not None:
            query["college_id"] = college_id
        if active_only:
            query["revoked_at"] = None

        if self._db is not None:
            found = await self._db["growth_passports"].find_one(query, {"_id": 0})
            return dict(found) if found is not None else None

        self._require_in_memory_allowed()
        found = self._memory_passports.get(passport_id)
        if found is None:
            return None
        if student_id is not None and found.get("student_id") != student_id:
            return None
        if college_id is not None and found.get("college_id") != college_id:
            return None
        if active_only and found.get("revoked_at") is not None:
            return None
        return deepcopy(found)

    async def revoke_passport_record(
        self,
        passport_id: str,
        *,
        student_id: str | None = None,
        college_id: str | None = None,
    ) -> dict[str, Any] | None:
        """Atomically mark a passport revoked within the authorized ownership or tenant scope."""
        now = datetime.now(UTC).isoformat()
        scope_query: dict[str, Any] = {"passport_id": passport_id}
        if student_id is not None:
            scope_query["student_id"] = student_id
        if college_id is not None:
            scope_query["college_id"] = college_id

        if self._db is not None:
            updated = await self._db["growth_passports"].find_one_and_update(
                {**scope_query, "revoked_at": None},
                {"$set": {"revoked_at": now, "updated_at": now}},
                projection={"_id": 0},
                return_document=ReturnDocument.AFTER,
            )
            if updated is not None:
                return dict(updated)
            # Idempotently return already-revoked record ONLY if inside caller's scope
            existing = await self._db["growth_passports"].find_one(scope_query, {"_id": 0})
            return dict(existing) if existing is not None else None

        self._require_in_memory_allowed()
        found = self._memory_passports.get(passport_id)
        if found is None:
            return None
        if student_id is not None and found.get("student_id") != student_id:
            return None
        if college_id is not None and found.get("college_id") != college_id:
            return None
        if found.get("revoked_at") is None:
            found["revoked_at"] = now
            found["updated_at"] = now
        return deepcopy(found)

    async def create_user(
        self,
        *,
        user_id: str,
        email: str,
        display_alias: str,
        password_hash: str,
        role: str,
        college_id: str | None = None,
        student_id: str | None = None,
    ) -> dict[str, Any]:
        """Persist a new authenticated account with normalized unique email."""
        normalized_email = email.strip().lower()
        now = datetime.now(UTC).isoformat()
        document: dict[str, Any] = {
            "user_id": user_id,
            "email": normalized_email,
            "display_alias": display_alias.strip(),
            "password_hash": password_hash,
            "role": role,
            "college_id": college_id,
            "student_id": student_id,
            "status": "active",
            "created_at": now,
            "updated_at": now,
        }
        if self._db is not None:
            try:
                await self._db["users"].insert_one(dict(document))
            except DuplicateKeyError as exc:
                raise UserAlreadyExistsError("An account with this email already exists.") from exc
            return deepcopy(document)

        self._require_in_memory_allowed()
        if any(existing["email"] == normalized_email for existing in self._memory_users.values()):
            raise UserAlreadyExistsError("An account with this email already exists.")
        if user_id in self._memory_users:
            raise UserAlreadyExistsError("Duplicate user identifier.")
        self._memory_users[user_id] = deepcopy(document)
        return deepcopy(document)

    async def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        """Fetch an internal user record by normalized lowercase email."""
        normalized_email = email.strip().lower()
        if self._db is not None:
            found = await self._db["users"].find_one({"email": normalized_email}, {"_id": 0})
            return dict(found) if found is not None else None

        self._require_in_memory_allowed()
        for existing in self._memory_users.values():
            if existing["email"] == normalized_email:
                return deepcopy(existing)
        return None

    async def get_user_by_id(self, user_id: str) -> dict[str, Any] | None:
        """Fetch an internal user record by user_id."""
        if self._db is not None:
            found = await self._db["users"].find_one({"user_id": user_id}, {"_id": 0})
            return dict(found) if found is not None else None

        self._require_in_memory_allowed()
        found = self._memory_users.get(user_id)
        return deepcopy(found) if found is not None else None

    async def update_user_password_hash(self, user_id: str, password_hash: str) -> None:
        """Atomically upgrade a user's stored Argon2id hash when parameters change."""
        now = datetime.now(UTC).isoformat()
        if self._db is not None:
            await self._db["users"].find_one_and_update(
                {"user_id": user_id},
                {"$set": {"password_hash": password_hash, "updated_at": now}},
                projection={"_id": 0, "user_id": 1},
                return_document=ReturnDocument.AFTER,
            )
            return

        self._require_in_memory_allowed()
        existing = self._memory_users.get(user_id)
        if existing is not None:
            existing["password_hash"] = password_hash
            existing["updated_at"] = now

    async def delete_user_by_id(self, user_id: str) -> None:
        """Delete a user record (used strictly for transactional rollback on registration)."""
        if self._db is not None:
            await self._db["users"].delete_one({"user_id": user_id})
            return

        self._require_in_memory_allowed()
        self._memory_users.pop(user_id, None)

    async def create_auth_session(
        self,
        *,
        session_id: str,
        token_hash: str,
        csrf_token_hash: str,
        user_id: str,
        role: str,
        college_id: str | None,
        student_id: str | None,
        expires_at: datetime,
    ) -> dict[str, Any]:
        """Persist a server-side session storing ONLY keyed hashes (never raw tokens)."""
        now = datetime.now(UTC)
        expires_utc = expires_at.astimezone(UTC)
        document: dict[str, Any] = {
            "session_id": session_id,
            "token_hash": token_hash,
            "csrf_token_hash": csrf_token_hash,
            "user_id": user_id,
            "role": role,
            "college_id": college_id,
            "student_id": student_id,
            "created_at": now,
            "expires_at": expires_utc,
            "revoked_at": None,
        }
        if self._db is not None:
            await self._db["sessions"].insert_one(dict(document))
            return deepcopy(document)

        self._require_in_memory_allowed()
        self._memory_auth_sessions[token_hash] = deepcopy(document)
        return deepcopy(document)

    async def get_active_auth_session_by_token_hash(
        self,
        token_hash: str,
    ) -> dict[str, Any] | None:
        """Return a session ONLY if it exists, is not revoked, and has not expired."""
        now = datetime.now(UTC)
        if self._db is not None:
            found = await self._db["sessions"].find_one(
                {
                    "token_hash": token_hash,
                    "revoked_at": None,
                },
                {"_id": 0},
            )
            if found is None:
                return None
            expires_at = found.get("expires_at")
            if isinstance(expires_at, datetime):
                expires_utc = (
                    expires_at.replace(tzinfo=UTC)
                    if expires_at.tzinfo is None
                    else expires_at.astimezone(UTC)
                )
                if expires_utc <= now:
                    return None
            else:
                return None
            return dict(found)

        self._require_in_memory_allowed()
        found = self._memory_auth_sessions.get(token_hash)
        if found is None or found.get("revoked_at") is not None:
            return None
        expires_at = found.get("expires_at")
        if not isinstance(expires_at, datetime) or expires_at.astimezone(UTC) <= now:
            return None
        return deepcopy(found)

    async def revoke_auth_session_by_token_hash(self, token_hash: str) -> bool:
        """Atomically mark a single server-side session as revoked."""
        now = datetime.now(UTC)
        if self._db is not None:
            updated = await self._db["sessions"].find_one_and_update(
                {"token_hash": token_hash, "revoked_at": None},
                {"$set": {"revoked_at": now}},
                projection={"_id": 0, "session_id": 1},
                return_document=ReturnDocument.AFTER,
            )
            return updated is not None

        self._require_in_memory_allowed()
        found = self._memory_auth_sessions.get(token_hash)
        if found is None or found.get("revoked_at") is not None:
            return False
        found["revoked_at"] = now
        return True

    async def revoke_all_user_sessions(self, user_id: str) -> int:
        """Revoke all active sessions belonging to a user across all devices."""
        now = datetime.now(UTC)
        if self._db is not None:
            result = await self._db["sessions"].update_many(
                {"user_id": user_id, "revoked_at": None},
                {"$set": {"revoked_at": now}},
            )
            return int(result.modified_count)

        self._require_in_memory_allowed()
        revoked_count = 0
        for session_doc in self._memory_auth_sessions.values():
            if session_doc.get("user_id") == user_id and session_doc.get("revoked_at") is None:
                session_doc["revoked_at"] = now
                revoked_count += 1
        return revoked_count

    def clear_memory(self) -> None:
        """Reset in-memory state between isolated test runs."""
        self._memory_colleges.clear()
        self._memory_students.clear()
        self._memory_passports.clear()
        self._memory_sessions.clear()
        self._memory_activities.clear()
        self._memory_achievements.clear()
        self._memory_users.clear()
        self._memory_auth_sessions.clear()


mongo_manager = MongoManager()
