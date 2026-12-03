"""End-to-end persistence and Pause-on-Loss streak edge-case tests."""

from __future__ import annotations

import json
from copy import deepcopy
from typing import Any

import pytest
from pymongo import DESCENDING
from pymongo.errors import DuplicateKeyError

from app.db.mongodb import DEFAULT_INDEPENDENT_COLLEGE_ID, MongoManager, mongo_manager
from tests.auth_helpers import (
    make_https_client,
    register_student_session,
    seed_role_session,
)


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
        for idx in self.indexes:
            if not idx["kwargs"].get("unique"):
                continue
            key_fields = [k for k, _ in idx["keys"]]
            if idx["kwargs"].get("sparse") and any(doc.get(k) is None for k in key_fields):
                continue
            incoming_tuple = tuple(doc.get(k) for k in key_fields)
            if any(
                tuple(existing.get(k) for k in key_fields) == incoming_tuple
                for existing in self.docs
            ):
                raise DuplicateKeyError(f"Duplicate value for index {idx['name']}")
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


def _extract_session_id_from_sse(raw_sse: str) -> str:
    for block in raw_sse.strip().split("\n\n"):
        if "event: final_summary" in block:
            for line in block.splitlines():
                if line.startswith("data:"):
                    parsed = json.loads(line.removeprefix("data:").strip())
                    return str(parsed["session_id"])
    raise AssertionError("Expected final_summary frame with session_id")


@pytest.mark.asyncio
async def test_pause_on_loss_streak_edge_cases() -> None:
    """Clean student starts at 0/Warmup; admin win increments; pause holds; next win resumes."""
    async with make_https_client() as student_client, make_https_client() as admin_client:
        col = await mongo_manager.create_college(
            college_id="col_streak_test",
            name="Streak College",
            slug="streak-college",
        )
        stu = await register_student_session(
            student_client,
            email="meera.p@streak.edu",
            display_alias="Meera P.",
            college_slug="streak-college",
        )
        admin = await seed_role_session(
            admin_client,
            role="college_admin",
            email="coach@streak.edu",
            display_alias="Coach Streak",
            college_id=col["college_id"],
        )
        student_id = stu["student_id"]

        initial = (await student_client.get("/api/v1/students/me/state")).json()
        assert initial["display_alias"] == "Meera P."
        assert initial["streak_count"] == 0
        assert initial["streak_paused"] is False
        assert initial["rank_tier"] == "Warmup"
        assert initial["fluency_tier"] == "Foundations"
        assert initial["joined_circles"] == []
        assert initial["appreciation_points"] == 0

        # 1. Admin adjudicates win -> increments streak & points
        after_win = (
            await admin_client.post(
                f"/api/v1/colleges/me/students/{student_id}/streak",
                json={"outcome": "win"},
                headers=admin["headers"],
            )
        ).json()
        assert after_win["streak_count"] == 1
        assert after_win["streak_paused"] is False
        assert after_win["rank_tier"] == "Warmup"
        assert after_win["appreciation_points"] == 35

        # 2. Student voluntarily pauses streak -> preserves streak_count & rank_tier
        after_loss = (
            await student_client.post(
                "/api/v1/students/me/streak/pause",
                headers=stu["headers"],
            )
        ).json()
        assert after_loss["streak_count"] == 1
        assert after_loss["streak_paused"] is True
        assert after_loss["rank_tier"] == "Warmup"
        assert after_loss["appreciation_points"] == 35

        # 3. Back-to-back pauses stay idempotently paused at 1
        after_second_loss = (
            await student_client.post(
                "/api/v1/students/me/streak/pause",
                headers=stu["headers"],
            )
        ).json()
        assert after_second_loss["streak_count"] == 1
        assert after_second_loss["streak_paused"] is True

        # 4. Subsequent adjudicated win resumes cleanly (1 -> 2) and clears paused flag
        after_resume = (
            await admin_client.post(
                f"/api/v1/colleges/me/students/{student_id}/streak",
                json={"outcome": "win"},
                headers=admin["headers"],
            )
        ).json()
        assert after_resume["streak_count"] == 2
        assert after_resume["streak_paused"] is False
        assert after_resume["appreciation_points"] == 70

        reloaded = (await student_client.get("/api/v1/students/me/state")).json()
        assert reloaded["streak_count"] == 2
        assert reloaded["streak_paused"] is False


