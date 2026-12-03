"""End-to-end persistence and Pause-on-Loss streak edge-case tests."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

import pytest
from httpx import AsyncClient
from pymongo import DESCENDING
from pymongo.errors import DuplicateKeyError

from app.db.mongodb import MongoManager, mongo_manager


class _FakeMotorCursor:
    """Async cursor double supporting sort() and to_list()."""

    def __init__(self, docs: list[dict[str, Any]]) -> None:
        self._docs = [deepcopy(doc) for doc in docs]

    def sort(self, field: str, direction: int = 1) -> _FakeMotorCursor:
        self._docs.sort(key=lambda doc: str(doc.get(field, "")), reverse=(direction == DESCENDING))
        return self

    async def to_list(self, length: int = 100) -> list[dict[str, Any]]:
        return deepcopy(self._docs[:length])


class _FakeMotorCollection:
    """Async Motor collection double verifying exact atomic MongoDB update & index contracts."""

    def __init__(self) -> None:
        self.docs: list[dict[str, Any]] = []
        self.indexes: list[dict[str, Any]] = []
        self.update_history: list[dict[str, Any] | list[dict[str, Any]]] = []

    async def create_index(self, keys: Any, **kwargs: Any) -> str:
        name = str(kwargs.get("name", keys))
        self.indexes.append({"keys": keys, "kwargs": kwargs, "name": name})
        return name

    async def find_one(
        self,
        query: dict[str, Any],
        _projection: dict[str, int] | None = None,
    ) -> dict[str, Any] | None:
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                return deepcopy(doc)
        return None

    def find(
        self,
        query: dict[str, Any],
        _projection: dict[str, int] | None = None,
    ) -> _FakeMotorCursor:
        matching = [doc for doc in self.docs if all(doc.get(k) == v for k, v in query.items())]
        return _FakeMotorCursor(matching)

    async def insert_one(self, doc: dict[str, Any]) -> None:
        for unique_field in (
            "student_id",
            "passport_id",
            "session_id",
            "user_id",
            "email",
            "token_hash",
        ):
            if unique_field in doc and any(
                existing.get(unique_field) == doc[unique_field] for existing in self.docs
            ):
                raise DuplicateKeyError(f"Duplicate value for {unique_field}")
        self.docs.append(deepcopy(doc))

    async def delete_one(self, query: dict[str, Any]) -> None:
        for idx, doc in enumerate(self.docs):
            if all(doc.get(k) == v for k, v in query.items()):
                self.docs.pop(idx)
                return

    async def update_many(
        self,
        query: dict[str, Any],
        update: dict[str, Any],
    ) -> Any:
        modified = 0
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                for field_name, value in update.get("$set", {}).items():
                    doc[field_name] = deepcopy(value)
                modified += 1
        return type("_UpdateResult", (), {"modified_count": modified})()

    @staticmethod
    def _eval_expr(doc: dict[str, Any], expr: Any) -> Any:
        if isinstance(expr, str) and expr.startswith("$"):
            return doc.get(expr[1:])
        if not isinstance(expr, dict):
            return deepcopy(expr)
        if "$add" in expr:
            vals = [_FakeMotorCollection._eval_expr(doc, item) for item in expr["$add"]]
            return sum(int(v) for v in vals)
        if "$ifNull" in expr:
            val, fallback = expr["$ifNull"]
            evaluated = _FakeMotorCollection._eval_expr(doc, val)
            return evaluated if evaluated is not None else deepcopy(fallback)
        if "$filter" in expr:
            spec = expr["$filter"]
            items = _FakeMotorCollection._eval_expr(doc, spec["input"])
            ne_target = spec["cond"]["$ne"][1]
            return [item for item in items if item != ne_target]
        if "$concatArrays" in expr:
            combined: list[Any] = []
            for part in expr["$concatArrays"]:
                part_val = _FakeMotorCollection._eval_expr(doc, part)
                combined.extend(part_val if isinstance(part_val, list) else [part_val])
            return combined
        if "$slice" in expr:
            arr_expr, limit = expr["$slice"]
            arr_val = _FakeMotorCollection._eval_expr(doc, arr_expr)
            return list(arr_val)[: int(limit)]
        if "$switch" in expr:
            spec = expr["$switch"]
            for branch in spec["branches"]:
                cond = branch["case"]
                if "$gte" in cond:
                    lhs = int(_FakeMotorCollection._eval_expr(doc, cond["$gte"][0]))
                    rhs = int(_FakeMotorCollection._eval_expr(doc, cond["$gte"][1]))
                    if lhs >= rhs:
                        return branch["then"]
            return spec["default"]
        return deepcopy(expr)

    async def find_one_and_update(
        self,
        query: dict[str, Any],
        update: dict[str, Any] | list[dict[str, Any]],
        projection: dict[str, int] | None = None,
        return_document: Any = None,
    ) -> dict[str, Any] | None:
        _ = (projection, return_document)
        self.update_history.append(deepcopy(update))
        existing = next(
            (doc for doc in self.docs if all(doc.get(k) == v for k, v in query.items())),
            None,
        )
        if existing is None:
            return None

        if isinstance(update, list):
            for stage in update:
                for field_name, expr in stage.get("$set", {}).items():
                    existing[field_name] = self._eval_expr(existing, expr)
        else:
            for field_name, value in update.get("$set", {}).items():
                existing[field_name] = deepcopy(value)
            for field_name, delta in update.get("$inc", {}).items():
                existing[field_name] = int(existing.get(field_name, 0)) + int(delta)
            for field_name, value in update.get("$addToSet", {}).items():
                arr = list(existing.get(field_name, []))
                if value not in arr:
                    arr.append(value)
                existing[field_name] = arr
            for field_name, value in update.get("$pull", {}).items():
                arr = list(existing.get(field_name, []))
                existing[field_name] = [item for item in arr if item != value]

        return deepcopy(existing)


class _FakeMotorAdmin:
    def __init__(self, *, should_fail: bool = False) -> None:
        self.should_fail = should_fail
        self.ping_count = 0

    async def command(self, cmd: str) -> dict[str, Any]:
        if cmd == "ping":
            self.ping_count += 1
            if self.should_fail:
                raise ConnectionError("Simulated MongoDB ping timeout")
            return {"ok": 1}
        raise ValueError(f"Unsupported admin command: {cmd}")


class _FakeMotorDatabase:
    def __init__(self) -> None:
        self.collections: dict[str, _FakeMotorCollection] = {}

    def __getitem__(self, name: str) -> _FakeMotorCollection:
        if name not in self.collections:
            self.collections[name] = _FakeMotorCollection()
        return self.collections[name]


class _FakeMotorClient:
    def __init__(self, *, fail_ping: bool = False) -> None:
        self.admin = _FakeMotorAdmin(should_fail=fail_ping)
        self.databases: dict[str, _FakeMotorDatabase] = {}
        self.closed = False

    def __getitem__(self, db_name: str) -> _FakeMotorDatabase:
        if db_name not in self.databases:
            self.databases[db_name] = _FakeMotorDatabase()
        return self.databases[db_name]

    def close(self) -> None:
        self.closed = True


@pytest.mark.asyncio
async def test_pause_on_loss_streak_edge_cases(async_client: AsyncClient) -> None:
    """Clean student starts at 0/Warmup; win increments; loss pauses; next win resumes."""
    student_id = "stu_streak_audit"
    await mongo_manager.create_student_profile(student_id=student_id, display_alias="Meera P.")

    initial = (await async_client.get(f"/api/v1/students/{student_id}/state")).json()
    assert initial["display_alias"] == "Meera P."
    assert initial["streak_count"] == 0
    assert initial["streak_paused"] is False
    assert initial["rank_tier"] == "Warmup"
    assert initial["fluency_tier"] == "Foundations"
    assert initial["joined_circles"] == []
    assert initial["appreciation_points"] == 0

    # 1. Win increments streak and points
    after_win = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "win"})
    ).json()
    assert after_win["streak_count"] == 1
    assert after_win["streak_paused"] is False
    assert after_win["rank_tier"] == "Warmup"
    assert after_win["appreciation_points"] == 35

    # 2. Loss pauses streak WITHOUT resetting count or rank
    after_loss = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "loss"})
    ).json()
    assert after_loss["streak_count"] == 1
    assert after_loss["streak_paused"] is True
    assert after_loss["rank_tier"] == "Warmup"
    assert after_loss["appreciation_points"] == 35

    # 3. Back-to-back losses stay idempotently paused at 1
    after_second_loss = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "loss"})
    ).json()
    assert after_second_loss["streak_count"] == 1
    assert after_second_loss["streak_paused"] is True
    assert after_second_loss["rank_tier"] == "Warmup"

    # 4. Subsequent win resumes cleanly from paused level (1 -> 2) and clears paused flag
    after_resume = (
        await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "win"})
    ).json()
    assert after_resume["streak_count"] == 2
    assert after_resume["streak_paused"] is False
    assert after_resume["rank_tier"] == "Warmup"
    assert after_resume["appreciation_points"] == 70

    # 5. Re-reading persisted state proves changes live in backend store
    reloaded = (await async_client.get(f"/api/v1/students/{student_id}/state")).json()
    assert reloaded["streak_count"] == 2
    assert reloaded["streak_paused"] is False


@pytest.mark.asyncio
async def test_pause_on_loss_preserves_sovereign_rank_boundary(async_client: AsyncClient) -> None:
    """Crossing into Sovereign rank (>=60) and losing holds both 60-day count and Sovereign rank."""
    student_id = "stu_rank_boundary"
    await mongo_manager.create_student_profile(student_id=student_id, display_alias="Arjun V.")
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
    await mongo_manager.create_student_profile(
        student_id=student_id,
        display_alias="Diya S.",
        private_email="diya.s@college.edu",
    )

    # Step 1: Join Startup Launchpad circle
    circle_resp = await async_client.post(
        f"/api/v1/students/{student_id}/circles",
        json={"circle_id": "startup-launchpad", "action": "join"},
    )
    assert circle_resp.status_code == 200
    assert circle_resp.json()["joined_circles"] == ["startup-launchpad"]

    # Step 2: Complete 30s AI Speaker Booth SSE run
    sse_resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "student_id": student_id,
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
    assert sessions[0]["session_id"].startswith("ses_")
    assert sessions[0]["confidence_tier"] == "Keynote"

    # Step 3: Win -> Loss (pause) -> Win streak transitions (0 -> 1 -> paused 1 -> 2)
    await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "win"})
    await async_client.post(f"/api/v1/students/{student_id}/streak", json={"outcome": "loss"})
    streak_resp = await async_client.post(
        f"/api/v1/students/{student_id}/streak",
        json={"outcome": "win"},
    )
    assert streak_resp.json()["streak_count"] == 2

    # Step 4: Mint ES256 SD-JWT Passport from persisted student vault
    mint_resp = await async_client.post(f"/api/v1/students/{student_id}/passport/mint")
    assert mint_resp.status_code == 201
    minted = mint_resp.json()
    assert minted["streak_count"] == 2
    assert minted["circle_badges"] == ["Startup Launchpad"]

    # Confirm server stored full SD-JWT credential in growth_passports collection
    stored_passport = await mongo_manager.get_passport_record(minted["passport_id"])
    assert stored_passport is not None
    assert stored_passport["student_id"] == student_id
    assert stored_passport["streak_count"] == 2

    # Step 5: Company verifies public presentation token
    verify_resp = await async_client.post(
        "/api/v1/passport/verify",
        json={"presentation_token": minted["public_presentation_token"]},
    )
    assert verify_resp.status_code == 200
    verified = verify_resp.json()
    assert verified["verified"] is True
    assert verified["display_alias"] == "Diya S."
    assert verified["disclosed_claims"]["streak_count"] == 2
    assert verified["disclosed_claims"]["fluency_tier"] == "Keynote"
    assert verified["disclosed_claims"]["circle_badges"] == ["Startup Launchpad"]
    assert "private_demerit_points" not in verified["disclosed_claims"]


@pytest.mark.asyncio
async def test_motor_database_collection_contract_and_atomic_updates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify MongoManager pings on connect, builds indexes, and uses atomic field-level updates."""
    fake_client = _FakeMotorClient()
    manager = MongoManager()
    monkeypatch.setattr(manager, "_create_client", lambda _uri: fake_client)

    await manager.connect(
        mongodb_uri="mongodb://localhost:27017",
        db_name="interactup_test",
        environment="production",
        allow_in_memory_fallback=False,
    )

    assert fake_client.admin.ping_count == 1
    assert manager.is_connected is True
    assert manager.storage_backend == "mongodb-motor"
    assert await manager.ping() is True

    fake_db = fake_client["interactup_test"]
    # Verify all required indexes were registered across all 3 collections
    student_idx_names = {idx["name"] for idx in fake_db["student_profiles"].indexes}
    session_idx_names = {idx["name"] for idx in fake_db["speaker_sessions"].indexes}
    passport_idx_names = {idx["name"] for idx in fake_db["growth_passports"].indexes}
    assert {
        "uq_student_profiles_student_id",
        "idx_student_profiles_college_student",
    }.issubset(student_idx_names)
    assert {
        "uq_speaker_sessions_session_id",
        "idx_speaker_sessions_student_created",
        "idx_speaker_sessions_college_student_created",
    }.issubset(session_idx_names)
    assert {
        "uq_growth_passports_passport_id",
        "idx_growth_passports_student_created",
        "idx_growth_passports_college_student_created",
    }.issubset(passport_idx_names)

    await manager.create_student_profile(
        student_id="stu_motor_1",
        display_alias="Nikhil G.",
        private_email="nikhil@college.edu",
    )
    await manager.update_student_circle("stu_motor_1", "mind-nutrients", "join")
    await manager.record_streak_outcome("stu_motor_1", "win")
    await manager.record_streak_outcome("stu_motor_1", "loss")
    await manager.record_earned_badge("stu_motor_1", "Speaker Booth · Keynote (100% Clarity)")
    session = await manager.record_speaker_session(
        student_id="stu_motor_1",
        topic="Motor contract check",
        wpm=140.0,
        filler_count=0,
        clarity_score=100,
        confidence_score=98,
        confidence_tier="Keynote",
        latency_ms=14.2,
    )
    assert session["session_id"].startswith("ses_")

    sample_pub_presentation = "~".join(["jwt", "pub", ""])
    await manager.save_passport_record(
        passport_id="gp_motor_test",
        student_id="stu_motor_1",
        issuer_credential="jwt~disc~",
        public_presentation_token=sample_pub_presentation,
        fluency_tier="Keynote",
        streak_count=1,
        appreciation_points=133,
        circle_badges=["Mind Nutrients"],
    )

    student_doc = await fake_db["student_profiles"].find_one({"student_id": "stu_motor_1"})
    assert student_doc is not None
    assert student_doc["streak_count"] == 1
    assert student_doc["streak_paused"] is True
    assert student_doc["appreciation_points"] == 133  # 35 (win) + 98 (speaker session)
    assert student_doc["completed_sessions"] == 1
    assert student_doc["joined_circles"] == ["mind-nutrients"]
    assert student_doc["earned_badges"] == ["Speaker Booth · Keynote (100% Clarity)"]
    assert student_doc["private_demerit_points"] == 0
    assert len(fake_db["speaker_sessions"].docs) == 1

    # Verify ZERO whole-document $set overwrites occurred in update history
    for update_spec in fake_db["student_profiles"].update_history:
        if isinstance(update_spec, dict) and "$set" in update_spec:
            set_keys = set(update_spec["$set"].keys())
            assert "student_id" not in set_keys
            assert "private_demerit_points" not in set_keys
            assert "private_email" not in set_keys

    sessions = await manager.list_speaker_sessions("stu_motor_1")
    assert len(sessions) == 1
    passport_doc = await manager.get_passport_record("gp_motor_test")
    assert passport_doc is not None
    assert passport_doc["streak_count"] == 1


