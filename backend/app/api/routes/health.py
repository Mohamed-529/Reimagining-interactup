"""Health and readiness endpoints."""

from fastapi import APIRouter

from app.core.config import get_settings
from app.core.security import SD_JWT_ALGORITHM
from app.db.mongodb import mongo_manager
from app.schemas.passport import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def get_health() -> HealthResponse:
    """Return service status, MongoDB connectivity, storage mode, and SD-JWT algorithm."""
    settings = get_settings()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
        mongodb_connected=mongo_manager.is_connected,
        storage_backend=mongo_manager.storage_backend,
        sd_jwt_algorithm=SD_JWT_ALGORITHM,
    )
