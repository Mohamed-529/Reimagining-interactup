"""End-to-end persistence and Pause-on-Loss streak edge-case tests."""

from __future__ import annotations

from typing import Any

import pytest
from httpx import AsyncClient

from app.db.mongodb import MongoManager, mongo_manager


class _FakeMotorCollection:
    """Async Motor collection double verifying exact MongoDB query & update contracts."""

    def __init__(self) -> None:
        self.docs: list[dict[str, Any]] = []
        self.indexes: list[str] = []

    async def create_index(self, field: str, **_kwargs: Any) -> str:
        self.indexes.append(field)
        return field

    async def find_one(
        self,
        query: dict[str, Any],
        _projection: dict[str, int] | None = None,
    ) -> dict[str, Any] | None:
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                return dict(doc)
        return None

    async def update_one(
        self,
        query: dict[str, Any],
        update: dict[str, Any],
        upsert: bool = False,
    ) -> None:
        existing = next(
            (doc for doc in self.docs if all(doc.get(k) == v for k, v in query.items())),
            None,
        )
        if existing is not None:
            if "$set" in update:
                existing.update(update["$set"])
        elif upsert:
            new_doc = dict(query)
            if "$setOnInsert" in update:
                new_doc.update(update["$setOnInsert"])
            if "$set" in update:
                new_doc.update(update["$set"])
            self.docs.append(new_doc)

    async def insert_one(self, doc: dict[str, Any]) -> None:
        self.docs.append(dict(doc))


class _FakeMotorDatabase:
    def __init__(self) -> None:
        self.collections: dict[str, _FakeMotorCollection] = {}

    def __getitem__(self, name: str) -> _FakeMotorCollection:
        if name not in self.collections:
            self.collections[name] = _FakeMotorCollection()
        return self.collections[name]


@pytest.mark.asyncio
async def test_pause_on_loss_streak_edge_cases(async_client: AsyncClient) -> None:
    """Winning increments streak; losing pauses without resetting rank; next win resumes."""
    student_id = "stu_streak_audit"

    initial = (await async_client.get(f"/api/v1/students/{student_id}/state")).json()
    assert initial["streak_count"] == 42
    assert initial["streak_paused"] is False
    assert initial["rank_tier"] == "Keynote"
    initial_points = initial["appreciation_points"]

    # 1. Win increments streak and points
    after_win = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "win"})
    ).json()
    assert after_win["streak_count"] == 43
    assert after_win["streak_paused"] is False
    assert after_win["rank_tier"] == "Keynote"
    assert after_win["appreciation_points"] == initial_points + 35

    # 2. Loss pauses streak WITHOUT resetting count or rank
    after_loss = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "loss"})
    ).json()
    assert after_loss["streak_count"] == 43
    assert after_loss["streak_paused"] is True
    assert after_loss["rank_tier"] == "Keynote"
    assert after_loss["appreciation_points"] == initial_points + 35

    # 3. Back-to-back losses stay idempotently paused at 43
    after_second_loss = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "loss"})
    ).json()
    assert after_second_loss["streak_count"] == 43
    assert after_second_loss["streak_paused"] is True
    assert after_second_loss["rank_tier"] == "Keynote"

    # 4. Subsequent win resumes cleanly from paused level (43 -> 44) and clears paused flag
    after_resume = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "win"})
    ).json()
    assert after_resume["streak_count"] == 44
    assert after_resume["streak_paused"] is False
    assert after_resume["rank_tier"] == "Keynote"
    assert after_resume["appreciation_points"] == initial_points + 70

    # 5. Re-reading persisted state proves changes live in backend store
    reloaded = (await async_client.get(f"/api/v1/students/{student_id}/state")).json()
    assert reloaded["streak_count"] == 44
    assert reloaded["streak_paused"] is False


@pytest.mark.asyncio
async def test_pause_on_loss_preserves_sovereign_rank_boundary(async_client: AsyncClient) -> None:
    """Crossing into Sovereign rank (>=60) and losing holds both 60-day count and Sovereign rank."""
    student_id = "stu_rank_boundary"
    await mongo_manager.get_or_create_student_vault(student_id)
    mongo_manager._memory_students[student_id]["streak_count"] = 59
    mongo_manager._memory_students[student_id]["rank_tier"] = "Keynote"

    promoted = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "win"})
    ).json()
    assert promoted["streak_count"] == 60
    assert promoted["rank_tier"] == "Sovereign"

    after_loss = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "loss"})
    ).json()
    assert after_loss["streak_count"] == 60
    assert after_loss["streak_paused"] is True
    assert after_loss["rank_tier"] == "Sovereign"


