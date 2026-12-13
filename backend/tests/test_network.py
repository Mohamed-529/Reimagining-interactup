"""Exercise the public and operator contracts on a real, isolated database."""

import asyncio
import os
import secrets

import pytest
from httpx import AsyncClient

from app.db.mongodb import mongo_manager
from app.repositories.directory import prepare_directory
from tests.auth_helpers import make_https_client, register_student_session, seed_role_session

URI = os.getenv("TEST_MONGODB_URI")
API = "/api/v1"
BRIEF = dict(
    organisation_type="College",
    organisation="Example College",
    objective="Build skills",
    pathway="Workshop",
    audience="Students",
    region="Pune",
    requirements="A student workshop on presenting research.",
    contact="Test User",
    email="team@example.org",
    consent=True,
)


@pytest.fixture
async def storage():
    if not URI:
        pytest.skip("Set TEST_MONGODB_URI for database tests")
    name = "network_test_" + secrets.token_hex(8)

    async def restart():
        await mongo_manager.disconnect()
        await mongo_manager.connect(URI, name, environment="production")
        await prepare_directory(mongo_manager.database)

    await restart()
    try:
        yield restart
    finally:
        if mongo_manager._client is not None:
            await mongo_manager._client.drop_database(name)
        await mongo_manager.disconnect()


async def test_no_memory_intake(async_client: AsyncClient):
    assert (await async_client.post(API + "/enquiries", json=BRIEF)).status_code == 503


async def test_intake_validation_and_throttle(async_client: AsyncClient, storage):
    path = API + "/enquiries"
    for bad in (
        {"consent": False},
        {"email": "invalid"},
        {"website": "bot"},
        {"requirements": "  "},
        {"role": "platform_admin"},
    ):
        res = await async_client.post(path, json=BRIEF | bad)
        assert res.status_code == 422
        assert BRIEF["email"] not in res.text
    assert await mongo_manager.database.intake.count_documents({}) == 0
    for index in range(5):
        payload = BRIEF | {"organisation": f"Example {index}"}
        assert (await async_client.post(path, json=payload)).status_code == 201
    assert (await async_client.post(path, json=BRIEF)).status_code == 429
    assert await mongo_manager.database.intake.count_documents({}) == 5


async def admin(client):
    return (
        await seed_role_session(
            client, role="platform_admin", email="ops@example.org", display_alias="Admin"
        )
    )["headers"]


async def test_enquiry_review_and_restart(async_client: AsyncClient, storage):
    path = API + "/enquiries"
    queue = API + "/admin/intake"
    assert (await async_client.get(queue + "?kind=enquiry")).status_code == 401
    assert (
        await async_client.post(path, json=BRIEF, headers={"Origin": "https://other.example"})
    ).status_code == 403
    replies = await asyncio.gather(*(async_client.post(path, json=BRIEF) for _ in range(2)))
    assert sorted(r.status_code for r in replies) == [201, 409]
    res = next(r for r in replies if r.status_code == 201)
    assert set(res.json()) == {"reference", "created_at", "status"}
    ref = res.json()["reference"]
    assert ref.startswith("IU-E-")
    company = await async_client.post(path, json=BRIEF | {"organisation_type": "Company"})
    assert company.status_code == 201 and company.json()["reference"] != ref
    async with make_https_client() as tenant:
        await seed_role_session(
            tenant, role="college_admin", email="other@example.org", display_alias="Tenant"
        )
        assert (await tenant.get(queue + "?kind=enquiry")).status_code == 403
    headers = await admin(async_client)
    path = queue + "/" + ref
    assert (await async_client.patch(path, json={"status": "reviewing"})).status_code == 403
    for stage, code in [
        ("accepted", 409),
        ("reviewing", 200),
        ("reviewing", 409),
        ("contacted", 200),
        ("closed", 200),
        ("reviewing", 409),
    ]:
        assert (
            await async_client.patch(path, json={"status": stage}, headers=headers)
        ).status_code == code
    await storage()
    rows = (await async_client.get(queue + "?kind=enquiry")).json()
    assert len(rows) == 2
    saved = next(r for r in rows if r["reference"] == ref)
    assert saved["status"] == "closed" and saved["actions"] == []
    assert saved["email"] == BRIEF["email"] and "fingerprint" not in saved
    assert len(saved["history"]) == 4 and saved["history"][-1]["actor"]


