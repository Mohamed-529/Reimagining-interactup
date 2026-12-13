import asyncio

import httpx

from app.repositories import alerts
from app.repositories import life as repo
from app.services import life, notifications
from tests.auth_helpers import make_https_client, register_student_session, seed_role_session
from tests.test_network import API, BRIEF, admin

pytest_plugins = ["tests.test_network"]

BASE = API + "/life/"
PROOF = dict(confirmed=True, verification="record-987")
PLAN = dict(
    title="Student research",
    goal="Leadership",
    summary="Discuss research methods",
    eligibility="All students",
    location="Campus",
    deadline="2099-06-01",
    starts="2099-06-02T10:00",
)


async def post(client, path, headers, data, expected=200):
    response = await client.post(BASE + path, json=data, headers=headers)
    assert response.status_code == expected, response.text
    return response.json()


async def setup(ops, partner):
    h = await admin(ops)
    account = await seed_role_session(
        partner, role="partner", email="team@example.org", display_alias="Partner"
    )
    org = (
        await post(ops, "organizations", h, PROOF | dict(name="Example College", kind="College"))
    )["reference"]
    grant = PROOF | dict(account=account["user_id"], level="owner")
    await post(ops, org + "/members", h, grant)
    return h, account["headers"], org, grant


async def test_tenants(async_client, storage):
    ops = async_client
    async with make_https_client() as p:
        h, k, org, grant = await setup(ops, p)
        other = (await post(ops, "organizations", h, PROOF | dict(name="Other", kind="College")))[
            "reference"
        ]
        await post(ops, org + "/members", h, grant, 409)
        await post(p, other + "/members", k, grant, 403)
        assert (await p.get(BASE + other + "/cases")).status_code == 403
        assert (await p.get(BASE + "impact?start=2020-01-01&end=2099-01-01")).status_code == 403
        ref = (await ops.post(API + "/enquiries", json=BRIEF)).json()["reference"]
        assert (await p.get(BASE + org + "/cases")).json() == []
        data = PROOF | dict(reference=ref)
        await post(p, org + "/link", k, data, 403)
        await post(ops, org + "/link", {}, data, 403)
        await post(ops, org + "/link", h, data | dict(confirmed=False), 422)
        await post(ops, org + "/link", h, data)
        await post(ops, other + "/link", h, data, 409)
        await storage()
        cases = await p.get(BASE + org + "/cases")
        assert cases.json()[0]["reference"] == ref and BRIEF["email"] not in cases.text
        await post(ops, org + "/revoke/" + grant["account"], h, {})
        assert (await p.get(BASE + org + "/cases")).status_code == 403
        await post(ops, org + "/members", h, grant | dict(level="member"))
        assert (await p.get(BASE + org + "/members")).status_code == 403
        await post(p, org + "/cases/" + ref, k, dict(action="review", version=0), 403)
        await post(ops, org + "/disable", h, {})
        assert (await p.get(BASE + "organizations")).json() == []


async def test_programme(async_client, storage, monkeypatch):
    ops = async_client
    async with make_https_client() as p, make_https_client() as student:
        h, k, org, _ = await setup(ops, p)
        s = (
            await register_student_session(student, email="user@example.org", display_alias="User")
        )["headers"]
        proposal = {
            a: BRIEF[a]
            for a in ("objective", "pathway", "region", "audience", "requirements", "consent")
        }
        ref = (await post(p, org + "/cases", k, proposal, 201))["reference"]
        await post(p, org + "/cases", k, proposal, 409)
        path = org + "/cases/" + ref

        async def current():
            return (await ops.get(BASE + org + "/cases")).json()[0]

        async def act(action, client=ops, headers=h, expected=200, **kw):
            return await post(
                client,
                path,
                headers,
                dict(action=action, version=(await current())["version"], **kw),
                expected,
            )

        await act("approve", p, k, 409)
        responses = await asyncio.gather(
            *(
                ops.post(BASE + path, json=dict(version=0, action="review"), headers=h)
                for _ in range(2)
            )
        )
        assert sorted(r.status_code for r in responses) == [200, 409]
        await act("endorse")
        await act("approve", p, k)
        await act("draft", plan=PLAN | dict(deadline="2100-01-01"), expected=422)
        await act("draft", plan=PLAN)
        await act("publish")
        url = API + "/opportunities/" + (await current())["slug"] + "/applications"
        data = dict(motivation="I want to develop skills", version=1, consent=True)
        replies = await asyncio.gather(*(student.post(url, json=data, headers=s) for _ in range(2)))
        assert sorted(r.status_code for r in replies) == [201, 409], [r.text for r in replies]
        who = (await current())["people"][0]["reference"]
        await act("accept", participant=who)
        await act("start", expected=409)
        with monkeypatch.context() as clock:
            clock.setattr(life, "stamp", lambda: "2099-06-03T10:00:00+00:00")
            await act("start")
        await act("complete", p, k, 409, participant=who)
        scan = "scan/" + ref
        code = (await act("issue", p, k))["code"]
        await repo.db().intake.update_one({"reference": ref}, {"$set": {"scan.expires": "2000"}})
        await post(student, scan, s, dict(code=code), 403)
        qr = await act("issue", p, k)
        assert qr["qr"].startswith("data:image/png")
        await post(student, scan, s, dict(code=code), 403)
        await post(student, scan, s, dict(code=qr["code"]))
        await post(student, scan, s, dict(code=qr["code"]), 409)
        for value in [False, True]:
            await act(
                "correct", p, k, participant=who, present=value, note="Checked signed register"
            )
        await act("complete", p, k, participant=who)
        await act("close")
        await act("feedback", student, s, participant=who, rating=5)
        await act("feedback", student, s, 409, participant=who, rating=4)
        await storage()
        ticket = (await student.get(BASE + "tickets")).json()[0]
        key = ticket["participant"]["credential"]
        assert key and key not in (await p.get(BASE + org + "/cases")).text
        assert (await student.get(BASE + "certificate/" + key)).json()["title"] == PLAN["title"]
        m = (await p.get(BASE + "impact?start=2020-01-01&end=2099-01-01&org=" + org)).json()
        assert m == dict(
            enquiries=1,
            converted=1,
            active_partners=0,
            applications=1,
            accepted=1,
            attended=1,
            completed=1,
            closed=1,
            responses=1,
            rating=5,
        )
        await alerts.fanout()
        before = await repo.db().delivery.count_documents({})
        await alerts.fanout()
        assert before > 0 and before == await repo.db().delivery.count_documents({})
        assert (await student.get(BASE + "alerts")).json()


