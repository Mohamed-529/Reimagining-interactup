"""Phase 1 P0-3 security tests: college multi-tenant boundaries & RBAC isolation."""

from __future__ import annotations

import pytest

from app.db.mongodb import DEFAULT_INDEPENDENT_COLLEGE_ID, mongo_manager
from tests.auth_helpers import (
    make_https_client,
    register_student_session,
    seed_role_session,
)


@pytest.mark.asyncio
async def test_college_creation_rbac_and_public_directory() -> None:
    """Only platform_admin may create college tenants; duplicate slugs return 409."""
    async with (
        make_https_client() as platform_client,
        make_https_client() as student_client,
        make_https_client() as admin_client,
        make_https_client() as anon_client,
    ):
        platform_ctx = await seed_role_session(
            platform_client,
            role="platform_admin",
            email="platform@interactup.io",
            display_alias="Platform Admin",
        )
        student_ctx = await register_student_session(
            student_client,
            email="regular.student@campus.edu",
            display_alias="Regular Student",
        )
        assert student_ctx["college_id"] == DEFAULT_INDEPENDENT_COLLEGE_ID

        # Unauthenticated -> 401
        assert (
            await anon_client.post(
                "/api/v1/colleges",
                json={"name": "Rogue College", "slug": "rogue-u"},
            )
        ).status_code == 401

        # Student -> 403
        assert (
            await student_client.post(
                "/api/v1/colleges",
                json={"name": "Student College", "slug": "student-u"},
                headers=student_ctx["headers"],
            )
        ).status_code == 403

        # Platform admin creates College A -> 201
        create_a = await platform_client.post(
            "/api/v1/colleges",
            json={"name": "IIT Delhi", "slug": "iit-delhi", "domain": "iitd.ac.in"},
            headers=platform_ctx["headers"],
        )
        assert create_a.status_code == 201
        col_a = create_a.json()
        assert col_a["college_id"].startswith("col_")
        assert col_a["slug"] == "iit-delhi"
        assert col_a["status"] == "active"

        # Duplicate slug -> 409
        dup_a = await platform_client.post(
            "/api/v1/colleges",
            json={"name": "IIT Delhi Duplicate", "slug": "iit-delhi"},
            headers=platform_ctx["headers"],
        )
        assert dup_a.status_code == 409

        # College admin cannot create new colleges -> 403
        admin_ctx = await seed_role_session(
            admin_client,
            role="college_admin",
            email="dean@iitd.ac.in",
            display_alias="Dean A",
            college_id=col_a["college_id"],
        )
        assert (
            await admin_client.post(
                "/api/v1/colleges",
                json={"name": "Unauthorized Tenant", "slug": "unauth-u"},
                headers=admin_ctx["headers"],
            )
        ).status_code == 403

        # Public listing exposes minimal active summaries only
        public_list = await anon_client.get("/api/v1/colleges")
        assert public_list.status_code == 200
        colleges = public_list.json()["colleges"]
        assert len(colleges) == 1
        assert colleges[0] == {
            "college_id": col_a["college_id"],
            "name": "IIT Delhi",
            "slug": "iit-delhi",
        }


