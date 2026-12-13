from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request

from app.api.routes.network import Applicant, Editor, NetworkRoute, Student
from app.core.auth import AuthenticatedUser, get_current_user, require_roles, verify_csrf
from app.core.security import limiter
from app.repositories import alerts
from app.repositories import life as repo
from app.schemas.life import (
    Alert,
    Certificate,
    Command,
    Link,
    Membership,
    Metrics,
    NewOrg,
    Organisation,
    OrgId,
    Person,
    Preferences,
    Proposal,
    Result,
    Scan,
    Ticket,
    Uid,
    Workspace,
)
from app.schemas.network import NetworkError, Receipt, Reference
from app.services import life

router = APIRouter(prefix="/life", route_class=NetworkRoute, tags=["Lifecycle"])
Reader = Annotated[AuthenticatedUser, Depends(require_roles("platform_admin", "partner"))]
Actor = Annotated[
    AuthenticatedUser,
    Depends(require_roles("platform_admin", "partner", "student", require_csrf=True)),
]
Partner = Annotated[AuthenticatedUser, Depends(require_roles("partner", require_csrf=True))]
Account = Annotated[AuthenticatedUser, Depends(get_current_user)]
Secure = Annotated[AuthenticatedUser, Depends(verify_csrf)]
RATE = "60/minute"


@router.get("/organizations")
async def organizations(user: Reader) -> list[Organisation]:
    return await repo.organizations(None if user.role == life.OPS else user.user_id)


@router.post("/organizations")
@limiter.limit(RATE)
async def create(request: Request, user: Editor, body: NewOrg) -> Result:
    org = await repo.create_org(body, user.user_id)
    return Result(reference=org, version=0)


@router.post("/{org}/disable")
@limiter.limit(RATE)
async def disable(request: Request, org: OrgId, user: Editor) -> Result:
    await repo.disable(org, None, user.user_id)
    return Result(reference=org, version=0)


@router.get("/{org}/members")
async def members(org: OrgId, user: Reader) -> list[Person]:
    if await life.access(org, user) == "member":
        raise life.deny()
    return await repo.members(org)


@router.post("/{org}/members")
@limiter.limit(RATE)
async def add(request: Request, org: OrgId, user: Editor, body: Membership) -> Result:
    await life.access(org, user)
    await repo.grant(org, body, user.user_id)
    return Result(reference=org, version=0)


@router.post("/{org}/revoke/{account}")
@limiter.limit(RATE)
async def revoke(request: Request, org: OrgId, account: Uid, user: Editor) -> Result:
    await repo.disable(org, account, user.user_id)
    return Result(reference=org, version=0)


@router.get("/{org}/cases")
async def cases(org: OrgId, user: Reader) -> list[Workspace]:
    level = await life.access(org, user)
    return [life.display(r, level) for r in await repo.cases(org)]


@router.post("/{org}/cases", status_code=201)
@limiter.limit("5/minute")
async def propose(request: Request, org: OrgId, user: Partner, body: Proposal) -> Receipt:
    await life.access(org, user)
    return await life.propose(org, user, body)


@router.post("/{org}/link")
@limiter.limit(RATE)
async def link(request: Request, org: OrgId, user: Editor, body: Link) -> Result:
    return await life.link(org, body, user)


@router.post("/{org}/cases/{ref}")
@limiter.limit(RATE)
async def act(request: Request, org: OrgId, ref: Reference, user: Actor, body: Command) -> Result:
    request.state.user_id = user.user_id
    request.state.entity_id = ref
    return await life.act(org, ref, body, user)


@router.get("/tickets")
async def tickets(user: Student) -> list[Ticket]:
    return await life.tickets(user)


@router.post("/scan/{ref}")
@limiter.limit("15/minute")
async def checkin(request: Request, ref: Reference, user: Applicant, body: Scan) -> Result:
    return await life.scan(ref, body.code, user)


@router.get("/preferences")
async def settings(user: Account) -> Preferences:
    return await alerts.preferences(user.user_id)


@router.post("/preferences")
@limiter.limit(RATE)
async def configure(request: Request, user: Secure, body: Preferences) -> Preferences:
    return await alerts.preferences(user.user_id, body)


@router.get("/alerts")
async def inbox(user: Account) -> list[Alert]:
    orgs = await repo.organizations(user.user_id) if user.role == "partner" else []
    return await alerts.inbox(user.user_id, user.role == life.OPS, [o["org"] for o in orgs])


@router.post("/read")
@limiter.limit(RATE)
async def read(request: Request, user: Secure) -> Result:
    await alerts.read(user.user_id)
    return Result(reference="read", version=0)


@router.get("/impact")
async def impact(user: Reader, start: date, end: date, org: OrgId | None = None) -> Metrics:
    if org:
        await life.access(org, user)
    elif user.role != life.OPS:
        raise life.deny()
    if start > end or end == date.max:
        raise NetworkError(422, "range", "Invalid dates.", "Select a valid reporting window.")
    return await repo.metrics(org, start.isoformat(), (end + timedelta(days=1)).isoformat())


@router.get("/certificate/{code}")
@limiter.limit("30/minute")
async def certificate(
    request: Request, code: Annotated[str, Path(pattern="^[a-zA-Z0-9_-]{32}$")]
) -> Certificate:
    return await life.certificate(code)
