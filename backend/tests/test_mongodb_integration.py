"""Real MongoDB integration tests executed when TEST_MONGODB_URI is configured (e.g. CI mongo:7)."""

from __future__ import annotations

import asyncio
import os
import secrets
from datetime import UTC, datetime, timedelta

import pytest

from app.core.auth import hash_password
from app.db.mongodb import (
    CollegeAlreadyExistsError,
    MongoManager,
    StudentAlreadyExistsError,
    UserAlreadyExistsError,
)

TEST_MONGODB_URI = os.environ.get("TEST_MONGODB_URI", "").strip()

pytestmark = pytest.mark.skipif(
    not TEST_MONGODB_URI,
    reason="TEST_MONGODB_URI is not set; skipping live MongoDB integration tests locally.",
)


@pytest.mark.asyncio
async def test_real_mongodb_indexes_atomic_updates_tenancy_and_revocation() -> None:
    """Verify real Motor MongoDB connectivity, unique/TTL indexes, atomic updates & tenancy."""
    db_name = f"interactup_ci_{secrets.token_hex(6)}"
    manager = MongoManager()
    await manager.connect(
        mongodb_uri=TEST_MONGODB_URI,
        db_name=db_name,
        environment="production",
        allow_in_memory_fallback=False,
    )
    try:
        assert manager.is_connected is True
        assert manager.storage_backend == "mongodb-motor"
        assert await manager.ping() is True
        assert manager._db is not None

        # 1. Verify real MongoDB indexes including TTL expireAfterSeconds=0 on sessions
        session_indexes = await manager._db["sessions"].index_information()
        assert "ttl_sessions_expires_at" in session_indexes
        assert session_indexes["ttl_sessions_expires_at"].get("expireAfterSeconds") == 0
        assert session_indexes["uq_sessions_token_hash"].get("unique") is True

        college_indexes = await manager._db["colleges"].index_information()
        assert college_indexes["uq_colleges_slug"].get("unique") is True

        student_indexes = await manager._db["student_profiles"].index_information()
        assert student_indexes["uq_student_profiles_college_student"].get("unique") is True

        activity_indexes = await manager._db["student_activities"].index_information()
        assert activity_indexes["uq_student_activities_activity_id"].get("unique") is True

        achievement_indexes = await manager._db["student_achievements"].index_information()
        assert achievement_indexes["uq_student_achievements_college_student_rule"].get(
            "unique"
        ) is (True)

        # 2. Verify real MongoDB duplicate key enforcement across colleges, users & students
        col_a = await manager.create_college(
            college_id="col_ci_alpha",
            name="CI Alpha",
            slug="ci-alpha",
            domain="alpha.edu",
        )
        await manager.create_college(
            college_id="col_ci_beta",
            name="CI Beta",
            slug="ci-beta",
            domain="beta.edu",
        )
        with pytest.raises(CollegeAlreadyExistsError):
            await manager.create_college(
                college_id="col_ci_dup",
                name="CI Alpha Dup",
                slug="ci-alpha",
            )

        pw_hash = hash_password(f"RealMongo!{secrets.token_hex(6)}")
        await manager.create_user(
            user_id="usr_ci_1",
            email="ci.student@alpha.edu",
            display_alias="CI Student",
            password_hash=pw_hash,
            role="student",
            college_id=col_a["college_id"],
            student_id="stu_ci_1",
        )
        with pytest.raises(UserAlreadyExistsError):
            await manager.create_user(
                user_id="usr_ci_2",
                email="ci.student@alpha.edu",
                display_alias="Dup Student",
                password_hash=pw_hash,
                role="student",
            )

        await manager.create_student_profile(
            student_id="stu_ci_1",
            display_alias="CI Student",
            private_email="ci.student@alpha.edu",
            college_id="col_ci_alpha",
        )
        with pytest.raises(StudentAlreadyExistsError):
            await manager.create_student_profile(
                student_id="stu_ci_1",
                display_alias="Dup",
                college_id="col_ci_alpha",
            )

        # 3. Concurrent real atomic updates never overwrite disjoint fields
        await asyncio.gather(
            manager.update_student_circle(
                "stu_ci_1", "startup-launchpad", "join", college_id="col_ci_alpha"
            ),
            manager.update_student_circle(
                "stu_ci_1", "mind-nutrients", "join", college_id="col_ci_alpha"
            ),
            manager.record_earned_badge(
                "stu_ci_1", "Speaker Booth · Keynote (100% Clarity)", college_id="col_ci_alpha"
            ),
            manager.record_speaker_session(
                student_id="stu_ci_1",
                college_id="col_ci_alpha",
                topic="Real MongoDB atomic pitch",
                wpm=140.0,
                filler_count=0,
                clarity_score=100,
                confidence_score=96,
                confidence_tier="Keynote",
                latency_ms=8.4,
                advance_streak=True,
            ),
        )

        # 4. Verify strict tenant isolation on reads & revocations against real MongoDB
        assert await manager.get_student_vault("stu_ci_1", college_id="col_ci_beta") is None
        alpha_students = await manager.list_students_by_college("col_ci_alpha")
        beta_students = await manager.list_students_by_college("col_ci_beta")
        assert len(alpha_students) == 1
        assert len(beta_students) == 0
        assert alpha_students[0]["streak_count"] == 1
        assert alpha_students[0]["appreciation_points"] == 96
        assert set(alpha_students[0]["joined_circles"]) == {"startup-launchpad", "mind-nutrients"}

        # 5. Passport persistence & scoped revocation
        sample_pub = "~".join(["jwt", "pub", ""])
        await manager.save_passport_record(
            passport_id="gp_ci_1",
            student_id="stu_ci_1",
            college_id="col_ci_alpha",
            issuer_credential="jwt~disc~",
            public_presentation_token=sample_pub,
            fluency_tier="Keynote",
            streak_count=1,
            appreciation_points=96,
            circle_badges=["Startup Launchpad"],
        )
        assert await manager.revoke_passport_record("gp_ci_1", college_id="col_ci_beta") is None
        revoked = await manager.revoke_passport_record("gp_ci_1", college_id="col_ci_alpha")
        assert revoked is not None and revoked["revoked_at"] is not None
        assert await manager.get_passport_record("gp_ci_1", active_only=True) is None

        # 6. Server-side auth session persistence & revocation
        token_hash = secrets.token_hex(32)
        await manager.create_auth_session(
            session_id="sess_ci_1",
            token_hash=token_hash,
            csrf_token_hash=secrets.token_hex(32),
            user_id="usr_ci_1",
            role="student",
            college_id="col_ci_alpha",
            student_id="stu_ci_1",
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )
        assert await manager.get_active_auth_session_by_token_hash(token_hash) is not None
        assert await manager.revoke_auth_session_by_token_hash(token_hash) is True
        assert await manager.get_active_auth_session_by_token_hash(token_hash) is None
    finally:
        if manager._client is not None:
            await manager._client.drop_database(db_name)
        await manager.disconnect()