@pytest.mark.asyncio
async def test_pause_on_loss_preserves_sovereign_rank_boundary() -> None:
    """Crossing into Sovereign rank (>=60) and pausing holds both 60-day count & Sovereign rank."""
    async with make_https_client() as student_client, make_https_client() as admin_client:
        col = await mongo_manager.create_college(
            college_id="col_rank_test",
            name="Rank College",
            slug="rank-college",
        )
        stu = await register_student_session(
            student_client,
            email="arjun.v@rank.edu",
            display_alias="Arjun V.",
            college_slug="rank-college",
        )
        admin = await seed_role_session(
            admin_client,
            role="college_admin",
            email="dean@rank.edu",
            display_alias="Dean Rank",
            college_id=col["college_id"],
        )
        student_id = stu["student_id"]
        mongo_manager._memory_students[student_id]["streak_count"] = 59
        mongo_manager._memory_students[student_id]["rank_tier"] = "Keynote"

        promoted = (
            await admin_client.post(
                f"/api/v1/colleges/me/students/{student_id}/streak",
                json={"outcome": "win"},
                headers=admin["headers"],
            )
        ).json()
        assert promoted["streak_count"] == 60
        assert promoted["rank_tier"] == "Sovereign"

        after_loss = (
            await student_client.post(
                "/api/v1/students/me/streak/pause",
                headers=stu["headers"],
            )
        ).json()
        assert after_loss["streak_count"] == 60
        assert after_loss["streak_paused"] is True
        assert after_loss["rank_tier"] == "Sovereign"


