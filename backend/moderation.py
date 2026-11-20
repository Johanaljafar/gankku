"""AI check that decides whether a photo / video thumbnail should be blurred until tapped.

Results are cached in MongoDB by URL. Unchecked URLs are classified in the background so feeds never wait;
the app asks again a few seconds later.
"""
import asyncio
import base64
import io
import json
import logging
import os
import re
import uuid
from typing import Optional
from datetime import datetime, timezone
from pathlib import Path

import httpx
import imageio_ffmpeg
from dotenv import load_dotenv
from emergentintegrations.llm.chat import ImageContent, LlmChat, UserMessage
from fastapi import APIRouter, Header, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from PIL import Image
from pydantic import BaseModel

load_dotenv(Path(__file__).parent / ".env")
log = logging.getLogger("moderation")

db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ.get("DB_NAME", "gankku")]
router = APIRouter()
SEM = asyncio.Semaphore(3)
IN_FLIGHT: set[str] = set()
TASKS: set[asyncio.Task] = set()  # strong refs so background checks aren't garbage-collected
ALLOWED_HOST = re.compile(r"^https://([a-z0-9-]+\.)*gankku\.sbs/", re.I)
VIDEO_RE = re.compile(r"\.(mp4|mov|webm|m4v)$", re.I)
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


async def video_frame(url: str) -> bytes:
    """Grab one frame ~1s into the video (reels come without thumbnails)."""
    proc = await asyncio.create_subprocess_exec(
        FFMPEG, "-loglevel", "error", "-ss", "1", "-i", url, "-frames:v", "1", "-vf", "scale=512:-2", "-f", "image2", "-c:v", "mjpeg", "pipe:1",
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
    )
    out, _ = await asyncio.wait_for(proc.communicate(), timeout=40)
    if not out:
        raise ValueError("no frame")
    return out

PROMPT = (
    "You moderate images for a general-audience social app. Answer ONLY with JSON "
    '{"sensitive": true|false, "category": "nudity"|"sexual"|"violence"|"gore"|"none"}. '
    "sensitive=true only for nudity, sexual content, graphic violence or gore."
)


async def classify(url: str) -> None:
    async with SEM:
        try:
            if VIDEO_RE.search(url):
                content = await video_frame(url)
            else:
                async with httpx.AsyncClient(timeout=20, follow_redirects=True) as c:
                    r = await c.get(url)
                    r.raise_for_status()
                content = r.content
            img = Image.open(io.BytesIO(content))
            img.seek(0)
            img = img.convert("RGB")
            img.thumbnail((512, 512))
            buf = io.BytesIO()
            img.save(buf, "JPEG", quality=80)
            chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"mod-{uuid.uuid4()}", system_message=PROMPT)
            chat.with_model("gemini", "gemini-3-flash-preview")
            # Non-streaming on purpose: a one-word internal decision, never shown to users.
            reply = await chat.send_message(UserMessage(text="Classify this image.", file_contents=[ImageContent(image_base64=base64.b64encode(buf.getvalue()).decode())]))
            m = re.search(r"\{.*\}", str(reply), re.S)
            out = json.loads(m.group(0)) if m else {}
            doc = {"sensitive": bool(out.get("sensitive")), "category": str(out.get("category") or "none")}
        except Exception as exc:  # unreadable media or AI outage: show it normally and skip it from now on
            log.warning("moderation failed for %s: %s", url, exc)
            doc = {"sensitive": False, "category": "unchecked", "failed": True}
        finally:
            IN_FLIGHT.discard(url)
        await db.media_moderation.update_one(
            {"url": url}, {"$set": {**doc, "url": url, "checked_at": datetime.now(timezone.utc)}}, upsert=True
        )


class CheckIn(BaseModel):
    urls: list[str]


@router.post("/moderation/check")
async def check(body: CheckIn, authorization: Optional[str] = Header(None)):
    """Returns {url: true|false} for checked media; unchecked ones are omitted and queued."""
    if not (authorization or "").startswith("Bearer ") or len(authorization) < 20:
        raise HTTPException(401, "Silakan masuk lagi")
    # Query strings are dropped so "?x=..." variants can't trigger fresh AI calls.
    urls = [u for u in dict.fromkeys(u.split("?")[0].split("#")[0] for u in body.urls) if ALLOWED_HOST.match(u)][:40]
    found = {d["url"]: d["sensitive"] async for d in db.media_moderation.find({"url": {"$in": urls}}, {"_id": 0})}
    for u in urls:
        if u not in found and u not in IN_FLIGHT:
            IN_FLIGHT.add(u)
            task = asyncio.create_task(classify(u))
            TASKS.add(task)
            task.add_done_callback(TASKS.discard)
    return {"results": found, "pending": [u for u in urls if u not in found]}
