"""Policy for operator-controlled partnerships and single-session programme delivery."""

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta

import segno

from app.core.auth import AuthenticatedUser as User
from app.core.config import get_settings
from app.repositories import life as repo
from app.repositories.life import conflict, event, stamp
from app.schemas.life import (
    Command,
    Entry,
    Event,
    Flow,
    Link,
    Participant,
    Proposal,
    Result,
    Ticket,
    Workspace,
)
from app.schemas.network import Application, Change, Enquiry, Journey, NetworkError, Programme
from app.services.network import enquire, receipt

MAX_PEOPLE = 250
QR_SECONDS = 300
OPS = "platform_admin"
TRANSITIONS = {
    "review": ("submitted", OPS, "reviewing"),
    "endorse": ("reviewing", OPS, "endorsed"),
    "approve": ("endorsed", "owner", "approved"),
    "draft": ("approved", OPS, "draft"),
    "publish": ("draft", OPS, "published"),
    "start": ("published", OPS, "running"),
    "close": ("running", OPS, "closed"),
}


def deny():
    return NetworkError(
        403, "access", "Access unavailable.", "Check your membership or sign in again."
    )


async def access(org: str, user: User):
    team = await repo.organization(org)
    if not team:
        raise deny()
    if user.role == OPS:
        return OPS
    if user.role == "partner":
        m = await repo.membership(org, user.user_id)
        if m:
            return m["level"]
    raise deny()


def display(row, level: str) -> Workspace:
    flow = Flow.model_validate(row["flow"])
    people = []
    if level == OPS or (level == "owner" and flow.phase in ("running", "closed")):
        for p in flow.people:
            if level != OPS and p.status != "accepted":
                continue
            data = p.model_dump(include=set(Participant.model_fields))
            data["credential"] = None
            if level != OPS:
                data.update(credential=None, motivation=None, feedback=None, rating=None)
            people.append(Participant(**data))
    return Workspace(
        org=row["org"],
        reference=row["reference"],
        subject=row["pathway"] + " · " + row["objective"],
        scope=row["audience"] + " · " + row["region"],
        brief=row["requirements"],
        slug=row["programme_slug"],
        phase=flow.phase,
        plan=flow.plan,
        version=flow.version,
        timeline=flow.timeline,
        people=people,
    )


async def propose(org: str, user: User, body: Proposal):
    team = await repo.organization(org)
    if not team:
        raise deny()
    data = Enquiry(
        **body.model_dump(),
        organisation=team["name"],
        organisation_type=team["kind"],
        contact=user.display_alias,
        email=user.email,
    )
    return await enquire(data, user, org)


async def link(org: str, body: Link, user: User):
    team = await repo.organization(org)
    if not team:
        raise deny()
    f = Flow(
        timeline=[Event(at=stamp(), label="Contact verified and brief linked", author="InteractUp")]
    )
    await repo.attach(body.reference, team, f, user.user_id, body.verification)
    return Result(reference=body.reference, version=0)


def listing(row) -> Programme:
    plan = row["flow"]["plan"]
    return Programme(
        **{k: v for k, v in plan.items() if k != "starts"},
        slug=row["programme_slug"],
        audience="Students",
        format=row["pathway"],
        status="published",
        intake="application",
        version=1,
    )


async def apply(row, user: User, body: Application):
    f = Flow.model_validate(row["flow"])
    if (
        body.version != 1
        or len(f.people) >= MAX_PEOPLE
        or any(p.uid == user.user_id for p in f.people)
    ):
        raise conflict()
    ack = receipt("application")
    f.people.append(
        Entry(
            uid=user.user_id,
            college=user.college_id,
            reference=ack.reference,
            alias=user.display_alias,
            status="submitted",
            motivation=body.motivation,
            history=[Change(status="submitted", at=ack.created_at)],
        )
    )
    f.version += 1
    await repo.commit(
        row["org"],
        row["reference"],
        f.version - 1,
        f,
        user.user_id,
        "application consent " + ack.reference,
        [event("Application received", user.user_id, admin=True)],
    )
    return ack


