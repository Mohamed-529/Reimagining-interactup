"""FastAPI application entry point with strict CORS, SlowAPI, Motor lifespan & log redaction."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIASGIMiddleware
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api.routes.auth import router as auth_router
from app.api.routes.colleges import router as colleges_router
from app.api.routes.health import router as health_router
from app.api.routes.life import router as life_router
from app.api.routes.network import router as network_router
from app.api.routes.passport import router as passport_router
from app.api.routes.speaker_booth import router as speaker_booth_router
from app.api.routes.students import router as students_router
from app.core.config import Settings, get_settings
from app.core.security import install_privacy_log_filters, limiter
from app.db.mongodb import (
    CollegeAlreadyExistsError,
    CollegeNotFoundError,
    StorageUnavailableError,
    StudentNotFoundError,
    mongo_manager,
)
from app.repositories.directory import prepare_directory
from app.services.notifications import worker

logger = logging.getLogger("app.http")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Manage Motor async MongoDB connection lifecycle."""
    settings: Settings = getattr(app.state, "settings", None) or get_settings()
    await mongo_manager.connect(
        mongodb_uri=settings.mongodb_uri,
        db_name=settings.mongodb_db_name,
        environment=settings.environment,
        allow_in_memory_fallback=settings.allow_in_memory_fallback,
    )
    try:
        if mongo_manager.is_connected:
            await prepare_directory(mongo_manager.database)
        task = asyncio.create_task(worker()) if mongo_manager.is_connected else None
        try:
            yield
        finally:
            if task:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
    finally:
        await mongo_manager.disconnect()


def _sanitize_validation_errors(raw_errors: tuple[Any, ...] | list[Any]) -> list[dict[str, Any]]:
    """Strip raw input values and private_*/password field names from 422 validation responses."""
    sanitized: list[dict[str, Any]] = []
    for err in raw_errors:
        loc_items = [
            "[redacted]"
            if isinstance(part, str) and (part.startswith("private_") or "password" in part.lower())
            else part
            for part in err.get("loc", ())
        ]
        msg = str(err.get("msg", "Validation error"))
        if "private_" in msg.lower():
            msg = "Restricted or invalid claim parameter."
        sanitized.append(
            {
                "type": err.get("type", "validation_error"),
                "loc": loc_items,
                "msg": msg,
            }
        )
    return sanitized


class _SecurityHeadersMiddleware:
    """Zero-buffering pure ASGI middleware attaching baseline HTTP security headers."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def _send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["X-Content-Type-Options"] = "nosniff"
                headers["X-Frame-Options"] = "DENY"
                headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
                headers["Cache-Control"] = "no-store"
            await send(message)

        await self.app(scope, receive, _send_with_headers)


def create_app(settings_override: Settings | None = None) -> FastAPI:
    """Create and configure the hardened FastAPI application."""
    install_privacy_log_filters()
    settings = settings_override or get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
        docs_url="/docs" if settings.environment != "production" else None,
        redoc_url="/redoc" if settings.environment != "production" else None,
    )

    # Store active settings on app state for lifespan & readiness checks
    app.state.settings = settings

    # SlowAPI rate-limiting state and pure-ASGI middleware (zero SSE TaskGroup overhead)
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    app.add_middleware(SlowAPIASGIMiddleware)

    @app.exception_handler(StudentNotFoundError)
    async def student_not_found_exception_handler(
        _request: Request,
        _exc: StudentNotFoundError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "Student profile not found."},
        )

    @app.exception_handler(CollegeNotFoundError)
    async def college_not_found_exception_handler(
        _request: Request,
        _exc: CollegeNotFoundError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "College workspace not found."},
        )

    @app.exception_handler(CollegeAlreadyExistsError)
    async def college_exists_exception_handler(
        _request: Request,
        _exc: CollegeAlreadyExistsError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": "A college workspace with this slug already exists."},
        )

    @app.exception_handler(PyMongoError)
    @app.exception_handler(StorageUnavailableError)
    async def storage_unavailable_exception_handler(
        _request: Request,
        _exc: StorageUnavailableError | PyMongoError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": "Persistent storage is currently unavailable."},
        )

    @app.exception_handler(RequestValidationError)
    async def sanitized_validation_exception_handler(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        safe_detail = _sanitize_validation_errors(exc.errors())
        logger.warning(
            "Validation rejected on %s %s (%d error(s))",
            request.method,
            request.url.path,
            len(safe_detail),
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={"detail": safe_detail},
        )

    # Strict CORS locked to configured origins (no wildcard '*')
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Accept", "X-CSRF-Token"],
    )

    app.add_middleware(_SecurityHeadersMiddleware)

    api_prefix = "/api/v1"
    app.include_router(auth_router, prefix=api_prefix)
    app.include_router(colleges_router, prefix=api_prefix)
    app.include_router(health_router, prefix=api_prefix)
    app.include_router(network_router, prefix=api_prefix)
    app.include_router(life_router, prefix=api_prefix)
    app.include_router(passport_router, prefix=api_prefix)
    app.include_router(speaker_booth_router, prefix=api_prefix)
    app.include_router(students_router, prefix=api_prefix)

    return app


app = create_app()
