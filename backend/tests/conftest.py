"""Pytest fixtures for isolated async FastAPI testing."""

from __future__ import annotations

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.security import limiter
from app.db.mongodb import mongo_manager
from app.main import app


@pytest.fixture(autouse=True)
def reset_state() -> None:
    """Ensure hermetic in-memory DB and rate-limiter buckets between tests."""
    mongo_manager.clear_memory()
    limiter._storage.reset()


@pytest.fixture
async def async_client() -> AsyncIterator[AsyncClient]:
    """Return an async HTTPX client wired directly to the FastAPI ASGI app."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client
