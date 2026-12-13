"""Editorial policy, audience rules, duplicate protection and review state machines."""

import hashlib
import secrets
from datetime import UTC, datetime

from app.core.auth import AuthenticatedUser
from app.repositories import network as repo
from app.schemas.network import (
    Application,
    Audit,
    Enquiry,
    EnquiryCase,
    Kind,
    NetworkError,
    Outcome,
    Programme,
    Receipt,
    Record,
    Reference,
    Stage,
    StudentCase,
)

TRANSITIONS: dict[Kind, dict[Stage, list[Stage]]] = {
    "enquiry": {
        "submitted": ["reviewing"],
        "reviewing": ["contacted", "closed"],
        "contacted": ["closed"],
    },
    "application": {"submitted": ["reviewing"], "reviewing": ["accepted", "declined"]},
}
PUBLICATION_FROM = {
    "draft": ["draft", "published", "expired"],
    "published": ["draft", "published", "expired"],
    "expired": ["published", "expired"],
}
REFERENCE_BYTES = 8


def now() -> str:
    return datetime.now(UTC).isoformat()


async def detail(slug: str) -> Programme:
    item = await repo.published(slug)
    if not item:
        raise NetworkError(
            404,
            "unavailable",
            "This opportunity is unavailable or has closed.",
            "Explore current opportunities.",
        )
    return item


async def publish(item: Programme, user: AuthenticatedUser) -> Programme:
    if item.slug.startswith("iu-"):
        raise NetworkError(409, "reserved", "Reserved programme URL.", "Choose another slug.")
    if not item.version and item.status == "expired":
        raise NetworkError(
            409, "invalid_publication", "A new listing cannot start expired.", "Start with a draft."
        )
    if not await repo.save(item, user.user_id, now(), PUBLICATION_FROM[item.status]):
        raise NetworkError(
            409,
            "listing_conflict",
            "The URL is taken or the listing changed.",
            "Refresh the directory or choose a new URL.",
        )
    return item.model_copy(update={"version": item.version + 1})


def receipt(kind: Kind) -> Receipt:
    prefix = "IU-E-" if kind == "enquiry" else "IU-A-"
    return Receipt(
        reference=prefix + secrets.token_hex(REFERENCE_BYTES).upper(),
        status="submitted",
        created_at=now(),
    )


async def store(
    case: Record, identity: str, user: AuthenticatedUser | None = None, org: str | None = None
) -> None:
    fingerprint = hashlib.sha256(identity.encode()).hexdigest()
    if not await repo.insert(
        case, fingerprint, user.user_id if user else None, user.college_id if user else None, org
    ):
        raise NetworkError(
            409,
            "duplicate",
            "A matching submission already exists.",
            "Check your original reference before submitting again.",
        )


async def enquire(
    payload: Enquiry, user: AuthenticatedUser | None = None, org: str | None = None
) -> Receipt:
    ack = receipt("enquiry")
    fields = payload.model_dump(exclude={"website", "consent"})
    case = EnquiryCase(
        **fields,
        **ack.model_dump(),
        consent_at=ack.created_at,
        history=[Audit(status=ack.status, at=ack.created_at)],
    )
    canonical = payload.model_dump_json(exclude={"website", "consent"})
    await store(case, (org or "") + " ".join(canonical.casefold().split()), user, org)
    return ack


async def apply(slug: str, payload: Application, user: AuthenticatedUser) -> Receipt:
    if slug.startswith("iu-"):
        from app.repositories import life as storage
        from app.services import life

        rows = await storage.linked(slug, applying=True)
        if rows:
            return await life.apply(rows[0], user, payload)
    item = await detail(slug)
    if item.intake == "information" or item.audience == "Professionals":
        raise NetworkError(
            403,
            "ineligible",
            "Student intake is unavailable.",
            "Check the programme's eligibility.",
        )
    if item.version != payload.version:
        raise NetworkError(
            409,
            "stale_application",
            "This listing changed.",
            "Refresh to review it before applying.",
        )
    ack = receipt("application")
    case = StudentCase(
        **ack.model_dump(),
        consent_at=ack.created_at,
        alias=user.display_alias,
        slug=slug,
        title=item.title,
        intake=item.intake,
        version=item.version,
        motivation=payload.motivation,
        history=[Audit(status=ack.status, at=ack.created_at)],
    )
    await store(case, f"{slug}:{user.user_id}", user)
    return ack


async def queue(kind: Kind, offset: int) -> list[Record]:
    records = await repo.queue(kind, offset)
    for row in records:
        row.actions = TRANSITIONS[kind].get(row.status, [])
    return records


async def review(ref: Reference, target: Stage, user: AuthenticatedUser) -> Outcome:
    kind: Kind = "application" if ref.startswith("IU-A-") else "enquiry"
    sources = [stage for stage, options in TRANSITIONS[kind].items() if target in options]
    event = Audit(actor=user.user_id, status=target, at=now())
    if not sources or not await repo.transition(ref, kind, sources, event):
        raise NetworkError(
            409,
            "invalid_transition",
            "This status change is unavailable.",
            "Refresh the queue to review current actions.",
        )
    return Outcome(reference=ref, status=target)