def participants(row, user: User):
    return [
        p
        for p in Flow.model_validate(row["flow"]).people
        if p.uid == user.user_id and p.college == user.college_id
    ]


async def journeys(user: User):
    rows = await repo.own(user.user_id, user.college_id)
    return [
        Journey(
            reference=p.reference,
            status=p.status,
            created_at=p.history[0].at,
            title=r["flow"]["plan"]["title"],
            slug=r["programme_slug"],
            intake="application",
            history=p.history,
        )
        for r in rows
        for p in participants(r, user)
    ]


async def tickets(user: User):
    rows = await repo.own(user.user_id, user.college_id)
    return [
        Ticket(
            reference=r["reference"],
            org=r["org"],
            title=r["flow"]["plan"]["title"],
            starts=r["flow"]["plan"]["starts"],
            phase=r["flow"]["phase"],
            version=r["flow"]["version"],
            participant=Participant(**p.model_dump(include=set(Participant.model_fields))),
        )
        for r in rows
        for p in participants(r, user)
    ]


def session_minute() -> str:
    return stamp()[:16]


def advance(f: Flow, c: Command, level: str):
    if c.action == "decline":
        if level not in (OPS, "owner") or f.phase not in ("reviewing", "endorsed"):
            raise deny()
        f.phase = "declined"
        return
    source, required, target = TRANSITIONS[c.action]
    if level != required:
        raise deny()
    if f.phase != source and not (c.action == "draft" and f.phase == "draft"):
        raise conflict()
    if c.action == "draft":
        f.plan = c.plan
    if c.action in ("draft", "publish"):
        try:
            if (
                not f.plan
                or f.plan.deadline < stamp()[:10]
                or f.plan.deadline >= f.plan.starts[:10]
            ):
                raise ValueError
            datetime.fromisoformat(f.plan.deadline)
            datetime.fromisoformat(f.plan.starts)
        except ValueError as exc:
            raise NetworkError(
                422,
                "schedule",
                "Invalid schedule.",
                "Use a current deadline before the session day (UTC).",
            ) from exc
    if target == "running" and (
        not f.plan
        or f.plan.starts > session_minute()
        or any(p.status == "submitted" for p in f.people)
    ):
        raise conflict()
    f.phase = target


def participant_change(f: Flow, c: Command, level: str, p: Entry, user: User):
    if c.action == "feedback":
        if level != "student" or p.uid != user.user_id or p.college != user.college_id:
            raise deny()
        if not c.rating or p.rating or not p.present or f.phase != "closed":
            raise conflict()
        p.rating = c.rating
        p.feedback = c.note
    elif c.action in ("accept", "reject"):
        if level != OPS:
            raise deny()
        if f.phase != "published" or p.status != "submitted":
            raise conflict()
        p.status = "accepted" if c.action == "accept" else "declined"
        p.history.append(Change(at=stamp(), status=p.status))
    else:
        if level not in (OPS, "owner"):
            raise deny()
        if f.phase != "running" or p.status != "accepted" or p.completed:
            raise conflict()
        if c.action == "correct" and c.present is not None and c.note and c.present != p.present:
            p.present = c.present
        elif c.action == "complete" and p.present:
            p.completed = stamp()
            p.credential = secrets.token_urlsafe(24)
        else:
            raise conflict()


def issue(ref: str, result: Result):
    code = secrets.token_urlsafe(24)
    result.code = code
    result.expires = (datetime.now(UTC) + timedelta(seconds=QR_SECONDS)).isoformat()
    url = get_settings().public_frontend_url.rstrip("/") + "/workspace#" + ref + "." + code
    result.qr = segno.make_qr(url).png_data_uri(scale=5)
    return {"digest": hashlib.sha256(code.encode()).hexdigest(), "expires": result.expires}


