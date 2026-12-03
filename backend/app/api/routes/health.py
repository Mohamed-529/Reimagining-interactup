"""Health and readiness endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse

from app.core.config import Settings, get_settings
from app.core.security import SD_JWT_ALGORITHM
from app.db.mongodb import mongo_manager
from app.schemas.passport import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def get_health(request: Request) -> HealthResponse | JSONResponse:
    """Return live readiness status, verifying MongoDB ping and failing with 503 when degraded."""
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()
    mongodb_reachable = await mongo_manager.ping()

    if settings.environment == "production":
        if not mongodb_reachable:
            payload = HealthResponse(
                status="unavailable",
                service=settings.app_name,
                version=settings.app_version,
                environment=settings.environment,
                mongodb_connected=False,
                storage_backend="mongodb-unavailable",
                sd_jwt_algorithm=SD_JWT_ALGORITHM,
            )
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content=payload.model_dump(),
            )
        return HealthResponse(
            status="ok",
            service=settings.app_name,
            version=settings.app_version,
            environment=settings.environment,
            mongodb_connected=True,
            storage_backend="mongodb-motor",
            sd_jwt_algorithm=SD_JWT_ALGORITHM,
        )

    if mongo_manager.is_connected:
        if not mongodb_reachable:
            payload = HealthResponse(
                status="unavailable",
                service=settings.app_name,
                version=settings.app_version,
                environment=settings.environment,
                mongodb_connected=False,
                storage_backend="mongodb-unavailable",
                sd_jwt_algorithm=SD_JWT_ALGORITHM,
            )
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content=payload.model_dump(),
            )
        return HealthResponse(
            status="ok",
            service=settings.app_name,
            version=settings.app_version,
            environment=settings.environment,
            mongodb_connected=True,
            storage_backend="mongodb-motor",
            sd_jwt_algorithm=SD_JWT_ALGORITHM,
        )

    if mongo_manager.in_memory_enabled and settings.allow_in_memory_fallback:
        return HealthResponse(
            status="ok",
            service=settings.app_name,
            version=settings.app_version,
            environment=settings.environment,
            mongodb_connected=False,
            storage_backend="in-memory-fallback",
            sd_jwt_algorithm=SD_JWT_ALGORITHM,
        )

    payload = HealthResponse(
        status="unavailable",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
        mongodb_connected=False,
        storage_backend="mongodb-unavailable",
        sd_jwt_algorithm=SD_JWT_ALGORITHM,
    )
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content=payload.model_dump(),
    )
