"""Phone push notifications via the Emergent managed relay.

gankku.sbs can't call us, so a background loop polls each registered user's notifications and
unread-message count and pushes what's new.
"""
import asyncio
import hashlib
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Awaitable, Callable, Optional

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

from moderation import db

load_dotenv(Path(__file__).parent / ".env")
log = logging.getLogger("push")

PUSH_BASE_URL = "https://integrations.emergentagent.com"
PUSH_KEY = os.environ.get("EMERGENT_PUSH_KEY", "placeholder")
POLL_SECONDS = 60
_client = httpx.AsyncClient(base_url=PUSH_BASE_URL, headers={"X-Push-Key": PUSH_KEY}, timeout=10.0)
router = APIRouter()
Wo = Callable[..., Awaitable[dict]]
_wo: Optional[Wo] = None  # set when the poller starts


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def remember_session(token: str, user_id: str) -> None:
    """Called at login/register: the only moment WoWonder tells us for sure who owns a token."""
    await db.sessions.update_one({"_id": token_hash(token)}, {"$set": {"user_id": str(user_id), "at": datetime.now(timezone.utc)}}, upsert=True)


async def forget_session(token: str) -> None:
    await db.sessions.delete_one({"_id": token_hash(token)})
    await db.push_users.delete_many({"token_hash": token_hash(token)})


async def session_user(token: str) -> Optional[str]:
    doc = await db.sessions.find_one({"_id": token_hash(token)})
    return doc["user_id"] if doc else None


async def send_push(recipients: list[str], data: dict, idempotency_key: Optional[str] = None, _attempt: int = 0) -> None:
    if not recipients:
        return
    payload: dict = {"recipients": recipients[:100], "data": data}
    if idempotency_key:
        payload["$idempotency_key"] = idempotency_key
    resp = await _client.post("/api/v1/push/trigger", json=payload)
    if resp.status_code == 401:
        raise HTTPException(500, "EMERGENT_PUSH_KEY missing or invalid")
    code = resp.json().get("code", "") if resp.headers.get("content-type", "").startswith("application/json") else ""
    if code == "idempotency_key_in_progress" and idempotency_key and _attempt < 3:
        await asyncio.sleep(3)
        return await send_push(recipients, data, idempotency_key, _attempt + 1)
    if code in ("insufficient_credits", "integration_disabled", "daily_limit_reached"):
        log.warning("Push paused: %s (%s): %s", code, resp.status_code, resp.json().get("message", ""))
        return
    if resp.status_code >= 500:
        raise HTTPException(502, "Push provider unavailable")
    resp.raise_for_status()


class RegisterPushBody(BaseModel):
    user_id: str
    platform: str
    device_token: str


@router.post("/register-push", status_code=201)
async def register_push(body: RegisterPushBody, authorization: Optional[str] = Header(None)):
    token = (authorization or "")[7:] if (authorization or "").startswith("Bearer ") else ""
    owner = await session_user(token) if token else None
    if token and not owner and _wo:
        # Sessions from before this release: confirm the owner from the token's own notifications.
        try:
            notes = (await _wo("get-general-data", {"fetch": "notifications"}, token)).get("notifications") or []
            ids = {str(n.get("recipient_id")) for n in notes if isinstance(n, dict) and n.get("recipient_id")}
            if ids == {body.user_id}:
                owner = body.user_id
                await remember_session(token, owner)
        except Exception:  # site error or timeout: just can't confirm yet
            pass
    # Only the verified owner of the token may attach devices to a user id. 403 (not 401) so the app doesn't sign out.
    if not owner or owner != body.user_id:
        raise HTTPException(403, "Notifikasi belum bisa diaktifkan, silakan masuk ulang")
    if body.platform not in ("android", "ios"):
        raise HTTPException(400, "Platform tidak didukung")
    resp = await _client.post("/api/v1/push/users/register", json=body.model_dump())
    if resp.status_code == 401:
        raise HTTPException(500, "EMERGENT_PUSH_KEY missing or invalid")
    if resp.status_code >= 500:
        raise HTTPException(502, "Push provider unavailable")
    resp.raise_for_status()
    await db.push_users.update_one(
        {"token_hash": token_hash(token)},
        {"$set": {"token_hash": token_hash(token), "token": token, "user_id": owner, "updated_at": datetime.now(timezone.utc)}},
        upsert=True,
    )
    return {"status": "registered"}


def notif_url(n: dict) -> str:
    if n.get("post_id"):
        return f"/post/{n['post_id']}"
    if n.get("notifier", {}).get("id"):
        return f"/user/{n['notifier']['id']}"
    return "/(tabs)/notifications"


async def poll_once(wo: Wo, norm_notification: Callable[[dict], dict]) -> None:
    async for u in db.push_users.find({}):
        try:
            data = await wo("get-general-data", {"fetch": "notifications,count_new_messages"}, u["token"])
        except HTTPException as exc:
            if exc.status_code == 401:  # session ended on the site
                await db.push_users.delete_one({"_id": u["_id"]})
            continue
        except Exception as exc:
            log.warning("push poll failed for %s: %s", u["user_id"], exc)
            continue
        notes = [norm_notification(n) for n in data.get("notifications") or [] if isinstance(n, dict)]
        last_id = int(u.get("last_notif_id") or 0)
        newest = max([int(n["id"] or 0) for n in notes] or [last_id])
        msgs = int(data.get("count_new_messages") or 0)
        first_run = "last_notif_id" not in u  # don't replay old history on the first poll
        if not first_run:
            for n in sorted((n for n in notes if int(n["id"] or 0) > last_id and not n["seen"]), key=lambda n: int(n["id"]))[:5]:
                try:
                    await send_push([u["user_id"]], {"title": n["notifier"].get("name") or "Gankku", "message": n["text"], "action_url": notif_url(n)},
                                    idempotency_key=f"n-{u['user_id']}-{n['id']}")
                except Exception as exc:
                    log.warning("push send failed: %s", exc)
            if msgs > int(u.get("last_msg_count") or 0):
                try:
                    await send_push([u["user_id"]], {"title": "Pesan baru", "message": f"Anda punya {msgs} pesan belum dibaca", "action_url": "/(tabs)/chats"},
                                    idempotency_key=f"m-{u['user_id']}-{newest}-{msgs}")
                except Exception as exc:
                    log.warning("push send failed: %s", exc)
        await db.push_users.update_one({"_id": u["_id"]}, {"$set": {"last_notif_id": newest, "last_msg_count": msgs}})


async def poll_forever(wo: Wo, norm_notification: Callable[[dict], dict]) -> None:
    global _wo
    _wo = wo
    while True:
        try:
            await poll_once(wo, norm_notification)
        except Exception as exc:
            log.warning("push loop error: %s", exc)
        await asyncio.sleep(POLL_SECONDS)
