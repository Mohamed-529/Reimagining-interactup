"""Pytest fixtures for isolated async FastAPI testing."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator

# Explicitly opt into test-mode in-memory storage and a 32+ char test secret before importing app
os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("ALLOW_IN_MEMORY_FALLBACK", "true")
os.environ.setdefault(
    "SESSION_SECRET",
    "pytest-only-ephemeral-session-secret-minimum-32-chars",
)

import pytest  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402

from app.core.security import limiter  # noqa: E402
from app.db.mongodb import mongo_manager  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def reset_state() -> None:
    """Ensure hermetic in-memory DB and rate-limiter buckets between tests."""
    mongo_manager.enable_in_memory_for_test()
    limiter._storage.reset()


@pytest.fixture
async def async_client() -> AsyncIterator[AsyncClient]:
    """Return an async HTTPX client wired over HTTPS to honor Secure HttpOnly cookies."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="https://testserver") as client:
        yield client
