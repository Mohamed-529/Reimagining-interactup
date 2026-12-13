"""Local-only Playwright fixture. Never use as an application entrypoint."""

import asyncio
import os
import secrets
from unittest.mock import patch

import uvicorn

from app.core.auth import hash_password
from app.db.mongodb import MongoManager


async def serve() -> None:
    if os.environ.get("ENVIRONMENT") != "test":
        raise RuntimeError("Playwright requires test isolation.")
    # Generate a fresh database here. Never reuse a configured deployment database.
    name = "playwright_" + secrets.token_hex(12)
    os.environ["MONGODB_DB_NAME"] = name
    os.environ["MONGODB_URI"] = os.environ["TEST_MONGODB_URI"]
    store = MongoManager()
    await store.connect(os.environ["MONGODB_URI"], name, environment="test")
    try:
        await store.create_user(
            user_id="test_partner",
            email="partner@example.test",
            display_alias="Partner user",
            role="partner",
            password_hash=hash_password(os.environ["E2E_OPERATOR_PASSWORD"]),
        )
        await store.create_user(
            user_id="test_operator",
            email="operator@example.test",
            display_alias="Test operator",
            role="platform_admin",
            password_hash=hash_password(os.environ.pop("E2E_OPERATOR_PASSWORD")),
        )
        config = uvicorn.Config(
            "app.main:app", host="127.0.0.1", port=int(os.environ["E2E_API_PORT"]), access_log=False
        )
        # Advance only the scheduled start clock. QR expiry and auth use wall time.
        with patch("app.services.life.session_minute", return_value="2099-06-02T10:01"):
            await uvicorn.Server(config).serve()
    finally:
        await store.database.client.drop_database(name)
        await store.disconnect()


if __name__ == "__main__":
    asyncio.run(serve())
