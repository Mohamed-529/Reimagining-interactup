"""Tenant-scoped MongoDB persistence. Case revision serializes decisions and evidence."""

from datetime import UTC, datetime
from secrets import token_hex

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.db.mongodb import mongo_manager
from app.schemas.life import Flow, Membership, NewOrg
from app.schemas.network import NetworkError


def db():
    return mongo_manager.database


def stamp() -> str:
    return datetime.now(UTC).isoformat()


def conflict() -> NetworkError:
    return NetworkError(
        409,
        "conflict",
        "This action is unavailable or already recorded.",
        "Refresh and check the current state.",
    )


async def prepare(d: AsyncIOMotorDatabase) -> None:
    await d.organizations.create_index("normalized", unique=True)
    await d.memberships.create_index([("org", 1), ("account", 1)], unique=True)
    await d.memberships.create_index([("account", 1), ("active", 1)])
    await d.intake.create_index([("org", 1), ("created_at", -1)])
    await d.intake.create_index("flow.people.uid")
    await d.intake.create_index("flow.people.credential", sparse=True)
    await d.intake.create_index("flow.phase")
    await d.intake.create_index("programme_slug", unique=True, sparse=True)
    await d.intake.create_index("events.pending")
    await d.delivery.create_index([("uid", 1), ("at", -1)])
    await d.delivery.create_index([("delivery", 1), ("due", 1)])


def audit(actor: str, label: str, proof: str = ""):
    return {"actor": actor, "label": label, "proof": proof, "at": stamp()}


async def create_org(body: NewOrg, actor: str) -> str:
    org = "org_" + token_hex(12)
    try:
        await db().organizations.insert_one(
            {
                "org": org,
                "_id": org,
                "kind": body.kind,
                "name": body.name,
                "normalized": body.kind + ":" + " ".join(body.name.casefold().split()),
                "active": True,
                "audit": [audit(actor, "created", body.verification)],
            }
        )
    except DuplicateKeyError as exc:
        raise conflict() from exc
    return org


async def organizations(uid: str | None):
    query = {}
    if uid:
        ids = await db().memberships.find({"account": uid, "active": True}).to_list(None)
        levels = {r["org"]: r["level"] for r in ids}
        query = {"_id": {"$in": list(levels)}, "active": True}
    rows = (
        await db()
        .organizations.find(query, {"_id": 0, "name": 1, "kind": 1, "org": 1, "active": 1})
        .to_list(None)
    )
    if uid:
        for r in rows:
            r["level"] = levels[r["org"]]
    return rows


async def organization(org: str):
    return await db().organizations.find_one({"_id": org, "active": True})


async def membership(org: str, uid: str):
    return await db().memberships.find_one({"org": org, "account": uid, "active": True})


async def members(org: str):
    return (
        await db()
        .memberships.find(
            {"org": org}, {"_id": 0, "account": 1, "alias": 1, "level": 1, "active": 1}
        )
        .to_list(None)
    )


async def grant(org: str, body: Membership, actor: str):
    user = await db().users.find_one(
        {"user_id": body.account, "role": "partner", "status": "active"}
    )
    if not user:
        raise conflict()
    try:
        await db().memberships.update_one(
            {"org": org, "account": body.account, "active": False},
            {
                "$set": {"alias": user["display_alias"], "level": body.level, "active": True},
                "$push": {"audit": audit(actor, body.level, body.verification)},
            },
            upsert=True,
        )
    except DuplicateKeyError as exc:
        raise conflict() from exc


async def disable(org: str, account: str | None, actor: str):
    target = db().memberships if account else db().organizations
    query = {"org": org, "active": True}
    if account:
        query["account"] = account
    result = await target.update_one(
        query, {"$set": {"active": False}, "$push": {"audit": audit(actor, "revoked")}}
    )
    if not result.modified_count:
        raise conflict()


async def cases(org: str):
    return (
        await db().intake.find({"org": org, "kind": "enquiry"}).sort("created_at", -1).to_list(None)
    )


async def case(ref: str, org: str):
    return await db().intake.find_one({"org": org, "reference": ref, "kind": "enquiry"})


async def own(uid: str, college: str | None):
    return (
        await db()
        .intake.find({"flow.people": {"$elemMatch": {"uid": uid, "college": college}}})
        .to_list(None)
    )