@pytest.mark.asyncio
async def test_full_student_to_company_persisted_journey(async_client: AsyncClient) -> None:
    """Verify full persisted journey: Join Circle -> Speaker SSE -> Streak -> Mint -> Verify."""
    student_id = "stu_e2e_journey"

    # Step 1: Join Startup Launchpad circle
    circle_resp = await async_client.post(
        f"/api/v1/students/{student_id}/circles",
        json={"circle_id": "startup-launchpad", "action": "join"},
    )
    assert circle_resp.status_code == 200
    assert "startup-launchpad" in circle_resp.json()["joined_circles"]

    # Step 2: Complete 30s AI Speaker Booth SSE run
    sse_resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "student_id": student_id,
            "display_alias": "Ananya K.",
            "topic": "Pitch InteractUp in 30 seconds",
            "transcript": (
                "InteractUp transforms thirty seconds of impromptu speaking into verifiable "
                "fluency credentials while shielding private coaching logs with cryptography "
                "so every student builds real stage presence safely."
            ),
            "duration_seconds": 11.0,
        },
    )
    assert sse_resp.status_code == 200
    sessions = await mongo_manager.list_speaker_sessions(student_id)
    assert len(sessions) == 1
    assert sessions[0]["confidence_tier"] == "Keynote"

    # Step 3: Win -> Loss (pause) -> Win streak transitions
    await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "win"})
    await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "loss"})
    streak_resp = await async_client.post(
        f"/api/v1/students/{student_id}/streak",
        json={"outcome": "win"},
    )
    assert streak_resp.json()["streak_count"] == 44

    # Step 4: Mint ES256 SD-JWT Passport from persisted student vault
    mint_resp = await async_client.post(f"/api/v1/students/{student_id}/passport/mint")
    assert mint_resp.status_code == 201
    minted = mint_resp.json()
    assert minted["streak_count"] == 44
    assert "Startup Launchpad" in minted["circle_badges"]

    # Confirm server stored full SD-JWT credential in growth_passports collection
    stored_passport = await mongo_manager.get_passport_record(minted["passport_id"])
    assert stored_passport is not None
    assert stored_passport["student_id"] == student_id
    assert stored_passport["streak_count"] == 44

    # Step 5: Company verifies public presentation token
    verify_resp = await async_client.post(
        "/api/v1/passport/verify",
        json={"presentation_token": minted["public_presentation_token"]},
    )
    assert verify_resp.status_code == 200
    verified = verify_resp.json()
    assert verified["verified"] is True
    assert verified["disclosed_claims"]["streak_count"] == 44
    assert verified["disclosed_claims"]["fluency_tier"] == "Keynote"
    assert "Startup Launchpad" in verified["disclosed_claims"]["circle_badges"]
    assert "private_demerit_points" not in verified["disclosed_claims"]


@pytest.mark.asyncio
async def test_motor_database_collection_contract() -> None:
    """Verify MongoManager executes real Motor collection operations across all 3 collections."""
    manager = MongoManager()
    fake_db = _FakeMotorDatabase()
    manager._db = fake_db  # type: ignore[assignment]

    assert manager.is_connected is True
    assert manager.storage_backend == "mongodb-motor"

    await manager.update_student_circle("stu_motor_1", "mind-nutrients", "join")
    await manager.record_streak_outcome("stu_motor_1", "win")
    await manager.record_streak_outcome("stu_motor_1", "loss")
    await manager.record_speaker_session(
        student_id="stu_motor_1",
        display_alias="Ananya K.",
        topic="Motor contract check",
        wpm=140.0,
        filler_count=0,
        clarity_score=100,
        confidence_score=98,
        confidence_tier="Keynote",
        latency_ms=14.2,
    )
    sample_pub_presentation = "~".join(["jwt", "pub", ""])
    await manager.save_passport_record(
        passport_id="gp_motor_test",
        student_id="stu_motor_1",
        issuer_credential="jwt~disc~",
        public_presentation_token=sample_pub_presentation,
        fluency_tier="Keynote",
        streak_count=43,
        appreciation_points=1413,
        circle_badges=["Fluency Debates", "Mind Nutrients"],
    )

    student_doc = await fake_db["student_profiles"].find_one({"student_id": "stu_motor_1"})
    assert student_doc is not None
    assert student_doc["streak_count"] == 43
    assert student_doc["streak_paused"] is True
    assert "mind-nutrients" in student_doc["joined_circles"]
    assert len(fake_db["speaker_sessions"].docs) == 1
    passport_doc = await manager.get_passport_record("gp_motor_test")
    assert passport_doc is not None
    assert passport_doc["streak_count"] == 43


@pytest.mark.asyncio
async def test_speaker_booth_earned_badge_persists_across_streak_updates_and_remints(
    async_client: AsyncClient,
) -> None:
    """Regression: re-minting after Win/Pause preserves Speaker Booth and circle badges."""
    student_id = "stu_badge_remint"

    # 1. Join an additional circle
    join_resp = await async_client.post(
        f"/api/v1/students/{student_id}/circles",
        json={"circle_id": "startup-launchpad", "action": "join"},
    )
    assert join_resp.status_code == 200

    # 2. Mint a Speaker Booth achievement badge
    booth_mint = await async_client.post(
        "/api/v1/speaker-booth/mint-badge",
        json={
            "student_id": student_id,
            "display_alias": "Ananya K.",
            "fluency_tier": "Articulate",
            "clarity_score": 64,
            "confidence_score": 72,
            "wpm": 133.8,
            "streak_count": 42,
            "appreciation_points": 1280,
            "circle_badges": ["Fluency Debates", "Startup Launchpad"],
        },
    )
    assert booth_mint.status_code == 201
    expected_badge = "Speaker Booth · Articulate (64% Clarity)"
    assert expected_badge in booth_mint.json()["circle_badges"]

    # 3. Trigger Win Match and Pause on Loss streak mutations
    await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "win"})
    await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "loss"})

    # 4. Re-mint Growth Passport from student vault & verify as Company
    remint = await async_client.post(f"/api/v1/students/{student_id}/passport/mint")
    assert remint.status_code == 201
    reminted_badges = remint.json()["circle_badges"]
    assert expected_badge in reminted_badges
    assert "Fluency Debates" in reminted_badges
    assert "Startup Launchpad" in reminted_badges

    verify_resp = await async_client.post(
        "/api/v1/passport/verify",
        json={"presentation_token": remint.json()["public_presentation_token"]},
    )
    assert verify_resp.status_code == 200
    verified_claims = verify_resp.json()["disclosed_claims"]
    assert verified_claims["streak_count"] == 43
    assert expected_badge in verified_claims["circle_badges"]
    assert "Startup Launchpad" in verified_claims["circle_badges"]
    assert "private_demerit_points" not in verified_claims
