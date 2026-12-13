"""Mongo projections and atomic compare-and-set operations for public and operator workflows."""

from pydantic import TypeAdapter
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.db.mongodb import mongo_manager
from app.schemas.network import (
    Audit,
    Journey,
    Kind,
    Programme,
    Record,
    Reference,
    Stage,
    today,
)

FIELDS = {field: 1 for field in Programme.model_fields} | {"_id": 0}
PAGE_SIZE = 25
record_schema = TypeAdapter(Record)


def _visible() -> dict[str, object]:
    return {"status": "published", "$or": [{"deadline": None}, {"deadline": {"$gte": today()}}]}


async def programmes(*, editorial: bool = False) -> list[Programme]:
    cursor = mongo_manager.database.opportunities.find({} if editorial else _visible(), FIELDS)
    rows = await cursor.sort("title" if editorial else "_id", 1).to_list(None)
    for row in rows:
        if row["status"] == "published" and row["deadline"] and row["deadline"] < today():
            row["status"] = "expired"
    return [Programme.model_validate(row) for row in rows]


async def published(slug: str) -> Programme | None:
    row = await mongo_manager.database.opportunities.find_one({**_visible(), "slug": slug}, FIELDS)
    return Programme.model_validate(row) if row else None


async def save(item: Programme, actor: str, at: str, allowed: list[str]) -> bool:
    fields = item.model_dump()
    fields["version"] += 1
    change = {"actor": actor, "at": at, "version": fields["version"], "status": item.status}
    query: dict[str, object] = {"slug": item.slug, "version": item.version}
    if item.version:
        query["status"] = {"$in": allowed}
    try:
        row = await mongo_manager.database.opportunities.find_one_and_update(
            query,
            {"$set": fields, "$push": {"history": change}},
            upsert=item.version == 0,
            projection={"_id": 1},
            return_document=ReturnDocument.AFTER,
        )
        return row is not None
    except DuplicateKeyError:
        return False


async def insert(case: Record, fingerprint: str, owner: str | None, college: str | None) -> bool:
    doc = case.model_dump(exclude={"actions"}, exclude_none=True)
    try:
        await mongo_manager.database.intake.insert_one(
            {**doc, "owner": owner, "college": college, "fingerprint": fingerprint}
        )
        return True
    except DuplicateKeyError:
        return False


async def personal(owner: str, college: str | None) -> list[Journey]:
    projection = {field: 1 for field in Journey.model_fields if field != "history"}
    rows = (
        await mongo_manager.database.intake.find(
            {"kind": "application", "owner": owner, "college": college},
            {**projection, "_id": 0, "history.status": 1, "history.at": 1},
        )
        .sort("created_at", -1)
        .to_list(None)
    )
    return [Journey.model_validate(row) for row in rows]


async def queue(kind: Kind, offset: int) -> list[Record]:
    rows = (
        await mongo_manager.database.intake.find(
            {"kind": kind}, {"_id": 0, "fingerprint": 0, "owner": 0, "college": 0}
        )
        .sort([("created_at", -1), ("reference", 1)])
        .skip(offset)
        .limit(PAGE_SIZE)
        .to_list(PAGE_SIZE)
    )
    return [record_schema.validate_python(row) for row in rows]


async def transition(ref: Reference, kind: Kind, allowed: list[Stage], event: Audit) -> bool:
    result = await mongo_manager.database.intake.update_one(
        {"reference": ref, "kind": kind, "status": {"$in": allowed}},
        {"$set": {"status": event.status}, "$push": {"history": event.model_dump()}},
    )
    return result.modified_count == 1
