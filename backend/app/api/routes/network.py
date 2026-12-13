"""Network HTTP contracts. No session identity is used for public enquiries."""

import json
import logging
import secrets
from time import monotonic
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from starlette.responses import Response

from app.core.auth import AuthenticatedUser, require_roles
from app.core.security import limiter
from app.repositories import network as repo
from app.schemas.network import (
    Application,
    Decision,
    Enquiry,
    Journey,
    Kind,
    NetworkError,
    Outcome,
    Programme,
    Receipt,
    Record,
    Reference,
    Slug,
)
from app.services import network

logger = logging.getLogger("app.network")
OPERATOR_RATE = "60/minute"
BRIEF_RATE = "5/minute"
APPLY_RATE = "10/minute"


class NetworkRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def traced(request: Request) -> Response:
            start = monotonic()
            request_id = secrets.token_hex(12)
            try:
                result = await handler(request)
            except NetworkError as exc:
                result = JSONResponse(exc.problem.model_dump(), status_code=exc.status)
            result.headers["X-Request-ID"] = request_id
            logger.info(
                json.dumps(
                    dict(
                        request_id=request_id,
                        event=self.name,
                        status=result.status_code,
                        user_id=getattr(request.state, "user_id", None),
                        entity_id=getattr(request.state, "entity_id", None),
                        duration_ms=round((monotonic() - start) * 1000, 2),
                    )
                )
            )
            return result

        return traced


router = APIRouter(tags=["network"], route_class=NetworkRoute)
Operator = Annotated[AuthenticatedUser, Depends(require_roles("platform_admin"))]
Editor = Annotated[AuthenticatedUser, Depends(require_roles("platform_admin", require_csrf=True))]
Applicant = Annotated[AuthenticatedUser, Depends(require_roles("student", require_csrf=True))]
Student = Annotated[AuthenticatedUser, Depends(require_roles("student"))]


@router.get("/opportunities")
async def directory() -> list[Programme]:
    return await repo.programmes()


@router.get("/opportunities/{slug}")
async def detail(slug: Slug) -> Programme:
    return await network.detail(slug)


@router.get("/admin/opportunities")
async def editorial_queue(_user: Operator) -> list[Programme]:
    return await repo.programmes(editorial=True)


@router.post("/admin/opportunities")
@limiter.limit(OPERATOR_RATE)
async def publish(request: Request, payload: Programme, user: Editor) -> Programme:
    request.state.user_id = user.user_id
    request.state.entity_id = payload.slug
    return await network.publish(payload, user)


@router.post("/enquiries", status_code=201)
@limiter.limit(BRIEF_RATE)
async def submit_enquiry(request: Request, payload: Enquiry) -> Receipt:
    origin = request.headers.get("origin")
    if origin and origin not in request.app.state.settings.cors_origin_list:
        raise NetworkError(403, "origin", "Untrusted origin.", "Use the collaboration page.")
    result = await network.enquire(payload)
    request.state.entity_id = result.reference
    return result


@router.post("/opportunities/{slug}/applications", status_code=201)
@limiter.limit(APPLY_RATE)
async def apply(request: Request, slug: Slug, payload: Application, user: Applicant) -> Receipt:
    request.state.user_id = user.user_id
    result = await network.apply(slug, payload, user)
    request.state.entity_id = result.reference
    return result


@router.get("/me/applications")
async def my_applications(user: Student) -> list[Journey]:
    from app.services.life import journeys

    rows = await repo.personal(user.user_id, user.college_id) + await journeys(user)
    return sorted(rows, key=lambda x: x.created_at, reverse=True)


@router.get("/admin/intake")
async def queue(
    _user: Operator, kind: Kind, offset: Annotated[int, Query(ge=0, le=1000000)] = 0
) -> list[Record]:
    return await network.queue(kind, offset)


@router.patch("/admin/intake/{reference}")
@limiter.limit(OPERATOR_RATE)
async def review(
    request: Request, reference: Reference, payload: Decision, user: Editor
) -> Outcome:
    request.state.user_id = user.user_id
    request.state.entity_id = reference
    return await network.review(reference, payload.status, user)
