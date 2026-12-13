"""Offline account creation for trusted deployment administrators only."""

import asyncio
import secrets
import sys
from getpass import getpass

from pydantic import ValidationError

from app.core.auth import hash_password
from app.core.config import get_settings
from app.db.mongodb import UserAlreadyExistsError, mongo_manager
from app.schemas.auth import AuthRegisterRequest


async def provision(account: AuthRegisterRequest) -> None:
    if not mongo_manager.is_connected:
        raise RuntimeError("A persistent database is required.")
    await mongo_manager.create_user(
        user_id="operator_" + secrets.token_hex(16),
        email=account.email,
        display_alias=account.display_alias,
        role="platform_admin",
        password_hash=hash_password(account.password),
    )


def prompt() -> AuthRegisterRequest:
    if not sys.stdin.isatty():
        raise SystemExit("Run interactively from an authorised terminal.")
    email = input("New operator email: ")
    alias = input("Display name: ")
    password = getpass("Password (12–128 characters): ")
    if password != getpass("Repeat password: "):
        raise SystemExit("Passwords did not match.")
    try:
        return AuthRegisterRequest(email=email, display_alias=alias, password=password)
    except ValidationError:
        raise SystemExit("Check the email, password length and display name.") from None


async def main(account: AuthRegisterRequest) -> None:
    settings = get_settings()
    await mongo_manager.connect(
        settings.mongodb_uri, settings.mongodb_db_name, environment=settings.environment
    )
    try:
        await provision(account)
    except UserAlreadyExistsError:
        raise SystemExit("Account already exists. No permissions changed.") from None
    finally:
        await mongo_manager.disconnect()
    print("Operator created. Sign in at /admin.")


if __name__ == "__main__":
    asyncio.run(main(prompt()))