async def linked(slug: str | None = None, *, applying: bool = False):
    q = {"flow.phase": "published", "flow.plan.deadline": {"$gte": stamp()[:10]}}
    q["org"] = {"$in": await db().organizations.distinct("_id", {"active": True})}
    if slug:
        q["programme_slug"] = slug
    projection = None if applying else {"flow.plan": 1, "programme_slug": 1, "pathway": 1}
    return await db().intake.find(q, projection).to_list(None)


def event(label: str, uid: str | None = None, org: str | None = None, admin: bool = False):
    return {
        "key": token_hex(16),
        "title": label,
        "at": stamp(),
        "uid": uid,
        "org": org,
        "admin": admin,
        "pending": True,
    }


async def attach(ref: str, team: dict, flow: Flow, actor: str, verification: str):
    org = team["org"]
    result = await db().intake.update_one(
        {
            "reference": ref,
            "kind": "enquiry",
            "org": {"$exists": False},
            "organisation_type": team["kind"],
            "status": {"$in": ["submitted", "reviewing", "contacted"]},
        },
        {
            "$set": {
                "org": org,
                "flow": flow.model_dump(),
                "verified_issuer": team["name"],
                "programme_slug": "iu-" + ref[5:].lower(),
            },
            "$push": {
                "audit": audit(actor, "linked", verification),
                "events": event("Enquiry linked", org=org),
            },
        },
    )
    if not result.modified_count:
        raise conflict()


async def commit(
    org: str,
    ref: str,
    version: int,
    flow: Flow,
    actor: str,
    label: str,
    events: list,
    extra: dict[str, object] | None = None,
):
    fields = {"flow": flow.model_dump(), **(extra or {})}
    if flow.phase in ("closed", "declined"):
        fields["status"] = "closed"
    elif flow.phase != "submitted":
        fields["status"] = "reviewing"
    result = await db().intake.update_one(
        {"org": org, "reference": ref, "flow.version": version},
        {"$set": fields, "$push": {"audit": audit(actor, label), "events": {"$each": events}}},
    )
    if not result.modified_count:
        raise conflict()


async def student_case(ref: str, uid: str, college: str | None):
    return await db().intake.find_one(
        {"reference": ref, "flow.people": {"$elemMatch": {"uid": uid, "college": college}}}
    )


async def metrics(org: str | None, start: str, end: str):
    q = {"kind": "enquiry", "created_at": {"$gte": start, "$lt": end}}
    if org:
        q["org"] = org
    active_orgs = await db().organizations.distinct("_id", {"active": True})
    counts = {
        "enquiries": {"$sum": 1},
        "converted": {
            "$sum": {"$cond": [{"$in": ["$flow.phase", ["published", "running", "closed"]]}, 1, 0]}
        },
        "closed": {"$sum": {"$cond": [{"$eq": ["$flow.phase", "closed"]}, 1, 0]}},
        "active": {
            "$addToSet": {
                "$cond": [{"$in": ["$flow.phase", ["published", "running"]]}, "$org", None]
            }
        },
    }
    for key, cond in (
        ("applications", True),
        ("accepted", {"$eq": ["$$p.status", "accepted"]}),
        ("attended", "$$p.present"),
        ("completed", "$$p.completed"),
        ("responses", "$$p.rating"),
    ):
        counts[key] = {
            "$sum": {
                "$size": {
                    "$filter": {"input": {"$ifNull": ["$flow.people", []]}, "as": "p", "cond": cond}
                }
            }
        }
    counts["total"] = {"$sum": {"$sum": "$flow.people.rating"}}
    rows = (
        await db().intake.aggregate([{"$match": q}, {"$group": {"_id": None, **counts}}]).to_list(1)
    )
    data = rows[0] if rows else dict.fromkeys(counts, 0)
    data.pop("_id", None)
    data["active_partners"] = len(set(data.pop("active") or []).intersection(active_orgs))
    total = data.pop("total")
    data["rating"] = round(total / data["responses"], 2) if data["responses"] else None
    return data


async def award(code: str):
    return await db().intake.find_one(
        {"flow.people.credential": code},
        {"flow.people": 1, "flow.plan.title": 1, "organisation": 1, "verified_issuer": 1},
    )