def change(f: Flow, c: Command, level: str, user: User, result: Result):
    extra = {}
    title = c.action.capitalize()
    if c.action in TRANSITIONS or c.action == "decline":
        advance(f, c, level)
        title = f.phase.capitalize()
    elif c.action == "issue":
        if level not in (OPS, "owner") or f.phase != "running":
            raise deny()
        extra["scan"] = issue(result.reference, result)
        title = "Check-in opened"
    elif c.action == "message":
        if level == "student" or not c.note:
            raise deny()
    elif c.action == "remind":
        if level not in (OPS, "owner") or f.phase not in ("published", "running"):
            raise deny()
    else:
        p = next((p for p in f.people if p.reference == c.participant), None)
        if not p:
            raise conflict()
        participant_change(f, c, level, p, user)
        titles = {
            "accept": "Application accepted",
            "reject": "Application declined",
            "correct": "Attendance updated",
            "complete": "Completion approved",
            "feedback": "Feedback received",
        }
        return extra, [event(titles[c.action], p.uid, admin=True)]
    f.timeline.append(
        Event(
            at=stamp(),
            label=title,
            author="InteractUp" if level == OPS else "Partner",
            text=c.note if c.action == "message" else None,
        )
    )
    events = []
    if c.action in ("remind", "start", "close"):
        events.extend(
            event("Session reminder" if c.action == "remind" else "Programme · " + title, p.uid)
            for p in f.people
            if p.status == "accepted"
        )
    return extra, events


async def act(org: str, ref: str, c: Command, user: User):
    if user.role == "student":
        if c.action != "feedback":
            raise deny()
        row = await repo.student_case(ref, user.user_id, user.college_id)
        level = "student"
    else:
        level = await access(org, user)
        row = await repo.case(ref, org)
    if not row or row["org"] != org or (level == "student" and not await repo.organization(org)):
        raise deny()
    f = Flow.model_validate(row["flow"])
    if f.version != c.version:
        raise conflict()
    f.version += 1
    result = Result(reference=ref, version=f.version)
    extra, events = change(f, c, level, user, result)
    if c.action not in ("feedback", "accept", "reject", "correct", "complete"):
        events.append(event("Collaboration · " + f.timeline[-1].label, org=org, admin=True))
    label = c.action + " " + (c.participant or "")
    if c.action == "correct":
        label += f" {c.present} {c.note}"
    await repo.commit(org, ref, c.version, f, user.user_id, label, events, extra)
    return result


async def scan(ref: str, code: str, user: User):
    row = await repo.student_case(ref, user.user_id, user.college_id)
    qr = row.get("scan") if row else None
    if (
        not qr
        or not await repo.organization(row["org"])
        or qr["expires"] <= stamp()
        or not hmac.compare_digest(qr["digest"], hashlib.sha256(code.encode()).hexdigest())
    ):
        raise deny()
    f = Flow.model_validate(row["flow"])
    p = next(p for p in f.people if p.uid == user.user_id and p.college == user.college_id)
    if f.phase != "running" or p.present or p.status != "accepted":
        raise conflict()
    p.present = True
    f.version += 1
    await repo.commit(
        row["org"],
        ref,
        f.version - 1,
        f,
        user.user_id,
        "QR attendance " + p.reference,
        [event("Attendance recorded", p.uid)],
    )
    return Result(reference=ref, version=f.version)


async def certificate(code: str):
    from app.schemas.life import Certificate

    row = await repo.award(code)
    if row:
        for p in row["flow"]["people"]:
            if (
                p.get("credential") == code
                and p["completed"]
                and p["present"]
                and p["status"] == "accepted"
            ):
                return Certificate(
                    title=row["flow"]["plan"]["title"],
                    issuer=row.get("verified_issuer", row["organisation"]),
                    recipient=p["alias"],
                    awarded=p["completed"],
                    credential=code,
                )
    raise deny()
