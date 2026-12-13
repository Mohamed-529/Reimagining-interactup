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


async def provision(account: AuthRegisterRequest, partner: bool = False) -> str:
    if not mongo_manager.is_connected:
        raise RuntimeError("A persistent database is required.")
    uid = ("partner_" if partner else "operator_") + secrets.token_hex(16)
    await mongo_manager.create_user(
        user_id=uid,
        email=account.email,
        display_alias=account.display_alias,
        role="partner" if partner else "platform_admin",
        password_hash=hash_password(account.password),
    )
    return uid


def prompt() -> AuthRegisterRequest:
    if not sys.stdin.isatty():
        raise SystemExit("Run interactively from an authorised terminal.")
    email = input("New account email: ")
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
        uid = await provision(account, sys.argv[1:] == ["--partner"])
    except UserAlreadyExistsError:
        raise SystemExit("Account already exists. No permissions changed.") from None
    finally:
        await mongo_manager.disconnect()
    print("Created account ID", uid)


if __name__ == "__main__":
    if sys.argv[1:] not in ([], ["--partner"]):
        raise SystemExit("Usage: python -m app.provision_operator [--partner]")
    asyncio.run(main(prompt()))
