"""Durable worker. A provider acknowledgement means accepted, never delivered."""

import asyncio
import logging
import os

import httpx
from pymongo.errors import PyMongoError

from app.repositories import alerts

MAX_ATTEMPTS = 5


async def send(client: httpx.AsyncClient, email: str, key: str) -> str:
    secret = os.getenv("RESEND_API_KEY")
    sender = os.getenv("INTERACTUP_MAIL_FROM")
    if not secret or not sender:
        return "unconfigured"
    try:
        result = await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": "Bearer " + secret, "Idempotency-Key": key},
            json={
                "from": sender,
                "to": [email],
                "subject": "InteractUp activity",
                "text": "Sign in to your InteractUp workspace to view an update.",
            },
        )
        if result.is_success and isinstance(result.json(), dict) and result.json().get("id"):
            return "accepted"
        if result.status_code in (408, 429) or result.status_code >= 500:
            return "retry"
        return "failed"
    except (httpx.HTTPError, ValueError):
        return "retry"


async def drain():
    await alerts.fanout()
    async with httpx.AsyncClient(timeout=8) as client:
        for _ in range(50):
            job = await alerts.claim()
            if not job:
                break
            email = await alerts.address(job["uid"], job["org"])
            state = await send(client, email, job["_id"]) if email else "off"
            attempts = job["attempts"] + int(state != "unconfigured")
            if state == "retry" and attempts >= MAX_ATTEMPTS:
                state = "failed"
            await alerts.finish(job["_id"], job["lease"], state, attempts)


async def worker():
    while True:
        try:
            await drain()
        except PyMongoError:
            logging.getLogger("app.delivery").warning('{"event":"outbox_database_retry"}')
        await asyncio.sleep(5)
