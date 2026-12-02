"""Motor async MongoDB connection manager and persistent student/passport/session store."""

from __future__ import annotations

from copy import deepcopy
from datetime import UTC, datetime
from typing import Any, Literal

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

RankTier = Literal["Warmup", "Fluent", "Keynote", "Sovereign"]

CIRCLE_ID_TO_BADGE: dict[str, str] = {
    "fluency-debates": "Fluency Debates",
    "wellness-circles": "Wellness Circles",
    "startup-launchpad": "Startup Launchpad",
    "mind-nutrients": "Mind Nutrients",
    "university-immersion": "University Immersion",
}

PUBLIC_STUDENT_FIELDS: tuple[str, ...] = (
    "student_id",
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


def compute_rank_tier(streak_count: int) -> RankTier:
    """Compute canonical Streak Ladder rank tier without demoting paused rungs."""
    if streak_count >= 60:
        return "Sovereign"
    if streak_count >= 30:
        return "Keynote"
    if streak_count >= 14:
        return "Fluent"
    return "Warmup"


def _default_student_document(student_id: str, display_alias: str = "Ananya K.") -> dict[str, Any]:
    now = datetime.now(UTC).isoformat()
    initial_streak = 42
    return {
        "student_id": student_id,
        "display_alias": display_alias,
        "joined_circles": ["fluency-debates"],
        "earned_badges": [],
        "fluency_tier": "Keynote",
        "streak_count": initial_streak,
        "streak_paused": False,
        "rank_tier": compute_rank_tier(initial_streak),
        "appreciation_points": 1280,
        "completed_sessions": 0,
        # Strictly private coaching/PII fields stored ONLY in server vault / MongoDB
        "private_demerit_points": 7,
        "private_demerit_notes": [
            "Confidential coaching note: missed Week 2 reflection",
            "Internal mentor flag: paced above 185 WPM during initial warmup",
        ],
        "private_email": f"{student_id}.private.pii@campus.edu",
        "updated_at": now,
    }


def strip_private_fields(document: dict[str, Any]) -> dict[str, Any]:
    """Return a strict public projection containing ZERO private demerit or PII fields."""
    return {key: deepcopy(document[key]) for key in PUBLIC_STUDENT_FIELDS if key in document}


class MongoManager:
    """Manages an async Motor client with contract-identical in-memory fallback for tests."""

    def __init__(self) -> None:
        self._client: AsyncIOMotorClient[dict[str, Any]] | None = None
        self._db: AsyncIOMotorDatabase[dict[str, Any]] | None = None
        self._memory_students: dict[str, dict[str, Any]] = {}
        self._memory_passports: dict[str, dict[str, Any]] = {}
        self._memory_sessions: list[dict[str, Any]] = []

    @property
    def is_connected(self) -> bool:
        return self._db is not None

    @property
    def storage_backend(self) -> str:
        return "mongodb-motor" if self._db is not None else "in-memory-fallback"

    async def connect(self, mongodb_uri: str, db_name: str) -> None:
        """Connect to MongoDB if a URI is configured and ensure indexes exist."""
        if not mongodb_uri.strip():
            self._client = None
            self._db = None
            return
        client: AsyncIOMotorClient[dict[str, Any]] = AsyncIOMotorClient(
            mongodb_uri,
            serverSelectionTimeoutMS=3000,
        )
        self._client = client
        self._db = client[db_name]
        await self._db["student_profiles"].create_index("student_id", unique=True)
        await self._db["growth_passports"].create_index("passport_id", unique=True)
        await self._db["speaker_sessions"].create_index("student_id")

    async def disconnect(self) -> None:
        """Close the Motor client cleanly on shutdown."""
        if self._client is not None:
            self._client.close()
        self._client = None
        self._db = None

    async def get_or_create_student_vault(
        self,
        student_id: str,
        display_alias: str = "Ananya K.",
    ) -> dict[str, Any]:
        """Fetch full internal student document (including private vault fields) for server use."""
        if self._db is not None:
            found = await self._db["student_profiles"].find_one(
                {"student_id": student_id},
                {"_id": 0},
            )
            if found is not None:
                return dict(found)
            seeded = _default_student_document(student_id=student_id, display_alias=display_alias)
            await self._db["student_profiles"].update_one(
                {"student_id": student_id},
                {"$setOnInsert": seeded},
                upsert=True,
            )
            return deepcopy(seeded)

        existing = self._memory_students.get(student_id)
        if existing is not None:
            return deepcopy(existing)
        seeded = _default_student_document(student_id=student_id, display_alias=display_alias)
        self._memory_students[student_id] = deepcopy(seeded)
        return deepcopy(seeded)

    async def get_student_public_state(
        self,
        student_id: str,
        display_alias: str = "Ananya K.",
    ) -> dict[str, Any]:
        """Return strictly sanitized student state (NEVER includes private demerits or PII)."""
        vault = await self.get_or_create_student_vault(
            student_id=student_id,
            display_alias=display_alias,
        )
        return strip_private_fields(vault)

    async def _persist_student_vault(self, document: dict[str, Any]) -> None:
        document["updated_at"] = datetime.now(UTC).isoformat()
        student_id = str(document["student_id"])
        if self._db is not None:
            await self._db["student_profiles"].update_one(
                {"student_id": student_id},
                {"$set": document},
                upsert=True,
            )
        else:
            self._memory_students[student_id] = deepcopy(document)

    async def update_student_circle(
        self,
        student_id: str,
        circle_id: str,
        action: Literal["join", "leave"],
    ) -> dict[str, Any]:
        """Persist circle membership changes and return sanitized public student state."""
        vault = await self.get_or_create_student_vault(student_id=student_id)
        circles: list[str] = list(vault.get("joined_circles", []))
        if action == "join" and circle_id not in circles:
            circles.append(circle_id)
        elif action == "leave" and circle_id in circles:
            circles.remove(circle_id)

        vault["joined_circles"] = circles
        await self._persist_student_vault(vault)
        return strip_private_fields(vault)

    async def record_earned_badge(
        self,
        student_id: str,
        badge_label: str,
        display_alias: str = "Ananya K.",
    ) -> list[str]:
        """Persist an earned Speaker Booth or achievement badge on the student profile."""
        vault = await self.get_or_create_student_vault(
            student_id=student_id,
            display_alias=display_alias,
        )
        existing: list[str] = list(vault.get("earned_badges", []))
        updated = list(dict.fromkeys([badge_label, *existing]))[:12]
        vault["earned_badges"] = updated
        await self._persist_student_vault(vault)
        return updated

    async def record_streak_outcome(
        self,
        student_id: str,
        outcome: Literal["win", "loss"],
    ) -> dict[str, Any]:
        """Persist Pause-on-Loss streak state transitions.

        - win: increments streak_count by 1, clears streak_paused, awards +35 points, updates rank.
        - loss: pauses streak without decrementing streak_count or demoting rank_tier.
        """
        vault = await self.get_or_create_student_vault(student_id=student_id)
        current_streak = int(vault["streak_count"])
        current_points = int(vault["appreciation_points"])

        if outcome == "win":
            next_streak = current_streak + 1
            vault["streak_count"] = next_streak
            vault["streak_paused"] = False
            vault["appreciation_points"] = current_points + 35
            vault["rank_tier"] = compute_rank_tier(next_streak)
        else:
            # Pause-on-Loss invariant: preserve streak_count and rank_tier verbatim
            vault["streak_paused"] = True

        await self._persist_student_vault(vault)
        return strip_private_fields(vault)

    async def record_speaker_session(
        self,
        student_id: str,
        display_alias: str,
        topic: str,
        wpm: float,
        filler_count: int,
        clarity_score: int,
        confidence_score: int,
        confidence_tier: str,
        latency_ms: float,
    ) -> dict[str, Any]:
        """Persist a completed 30s Speaker Booth SSE session and update student profile."""
        session_doc: dict[str, Any] = {
            "student_id": student_id,
            "topic": topic,
            "wpm": wpm,
            "filler_count": filler_count,
            "clarity_score": clarity_score,
            "confidence_score": confidence_score,
            "confidence_tier": confidence_tier,
            "latency_ms": latency_ms,
            "created_at": datetime.now(UTC).isoformat(),
        }
        if self._db is not None:
            await self._db["speaker_sessions"].insert_one(dict(session_doc))
        else:
            self._memory_sessions.append(deepcopy(session_doc))

        vault = await self.get_or_create_student_vault(
            student_id=student_id,
            display_alias=display_alias,
        )
        vault["fluency_tier"] = confidence_tier
        vault["completed_sessions"] = int(vault.get("completed_sessions", 0)) + 1
        vault["appreciation_points"] = int(vault["appreciation_points"]) + confidence_score
        await self._persist_student_vault(vault)
        return session_doc

    async def list_speaker_sessions(self, student_id: str) -> list[dict[str, Any]]:
        """Return persisted speaker booth sessions for a student."""
        if self._db is not None:
            cursor = self._db["speaker_sessions"].find({"student_id": student_id}, {"_id": 0})
            return await cursor.to_list(length=100)
        return [
            deepcopy(item) for item in self._memory_sessions if item.get("student_id") == student_id
        ]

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
    ) -> dict[str, Any]:
        """Persist server-side SD-JWT passport record (full credential stays in vault)."""
        document: dict[str, Any] = {
            "passport_id": passport_id,
            "student_id": student_id,
            "issuer_credential": issuer_credential,
            "public_presentation_token": public_presentation_token,
            "fluency_tier": fluency_tier,
            "streak_count": streak_count,
            "appreciation_points": appreciation_points,
            "circle_badges": list(circle_badges) if circle_badges is not None else [],
            "updated_at": datetime.now(UTC).isoformat(),
        }
        if self._db is not None:
            await self._db["growth_passports"].update_one(
                {"passport_id": passport_id},
                {"$set": document},
                upsert=True,
            )
        else:
            self._memory_passports[passport_id] = deepcopy(document)
        return document

    async def get_passport_record(self, passport_id: str) -> dict[str, Any] | None:
        """Fetch stored passport record by ID."""
        if self._db is not None:
            return await self._db["growth_passports"].find_one(
                {"passport_id": passport_id},
                {"_id": 0},
            )
        found = self._memory_passports.get(passport_id)
        return deepcopy(found) if found is not None else None

    def clear_memory(self) -> None:
        """Reset in-memory state between isolated test runs."""
        self._memory_students.clear()
        self._memory_passports.clear()
        self._memory_sessions.clear()


mongo_manager = MongoManager()
