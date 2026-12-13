"""Outbox fanout with unique delivery keys and expiring worker leases."""

from datetime import UTC, datetime, timedelta
from secrets import token_hex

from pymongo import ReturnDocument

from app.repositories.life import db, stamp
from app.schemas.life import Preferences


async def preferences(uid: str, change: Preferences | None = None) -> Preferences:
    if change:
        await db().users.update_one(
            {"user_id": uid}, {"$set": {"preferences": change.model_dump()}}
        )
        return change
    user = await db().users.find_one({"user_id": uid}, {"preferences": 1})
    return Preferences(**user.get("preferences", {"inbox": True, "email": False}))


async def recipients(org: str | None, uid: str | None, admin: bool):
    ids = {uid} if uid else set()
    if org and await db().organizations.count_documents({"org": org, "active": True}):
        ids.update(await db().memberships.distinct("account", {"org": org, "active": True}))
    if admin:
        ids.update(
            await db().users.distinct("user_id", {"role": "platform_admin", "status": "active"})
        )
    return ids


async def fanout():
    pipeline = [
        {"$match": {"events.pending": True}},
        {"$project": {"reference": 1, "events": 1}},
        {"$unwind": "$events"},
        {"$match": {"events.pending": True}},
        {"$limit": 100},
    ]
    async for row in db().intake.aggregate(pipeline):
        e = row["events"]
        for uid in await recipients(e["org"], e["uid"], e["admin"]):
            prefs = await preferences(uid)
            key = e["key"] + "." + uid
            record = {
                "uid": uid,
                "title": e["title"] + " · " + row["reference"],
                "at": e["at"],
                "org": e["org"],
                "read": False,
                "inbox": prefs.inbox,
                "delivery": "queued" if prefs.email else "off",
                "attempts": 0,
                "due": stamp(),
            }
            await db().delivery.update_one({"_id": key}, {"$setOnInsert": record}, upsert=True)
        await db().intake.update_one(
            {"_id": row["_id"], "events.key": e["key"]}, {"$set": {"events.$.pending": False}}
        )


async def inbox(uid: str, admin: bool, orgs: list[str]):
    q = {"uid": uid, "inbox": True}
    if not admin:
        q["org"] = {"$in": [None, *orgs]}
    rows = (
        await db()
        .delivery.find(q, {"title": 1, "at": 1, "read": 1, "delivery": 1})
        .sort("at", -1)
        .limit(100)
        .to_list(None)
    )
    return [{"key": r.pop("_id"), **r} for r in rows]


async def read(uid: str):
    await db().delivery.update_many({"uid": uid, "read": False}, {"$set": {"read": True}})


async def claim():
    return await db().delivery.find_one_and_update(
        {
            "delivery": {"$in": ["queued", "retry", "sending", "unconfigured"]},
            "due": {"$lte": stamp()},
        },
        {
            "$set": {
                "delivery": "sending",
                "lease": token_hex(12),
                "due": (datetime.now(UTC) + timedelta(minutes=2)).isoformat(),
            }
        },
        return_document=ReturnDocument.AFTER,
    )


async def finish(key: str, lease: str, state: str, attempts: int):
    due = datetime.now(UTC) + timedelta(seconds=min(3600, 60 * 2 ** min(attempts, 6)))
    await db().delivery.update_one(
        {"_id": key, "lease": lease},
        {
            "$set": {"delivery": state, "attempts": attempts, "due": due.isoformat()},
            "$unset": {"lease": ""},
        },
    )


async def address(uid: str, org: str | None):
    user = await db().users.find_one(
        {"user_id": uid, "status": "active", "preferences.email": True}
    )
    if not user:
        return None
    if org and user["role"] != "platform_admin" and uid not in await recipients(org, None, False):
        return None
    return user["email"]