@pytest.mark.asyncio
async def test_speaker_booth_earned_badge_persists_across_streak_updates_and_remints(
    async_client: AsyncClient,
) -> None:
    """Regression: re-minting after Win/Pause preserves Speaker Booth and circle badges."""
    student_id = "stu_badge_remint"
    await mongo_manager.create_student_profile(
        student_id=student_id,
        display_alias="Tara K.",
        private_email="tara@college.edu",
    )

    # 1. Join two circles explicitly (clean student starts with [])
    join_fluency = await async_client.post(
        f"/api/v1/students/{student_id}/circles",
        json={"circle_id": "fluency-debates", "action": "join"},
    )
    assert join_fluency.status_code == 200
    join_launchpad = await async_client.post(
        f"/api/v1/students/{student_id}/circles",
        json={"circle_id": "startup-launchpad", "action": "join"},
    )
    assert join_launchpad.status_code == 200

    # 2. Mint a Speaker Booth achievement badge
    booth_mint = await async_client.post(
        "/api/v1/speaker-booth/mint-badge",
        json={
            "student_id": student_id,
            "fluency_tier": "Articulate",
            "clarity_score": 64,
            "confidence_score": 72,
            "wpm": 133.8,
            "streak_count": 0,
            "appreciation_points": 0,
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
    assert verified_claims["streak_count"] == 1
    assert expected_badge in verified_claims["circle_badges"]
    assert "Startup Launchpad" in verified_claims["circle_badges"]
    assert "private_demerit_points" not in verified_claims