@pytest.mark.asyncio
async def test_full_student_to_company_persisted_journey() -> None:
    """Verify full authenticated journey: Circle -> Speaker SSE -> Pause -> Mint -> Verify."""
    async with make_https_client() as student_client, make_https_client() as verifier_client:
        stu = await register_student_session(
            student_client,
            email="diya.s@college.edu",
            display_alias="Diya S.",
        )
        student_id = stu["student_id"]

        # Step 1: Join Startup Launchpad circle
        circle_resp = await student_client.post(
            "/api/v1/students/me/circles",
            json={"circle_id": "startup-launchpad", "action": "join"},
            headers=stu["headers"],
        )
        assert circle_resp.status_code == 200
        assert circle_resp.json()["joined_circles"] == ["startup-launchpad"]

        # Step 2: Complete 30s AI Speaker Booth SSE run (qualifies for verified streak 0 -> 1)
        sse_resp = await student_client.post(
            "/api/v1/speaker-booth/analyze-stream",
            json={
                "topic": "Pitch InteractUp in 30 seconds",
                "transcript": (
                    "InteractUp transforms thirty seconds of impromptu speaking into verifiable "
                    "fluency credentials while shielding private coaching logs with cryptography "
                    "so every student builds real stage presence safely."
                ),
                "duration_seconds": 11.0,
            },
            headers=stu["headers"],
        )
        assert sse_resp.status_code == 200
        session_id = _extract_session_id_from_sse(sse_resp.text)
        sessions = await mongo_manager.list_speaker_sessions(student_id)
        assert len(sessions) == 1
        assert sessions[0]["session_id"] == session_id
        assert sessions[0]["confidence_tier"] == "Keynote"

        # Step 3: Pause on Loss holds streak at 1 without reset; second speech resumes 1 -> 2
        paused = (
            await student_client.post("/api/v1/students/me/streak/pause", headers=stu["headers"])
        ).json()
        assert paused["streak_count"] == 1
        assert paused["streak_paused"] is True

        sse_resp_two = await student_client.post(
            "/api/v1/speaker-booth/analyze-stream",
            json={
                "topic": "Follow-up rebuttal pitch",
                "transcript": (
                    "Structured impromptu speaking builds authentic confidence across campus "
                    "circles while zero-leak selective disclosure cryptography protects every "
                    "private coaching log from public hiring portals."
                ),
                "duration_seconds": 12.0,
            },
            headers=stu["headers"],
        )
        assert sse_resp_two.status_code == 200

        # Step 4: Mint ES256 SD-JWT Passport from persisted student vault
        mint_resp = await student_client.post(
            "/api/v1/students/me/passport/mint",
            headers=stu["headers"],
        )
        assert mint_resp.status_code == 201
        minted = mint_resp.json()
        assert minted["streak_count"] == 2
        assert "Startup Launchpad" in minted["circle_badges"]
        assert "First Verified Pitch" in minted["circle_badges"]

        # Confirm server stored full SD-JWT credential in growth_passports collection
        stored_passport = await mongo_manager.get_passport_record(minted["passport_id"])
        assert stored_passport is not None
        assert stored_passport["student_id"] == student_id
        assert stored_passport["college_id"] == DEFAULT_INDEPENDENT_COLLEGE_ID
        assert stored_passport["streak_count"] == 2

        # Step 5: Company verifies public presentation token
        verify_resp = await verifier_client.post(
            "/api/v1/passport/verify",
            json={"presentation_token": minted["public_presentation_token"]},
        )
        assert verify_resp.status_code == 200
        verified = verify_resp.json()
        assert verified["verified"] is True
        assert verified["display_alias"] == "Diya S."
        assert verified["disclosed_claims"]["streak_count"] == 2
        assert verified["disclosed_claims"]["fluency_tier"] == "Keynote"
        assert "Startup Launchpad" in verified["disclosed_claims"]["circle_badges"]
        assert "First Verified Pitch" in verified["disclosed_claims"]["circle_badges"]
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
    college_idx_names = {idx["name"] for idx in fake_db["colleges"].indexes}
    student_idx_names = {idx["name"] for idx in fake_db["student_profiles"].indexes}
    session_idx_names = {idx["name"] for idx in fake_db["speaker_sessions"].indexes}
    passport_idx_names = {idx["name"] for idx in fake_db["growth_passports"].indexes}
    assert {"uq_colleges_college_id", "uq_colleges_slug"}.issubset(college_idx_names)
    assert {
        "uq_student_profiles_student_id",
        "uq_student_profiles_college_student",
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
async def test_speaker_booth_earned_badge_persists_across_streak_updates_and_remints() -> None:
    """Regression: re-minting after Speaker Booth + Pause preserves all earned & circle badges."""
    async with make_https_client() as student_client, make_https_client() as verifier_client:
        stu = await register_student_session(
            student_client,
            email="tara.k@college.edu",
            display_alias="Tara K.",
        )

        # 1. Join two circles explicitly (clean student starts with [])
        assert (
            await student_client.post(
                "/api/v1/students/me/circles",
                json={"circle_id": "fluency-debates", "action": "join"},
                headers=stu["headers"],
            )
        ).status_code == 200
        assert (
            await student_client.post(
                "/api/v1/students/me/circles",
                json={"circle_id": "startup-launchpad", "action": "join"},
                headers=stu["headers"],
            )
        ).status_code == 200

        # 2. Complete a real Speaker Booth SSE session and mint badge by verified session_id
        sse_resp = await student_client.post(
            "/api/v1/speaker-booth/analyze-stream",
            json={
                "topic": "Startup Elevator Pitch",
                "transcript": (
                    "Um today we are basically solving campus stage fright by turning thirty "
                    "second pitches into live measurable speaking fluency so students practice "
                    "safely before interviews."
                ),
                "duration_seconds": 12.0,
            },
            headers=stu["headers"],
        )
        assert sse_resp.status_code == 200
        session_id = _extract_session_id_from_sse(sse_resp.text)

        booth_mint = await student_client.post(
            "/api/v1/speaker-booth/mint-badge",
            json={"session_id": session_id},
            headers=stu["headers"],
        )
        assert booth_mint.status_code == 201
        minted_badges = booth_mint.json()["circle_badges"]
        speaker_badges = [b for b in minted_badges if b.startswith("Speaker Booth")]
        assert len(speaker_badges) == 1
        expected_badge = speaker_badges[0]

        # 3. Trigger Pause on Loss
        await student_client.post("/api/v1/students/me/streak/pause", headers=stu["headers"])

        # 4. Re-mint Growth Passport from student vault & verify as Company
        remint = await student_client.post(
            "/api/v1/students/me/passport/mint",
            headers=stu["headers"],
        )
        assert remint.status_code == 201
        reminted_badges = remint.json()["circle_badges"]
        assert expected_badge in reminted_badges
        assert "Fluency Debates" in reminted_badges
        assert "Startup Launchpad" in reminted_badges

        verify_resp = await verifier_client.post(
            "/api/v1/passport/verify",
            json={"presentation_token": remint.json()["public_presentation_token"]},
        )
        assert verify_resp.status_code == 200
        verified_claims = verify_resp.json()["disclosed_claims"]
        assert verified_claims["streak_count"] == 1
        assert expected_badge in verified_claims["circle_badges"]
        assert "Startup Launchpad" in verified_claims["circle_badges"]
        assert "private_demerit_points" not in verified_claims