async def test_catalogue_and_student_isolation(async_client: AsyncClient, storage):
    path = API + "/opportunities"
    editor = API + "/admin/opportunities"
    journey = API + "/me/applications"
    base = (await async_client.get(path)).json()[0]
    assert base["slug"] == "startup-launchpad" and "history" not in base
    slug = "test-listing"
    listing = path + "/" + slug
    draft = base | dict(
        slug=slug, status="draft", version=0, intake="application", deadline="2099-10-14"
    )
    headers = await admin(async_client)

    async def save(payload, expected):
        res = await async_client.post(editor, headers=headers, json=payload)
        assert res.status_code == expected, res.text
        return res.json()

    initial = await save(draft, 200)
    await save(draft, 409)
    assert (await async_client.get(listing)).status_code == 404
    await save(initial | dict(status="published", deadline="2000-10-12"), 422)
    live = await save(initial | dict(status="published"), 200)
    await save(initial, 409)
    assert (await async_client.get(listing)).json() == live
    apply = listing + "/applications"
    body = dict(motivation="Building a student project", consent=True, version=live["version"])
    async with make_https_client() as visitor:
        assert (await visitor.post(apply, json=body)).status_code == 401
    assert (await async_client.post(apply, json=body, headers=headers)).status_code == 403
    async with make_https_client() as student, make_https_client() as other:
        auth = await register_student_session(
            student, email="one@example.org", display_alias="Sample One"
        )
        await register_student_session(other, email="two@example.org", display_alias="Sample Two")
        assert (await student.post(editor, json=draft, headers=auth["headers"])).status_code == 403
        assert (await student.post(apply, json=body)).status_code == 403
        for data, code in [({"consent": False}, 422), ({"version": 1}, 409), ({}, 201), ({}, 409)]:
            result = await student.post(apply, json=body | data, headers=auth["headers"])
            assert result.status_code == code, result.text
        rows = (await async_client.get(API + "/admin/intake?kind=application")).json()
        assert len(rows) == 1 and "email" not in rows[0] and "owner" not in rows[0]
        url = API + "/admin/intake/" + rows[0]["reference"]
        for stage in ["reviewing", "accepted"]:
            assert (
                await async_client.patch(url, json={"status": stage}, headers=headers)
            ).status_code == 200
        await storage()
        assert (await other.get(journey)).json() == []
        mine = (await student.get(journey)).json()
        assert mine[0]["status"] == "accepted" and "actor" not in str(mine)
        await mongo_manager.database.opportunities.update_one(
            {"slug": slug}, {"$set": {"deadline": "2001-01-01"}}
        )
        assert (await student.get(listing)).status_code == 404
        assert (await student.post(apply, json=body, headers=auth["headers"])).status_code == 404
        assert all(r["slug"] != slug for r in (await student.get(path)).json())


async def test_concurrent_review_and_publication(async_client: AsyncClient, storage):
    headers = await admin(async_client)
    editor = API + "/admin/opportunities"
    listing = (await async_client.get(editor)).json()[0]

    async def save():
        return await async_client.post(editor, json=listing, headers=headers)

    results = await asyncio.gather(save(), save())
    assert sorted(r.status_code for r in results) == [200, 409]
    stale = next(r for r in results if r.status_code == 409)
    assert stale.json()["code"] == "listing_conflict" and stale.json()["hint"]
    invalid = listing | dict(version=0, slug="new-expired", status="expired")
    assert (await async_client.post(editor, json=invalid, headers=headers)).status_code == 409
    receipt = (await async_client.post(API + "/enquiries", json=BRIEF)).json()

    async def review():
        return await async_client.patch(
            API + "/admin/intake/" + receipt["reference"],
            json={"status": "reviewing"},
            headers=headers,
        )

    statuses = await asyncio.gather(review(), review())
    assert sorted(r.status_code for r in statuses) == [200, 409]


async def test_offline_operator_does_not_promote_an_existing_account(storage):
    from app.db.mongodb import UserAlreadyExistsError
    from app.provision_operator import provision
    from app.schemas.auth import AuthRegisterRequest

    account = AuthRegisterRequest(
        email="operator@example.test",
        password=secrets.token_hex(24),
        display_alias="Intake team",
    )
    await mongo_manager.create_user(
        user_id="student",
        email=account.email,
        password_hash=secrets.token_hex(32),
        display_alias="Student",
        role="student",
    )
    with pytest.raises(UserAlreadyExistsError):
        await provision(account)
    stored = await mongo_manager.get_user_by_email(account.email)
    assert stored and stored["role"] == "student"
    operator = account.model_copy(update={"email": "other@example.test"})
    await provision(operator)
    stored = await mongo_manager.get_user_by_email(operator.email)
    assert stored and stored["role"] == "platform_admin"
    assert stored["password_hash"].startswith("$argon2id$")
    with pytest.raises(UserAlreadyExistsError):
        await provision(operator)