async def test_provider(monkeypatch):
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(503))
    ) as client:
        assert await notifications.send(client, "test@example.org", "id") == "unconfigured"
        monkeypatch.setenv("RESEND_API_KEY", "fixture")
        monkeypatch.setenv("INTERACTUP_MAIL_FROM", "noreply@example.org")
        assert await notifications.send(client, "test@example.org", "id") == "retry"


async def test_outbox_preferences_recovery(async_client, storage, monkeypatch):
    async with make_https_client() as partner:
        h, k, org, grant = await setup(async_client, partner)
        await post(partner, "preferences", k, {"email": True, "inbox": True})
        data = {
            a: BRIEF[a]
            for a in ("objective", "pathway", "region", "audience", "requirements", "consent")
        }
        await post(partner, org + "/cases", k, data, 201)
        monkeypatch.delenv("RESEND_API_KEY", raising=False)
        await notifications.drain()
        alert = (await partner.get(BASE + "alerts")).json()[0]
        assert alert["delivery"] == "unconfigured"
        query = {"_id": alert["key"]}
        await repo.db().delivery.update_one(query, {"$set": {"due": "2000"}})
        job = await alerts.claim()
        assert job and not await alerts.claim()
        await alerts.finish(job["_id"], "stale", "accepted", 1)
        assert (await repo.db().delivery.find_one(query))["delivery"] == "sending"
        await repo.db().delivery.update_one(query, {"$set": {"due": "2000"}})
        await storage()
        await post(async_client, org + "/revoke/" + grant["account"], h, {})
        await notifications.drain()
        assert (await repo.db().delivery.find_one(query))["delivery"] == "off"
        assert (await partner.get(BASE + "alerts")).json() == []


async def test_life_guardrails(async_client, storage):
    assert (await async_client.get(BASE + "organizations")).status_code == 401
    h = await admin(async_client)
    for role in ("student", "recruiter", "college_admin"):
        async with make_https_client() as other:
            account = await seed_role_session(
                other, role=role, email=role + "@example.org", display_alias="Other"
            )
            assert (await other.get(BASE + "organizations")).status_code == 403
            await post(
                other,
                "organizations",
                account["headers"],
                PROOF | dict(name="College", kind="College"),
                403,
            )
    async with make_https_client() as p:
        account = await seed_role_session(
            p, role="partner", email="p@example.org", display_alias="Partner"
        )
        org = (
            await post(
                async_client, "organizations", h, PROOF | dict(name="College", kind="College")
            )
        )["reference"]
        data = PROOF | dict(account=account["user_id"], level="owner")
        url = org + "/members"
        await post(async_client, url, h | {"Origin": "https://other.example"}, data, 403)
        results = await asyncio.gather(
            *(async_client.post(BASE + url, headers=h, json=data) for _ in range(2))
        )
        assert sorted(r.status_code for r in results) == [200, 409]
        assert (
            await p.get(BASE + "impact?org=" + org + "&start=2099-03-01&end=1999-02-01")
        ).status_code == 422
        for i in range(6):
            await post(
                p,
                org + "/cases",
                account["headers"],
                {
                    **{
                        a: BRIEF[a]
                        for a in (
                            "objective",
                            "pathway",
                            "region",
                            "audience",
                            "requirements",
                            "consent",
                        )
                    },
                    "region": f"Region {i}",
                },
                201 if i < 5 else 429,
            )