@pytest.mark.asyncio
async def test_two_college_strict_tenant_isolation_matrix() -> None:
    """College A admin & students can NEVER read, mutate, or revoke College B data."""
    async with (
        make_https_client() as platform_client,
        make_https_client() as admin_a_client,
        make_https_client() as admin_b_client,
        make_https_client() as student_a_client,
        make_https_client() as student_b_client,
        make_https_client() as recruiter_client,
    ):
        platform_ctx = await seed_role_session(
            platform_client,
            role="platform_admin",
            email="ops@interactup.io",
            display_alias="Platform Ops",
        )

        col_a = (
            await platform_client.post(
                "/api/v1/colleges",
                json={"name": "College Alpha", "slug": "college-alpha"},
                headers=platform_ctx["headers"],
            )
        ).json()
        col_b = (
            await platform_client.post(
                "/api/v1/colleges",
                json={"name": "College Beta", "slug": "college-beta"},
                headers=platform_ctx["headers"],
            )
        ).json()

        # Registering with unknown college slug -> 404
        bad_slug = await student_a_client.post(
            "/api/v1/auth/register",
            json={
                "email": "ghost@nowhere.edu",
                "password": "ValidLongPassword!2026",
                "display_alias": "Ghost",
                "college_slug": "nonexistent-college",
            },
        )
        assert bad_slug.status_code == 404

        # Register Student A in College Alpha & Student B in College Beta
        stu_a = await register_student_session(
            student_a_client,
            email="alice@alpha.edu",
            display_alias="Alice Alpha",
            college_slug="college-alpha",
        )
        stu_b = await register_student_session(
            student_b_client,
            email="bob@beta.edu",
            display_alias="Bob Beta",
            college_slug="college-beta",
        )
        assert stu_a["college_id"] == col_a["college_id"]
        assert stu_b["college_id"] == col_b["college_id"]

        # Seed private demerit notes on Student A to confirm admin listing strips them
        mongo_manager._memory_students[stu_a["student_id"]]["private_demerit_points"] = 5
        mongo_manager._memory_students[stu_a["student_id"]]["private_demerit_notes"] = [
            "Confidential coaching note: private feedback"
        ]

        admin_a = await seed_role_session(
            admin_a_client,
            role="college_admin",
            email="admin@alpha.edu",
            display_alias="Admin Alpha",
            college_id=col_a["college_id"],
        )
        await seed_role_session(
            admin_b_client,
            role="college_admin",
            email="admin@beta.edu",
            display_alias="Admin Beta",
            college_id=col_b["college_id"],
        )
        await seed_role_session(
            recruiter_client,
            role="recruiter",
            email="hiring@acme.io",
            display_alias="Acme Recruiter",
        )

        # 1. Admin A lists students -> ONLY Alice Alpha, ZERO Bob Beta, ZERO private_* fields
        list_a = await admin_a_client.get("/api/v1/colleges/me/students")
        assert list_a.status_code == 200
        body_a = list_a.json()
        assert body_a["college_id"] == col_a["college_id"]
        assert [s["student_id"] for s in body_a["students"]] == [stu_a["student_id"]]
        assert "private_demerit" not in list_a.text.lower()
        assert "private_email" not in list_a.text.lower()

        # Recruiter & Student cannot access /colleges/me/students -> 403
        assert (await recruiter_client.get("/api/v1/colleges/me/students")).status_code == 403
        assert (await student_a_client.get("/api/v1/colleges/me/students")).status_code == 403

        # 2. Cross-tenant GET /students/{student_id}/state
        assert (
            await admin_a_client.get(f"/api/v1/students/{stu_a['student_id']}/state")
        ).status_code == 200
        assert (
            await admin_a_client.get(f"/api/v1/students/{stu_b['student_id']}/state")
        ).status_code == 404
        assert (
            await admin_b_client.get(f"/api/v1/students/{stu_a['student_id']}/state")
        ).status_code == 404
        assert (
            await recruiter_client.get(f"/api/v1/students/{stu_a['student_id']}/state")
        ).status_code == 403

        # Platform admin can inspect across tenants (still strictly public fields)
        plat_read = await platform_client.get(f"/api/v1/students/{stu_a['student_id']}/state")
        assert plat_read.status_code == 200
        assert "private_demerit" not in plat_read.text.lower()

        # 3. College admin streak adjudication scoped strictly to own college
        win_a = await admin_a_client.post(
            f"/api/v1/colleges/me/students/{stu_a['student_id']}/streak",
            json={"outcome": "win"},
            headers=admin_a["headers"],
        )
        assert win_a.status_code == 200
        assert win_a.json()["streak_count"] == 1

        cross_win = await admin_a_client.post(
            f"/api/v1/colleges/me/students/{stu_b['student_id']}/streak",
            json={"outcome": "win"},
            headers=admin_a["headers"],
        )
        assert cross_win.status_code == 404
        # Confirm Student B's streak was completely untouched
        state_b = (await student_b_client.get("/api/v1/students/me/state")).json()
        assert state_b["streak_count"] == 0

        # 4. Passport mint carries college_id claim & revocation enforces college boundary
        mint_a = (
            await student_a_client.post(
                "/api/v1/students/me/passport/mint",
                headers=stu_a["headers"],
            )
        ).json()
        mint_b = (
            await student_b_client.post(
                "/api/v1/students/me/passport/mint",
                headers=stu_b["headers"],
            )
        ).json()

        verify_a = (
            await recruiter_client.post(
                "/api/v1/passport/verify",
                json={"presentation_token": mint_a["public_presentation_token"]},
            )
        ).json()
        assert verify_a["verified"] is True
        assert verify_a["college_id"] == col_a["college_id"]

        # Admin A CANNOT revoke College B's passport -> 404
        cross_revoke = await admin_a_client.post(
            f"/api/v1/passport/{mint_b['passport_id']}/revoke",
            headers=admin_a["headers"],
        )
        assert cross_revoke.status_code == 404

        # College B's passport still verifies cleanly
        still_valid_b = await recruiter_client.post(
            "/api/v1/passport/verify",
            json={"presentation_token": mint_b["public_presentation_token"]},
        )
        assert still_valid_b.status_code == 200

        # Admin A CAN revoke College A's passport -> 200, after which verifier returns 401
        own_revoke = await admin_a_client.post(
            f"/api/v1/passport/{mint_a['passport_id']}/revoke",
            headers=admin_a["headers"],
        )
        assert own_revoke.status_code == 200
        assert own_revoke.json()["status"] == "revoked"

        revoked_verify = await recruiter_client.post(
            "/api/v1/passport/verify",
            json={"presentation_token": mint_a["public_presentation_token"]},
        )
        assert revoked_verify.status_code == 401
        assert "revoked" in revoked_verify.json()["detail"].lower()

        # Platform admin can revoke College B's passport across tenants
        plat_revoke = await platform_client.post(
            f"/api/v1/passport/{mint_b['passport_id']}/revoke",
            headers=platform_ctx["headers"],
        )
        assert plat_revoke.status_code == 200
        assert (
            await recruiter_client.post(
                "/api/v1/passport/verify",
                json={"presentation_token": mint_b["public_presentation_token"]},
            )
        ).status_code == 401
