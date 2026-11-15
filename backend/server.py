"""Gankku mobile backend: a thin proxy in front of the WoWonder API v2 at WOWONDER_URL.

The WoWonder server_key stays on this server; the app only holds the user's
WoWonder access_token (sent as `Authorization: Bearer <token>`).
"""
import asyncio
import base64
import html
import logging
from datetime import datetime, timezone

from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
import os
import re
from pathlib import Path
from typing import Any, Optional

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from pydantic import BaseModel
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

WOWONDER_URL = os.environ['WOWONDER_URL'].rstrip('/')

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)
logging.getLogger("httpx").setLevel(logging.WARNING)  # URLs carry user access tokens

ERROR_ID = {
    "password is incorrect": "Password salah",
    "username not found": "Username tidak ditemukan",
    "username is already taken": "Username sudah dipakai",
    "email is already taken": "Email sudah terdaftar",
    "this e-mail is already in use": "Email sudah terdaftar",
    "password not match": "Konfirmasi password tidak sama",
    "invalid email": "Format email tidak valid",
    "post not found": "Post tidak ditemukan",
    "group not found": "Grup tidak ditemukan",
    "page not found": "Halaman tidak ditemukan",
    "user not found": "Pengguna tidak ditemukan",
}


def translate(text: str) -> str:
    low = text.lower()
    for k, v in ERROR_ID.items():
        if k in low:
            return v
    return text

app = FastAPI()


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


api_router = APIRouter(prefix="/api")
http = httpx.AsyncClient(timeout=30.0, follow_redirects=True)


def server_key() -> str:
    key = os.environ.get('WOWONDER_SERVER_KEY', '')
    if not key:
        raise HTTPException(503, "Server key WoWonder belum diatur")
    return key


def token_from(authorization: Optional[str]) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Silakan masuk terlebih dahulu")
    return authorization.split(" ", 1)[1].strip()


async def wo(endpoint: str, data: dict, token: Optional[str] = None, files=None) -> dict:
    params = {"access_token": token} if token else None
    payload = {"server_key": server_key(), **{k: v for k, v in data.items() if v is not None}}
    body = None
    for attempt in range(2):  # one retry when a pooled connection to the site has gone stale
        try:
            res = await http.post(f"{WOWONDER_URL}/api/{endpoint}", params=params, data=payload, files=files)
            body = res.json()
            break
        except ValueError:
            break
        except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout, httpx.RemoteProtocolError) as exc:
            # Safe to retry: the request never reached the site (or the idle connection was closed).
            logger.warning("WoWonder %s attempt %d failed: %s", endpoint, attempt + 1, exc)
        except httpx.HTTPError as exc:
            logger.error("WoWonder %s failed: %s", endpoint, exc)
            break
    if body is None:
        raise HTTPException(502, "Tidak dapat terhubung ke server Gankku")
    if str(body.get("api_status")) != "200":
        err = body.get("errors") or {}
        text = err.get("error_text") if isinstance(err, dict) else str(err)
        text = text or "Terjadi kesalahan"
        low = text.lower()
        status = 401 if "access_token" in low or "not logged" in low else 404 if "not found" in low and "username" not in low else 400
        raise HTTPException(status, translate(text))
    return body


# ---------- normalizers ----------
TAG_RE = re.compile(r"<[^>]+>")


def clean_text(value: Any) -> str:
    if not value:
        return ""
    text = str(value).replace("<br>", "\n").replace("<br/>", "\n").replace("<br />", "\n")
    text = TAG_RE.sub("", text)
    text = re.sub(r"\[a\](.*?)\[/a\]", lambda m: html.unescape(m.group(1)), text)
    text = re.sub(r"@\[(\d+)\]", "", text)
    text = re.sub(r"#\[(\d+)\]", "", text)
    return html.unescape(text).strip()


def to_int(v: Any) -> int:
    try:
        return int(v)
    except (TypeError, ValueError):
        return 0


def norm_user(u: Any) -> dict:
    u = u if isinstance(u, dict) else {}
    details = u.get("details") if isinstance(u.get("details"), dict) else {}
    name = u.get("name") or " ".join(x for x in [u.get("first_name"), u.get("last_name")] if x) or u.get("username") or ""
    return {
        "id": str(u.get("user_id") or u.get("id") or ""),
        "username": u.get("username") or "",
        "name": clean_text(name),
        "avatar": u.get("avatar") or "",
        "cover": u.get("cover") or "",
        "about": clean_text(u.get("about")),
        "verified": str(u.get("verified")) == "1",
        "is_following": to_int(u.get("is_following")),
        "post_count": to_int(details.get("post_count")),
        "followers_count": to_int(details.get("followers_count")),
        "following_count": to_int(details.get("following_count")),
    }


def norm_post(p: dict) -> dict:
    images = []
    for m in p.get("photo_multi") or []:
        if isinstance(m, dict) and m.get("image"):
            images.append(m["image"])
    for m in p.get("photo_album") or []:
        if isinstance(m, dict) and m.get("image") and m["image"] not in images:
            images.append(m["image"])
    pf = p.get("postFile_full") or p.get("postFile") or ""
    if not images and pf and re.search(r"\.(jpe?g|png|gif|webp)(\?|$)", pf, re.I):
        images.append(pf)
    if not images and p.get("postPhoto"):
        images.append(p.get("postPhoto"))
    reaction = p.get("reaction") if isinstance(p.get("reaction"), dict) else {}
    count = to_int(reaction.get("count")) if reaction else to_int(p.get("post_likes"))
    is_reacted = bool(reaction.get("is_reacted")) if reaction else bool(p.get("is_liked"))
    return {
        "id": str(p.get("post_id") or p.get("id") or ""),
        "text": clean_text(p.get("postText") or p.get("Orginaltext")),
        "images": images,
        "time": to_int(p.get("time")),
        "time_text": p.get("post_time") or "",
        "author": norm_user(p.get("publisher")),
        "reactions_count": count,
        "is_reacted": is_reacted,
        "reaction_type": str(reaction.get("type") or "") if reaction else "",
        "comments_count": to_int(p.get("post_comments")),
        "shares_count": to_int(p.get("post_shares")),
        "url": p.get("url") or "",
        "is_saved": bool(p.get("is_post_saved")),
        "video": pf if re.search(r"\.(mp4|mov|webm|m4v)(\?|$)", pf, re.I) else "",
        "video_thumb": p.get("postFileThumb") or "",
    }


def norm_comment(c: dict) -> dict:
    return {
        "id": str(c.get("id") or ""),
        "text": clean_text(c.get("Orginaltext") or c.get("text")),
        "time": to_int(c.get("time")),
        "author": norm_user(c.get("publisher")),
    }


NOTIF_ID = {
    "following": "mulai mengikuti Anda",
    "reaction": "menanggapi post Anda",
    "liked_post": "menyukai post Anda",
    "wondered_post": "menanggapi post Anda",
    "comment": "mengomentari post Anda",
    "comment_reply": "membalas komentar Anda",
    "liked_comment": "menyukai komentar Anda",
    "comment_mention": "menyebut Anda dalam komentar",
    "post_mention": "menyebut Anda dalam post",
    "shared_post": "membagikan post Anda",
    "share_post": "membagikan post Anda",
    "visited_profile": "mengunjungi profil Anda",
    "viewed_story": "melihat story Anda",
    "profile_wall_post": "menulis di linimasa Anda",
    "joined_group": "bergabung dengan grup Anda",
    "liked_page": "menyukai halaman Anda",
    "accepted_request": "menerima permintaan Anda",
    "accepted_invite": "menerima undangan Anda",
    "invited_page": "mengundang Anda menyukai halaman",
    "added_you_to_group": "menambahkan Anda ke grup",
    "requested_to_join_group": "ingin bergabung ke grup Anda",
    "remaining": "mengirim notifikasi",
}


def norm_notification(n: dict) -> dict:
    ntype = n.get("type") or ""
    return {
        "id": str(n.get("id") or ""),
        "type": ntype,
        "text": NOTIF_ID.get(ntype) or clean_text(n.get("type_text") or n.get("text")),
        "time": to_int(n.get("time")),
        "seen": str(n.get("seen")) not in ("0", "", "None"),
        "post_id": str(n.get("post_id") or "") if str(n.get("post_id") or "0") != "0" else "",
        "notifier": norm_user(n.get("notifier")),
    }


# ---------- models ----------
class LoginIn(BaseModel):
    username: str
    password: str


class RegisterIn(BaseModel):
    username: str
    email: str
    password: str
    confirm_password: str
    gender: str = "male"


class ReactIn(BaseModel):
    reaction: Optional[str] = "1"


class CommentIn(BaseModel):
    text: str


# ---------- routes ----------
@api_router.get("/")
async def root():
    return {"message": "Gankku API", "site": WOWONDER_URL}


@api_router.post("/auth/login")
async def login(body: LoginIn):
    data = await wo("auth", {"username": body.username, "password": body.password, "device_type": "phone"})
    if not data.get("access_token"):
        raise HTTPException(400, data.get("message") or "Akun memerlukan verifikasi")
    return {"access_token": data["access_token"], "user_id": str(data.get("user_id"))}


@api_router.post("/auth/register")
async def register(body: RegisterIn):
    data = await wo("create-account", {**body.model_dump(), "device_type": "phone"})
    if not data.get("access_token"):
        return {"access_token": None, "user_id": str(data.get("user_id") or ""),
                "message": data.get("message") or "Silakan cek email untuk aktivasi akun"}
    return {"access_token": data["access_token"], "user_id": str(data.get("user_id"))}


@api_router.post("/auth/logout")
async def logout(authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    try:
        await wo("delete-access-token", {}, token)
    except HTTPException:
        pass
    return {"ok": True}


@api_router.get("/feed")
async def feed(after_post_id: Optional[str] = None, limit: int = Query(15, ge=1, le=50),
               authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("posts", {"type": "get_news_feed", "limit": limit, "after_post_id": after_post_id}, token)
    return {"posts": [norm_post(p) for p in data.get("data") or [] if isinstance(p, dict)]}


@api_router.get("/users/{user_id}/posts")
async def user_posts(user_id: str, after_post_id: Optional[str] = None, limit: int = Query(15, ge=1, le=50),
                     authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("posts", {"type": "get_user_posts", "id": user_id, "limit": limit,
                              "after_post_id": after_post_id}, token)
    return {"posts": [norm_post(p) for p in data.get("data") or [] if isinstance(p, dict)]}


@api_router.get("/reels")
async def reels(after_post_id: Optional[str] = None, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("posts", {"type": "get_random_videos", "limit": 10, "after_post_id": after_post_id}, token)
    raw = [p for p in data.get("data") or [] if isinstance(p, dict)]
    items = [norm_post(p) for p in raw]
    last_id = str(raw[-1].get("post_id") or raw[-1].get("id")) if raw else None
    # Only natively playable files; YouTube/Vimeo embeds are skipped.
    return {"reels": [r for r in items if r["video"]], "next": last_id if len(raw) >= 10 else None}


POPULAR_CACHE: dict = {}  # token -> (timestamp, reels); ranking refreshes every 2 minutes


@api_router.get("/reels/popular")
async def popular_reels(authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    now = datetime.now(timezone.utc).timestamp()
    cached = POPULAR_CACHE.get(token)
    if cached and now - cached[0] < 120:
        return {"reels": cached[1]}
    found: dict = {}
    after = None
    for _ in range(3):  # scan up to the 30 newest public videos
        data = await wo("posts", {"type": "get_random_videos", "limit": 10, "after_post_id": after}, token)
        raw = [p for p in data.get("data") or [] if isinstance(p, dict)]
        for p in raw:
            r = norm_post(p)
            if r["video"]:
                found[r["id"]] = r
        if len(raw) < 10:
            break
        after = str(raw[-1].get("post_id") or raw[-1].get("id"))
    ranked = sorted(found.values(), key=lambda r: (r["reactions_count"], r["comments_count"], r["time"]), reverse=True)
    POPULAR_CACHE[token] = (now, ranked[:10])
    if len(POPULAR_CACHE) > 500:
        POPULAR_CACHE.clear()
    return {"reels": ranked[:10]}


@api_router.get("/posts/{post_id}")
async def get_post(post_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get-post-data", {"post_id": post_id, "fetch": "post_data"}, token)
    return norm_post(data.get("post_data") or {})


@api_router.post("/posts")
async def create_post(text: str = Form(""), privacy: str = Form("0"), photo: Optional[UploadFile] = File(None),
                      video: Optional[UploadFile] = File(None),
                      group_id: Optional[str] = Form(None), page_id: Optional[str] = Form(None),
                      authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if not text.strip() and not photo and not video:
        raise HTTPException(400, "Tulis sesuatu atau tambahkan foto")
    files = None
    if video:
        content = await video.read()
        files = [("postFile", (video.filename or "reel.mp4", content, video.content_type or "video/mp4"))]
    elif photo:
        content = await photo.read()
        files = [("postPhotos[]", (photo.filename or "photo.jpg", content, photo.content_type or "image/jpeg"))]
    data = await wo("new_post", {"postText": text, "postPrivacy": privacy, "group_id": group_id or None,
                              "page_id": page_id or None}, token, files=files)
    post = data.get("post_data")
    return norm_post(post) if isinstance(post, dict) else {"ok": True}


@api_router.delete("/posts/{post_id}")
async def delete_post(post_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    await wo("post-actions", {"post_id": post_id, "action": "delete"}, token)
    return {"ok": True}


@api_router.post("/posts/{post_id}/save")
async def save_post(post_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("post-actions", {"post_id": post_id, "action": "save"}, token)
    return {"saved": data.get("action") == "saved post"}


@api_router.get("/saved")
async def saved(after_post_id: Optional[str] = None, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("posts", {"type": "saved", "limit": 30, "after_post_id": after_post_id}, token)
    return {"posts": [norm_post(p) for p in data.get("data") or [] if isinstance(p, dict)]}


@api_router.post("/posts/{post_id}/react")
async def react(post_id: str, body: ReactIn, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("post-actions", {"post_id": post_id, "action": "reaction", "reaction": body.reaction}, token)
    return {"action": data.get("action")}


@api_router.get("/posts/{post_id}/comments")
async def comments(post_id: str, offset: int = 0, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("comments", {"type": "fetch_comments", "post_id": post_id, "limit": 30, "offset": offset}, token)
    return {"comments": [norm_comment(c) for c in data.get("data") or [] if isinstance(c, dict)]}


@api_router.post("/posts/{post_id}/comments")
async def add_comment(post_id: str, body: CommentIn, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if not body.text.strip():
        raise HTTPException(400, "Komentar tidak boleh kosong")
    data = await wo("comments", {"type": "create", "post_id": post_id, "text": body.text}, token)
    c = data.get("data")
    return norm_comment(c) if isinstance(c, dict) else {"ok": True}


@api_router.get("/users/{user_id}")
async def user(user_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get-user-data", {"user_id": user_id, "fetch": "user_data"}, token)
    return norm_user(data.get("user_data"))


@api_router.post("/users/{user_id}/follow")
async def follow(user_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("follow-user", {"user_id": user_id}, token)
    return {"follow_status": data.get("follow_status")}


@api_router.get("/notifications")
async def notifications(authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get-general-data", {"fetch": "notifications"}, token)
    return {"notifications": [norm_notification(n) for n in data.get("notifications") or [] if isinstance(n, dict)]}


# ---------- chat ----------
def decrypt_message(text: Any, time: Any) -> str:
    """WoWonder stores message text as AES-128-ECB(base64) keyed by the message time."""
    if not text:
        return ""
    try:
        key = str(time).encode().ljust(16, b"\0")[:16]
        dec = Cipher(algorithms.AES(key), modes.ECB()).decryptor()
        raw = dec.update(base64.b64decode(str(text))) + dec.finalize()
        raw = raw[: -raw[-1]] if raw and 0 < raw[-1] <= 16 else raw
        return clean_text(raw.decode("utf-8"))
    except Exception:
        return clean_text(text)


def norm_message(m: dict, me: str) -> dict:
    media = m.get("media") or ""
    st = m.get("story") if isinstance(m.get("story"), dict) else None
    return {
        "story": {"id": str(st.get("id") or ""), "thumbnail": st.get("thumbnail") or ""} if st else None,
        "id": str(m.get("id") or ""),
        "text": decrypt_message(m.get("text"), m.get("time")),
        "time": to_int(m.get("time")),
        "from_me": str(m.get("from_id")) == me,
        "seen": str(m.get("seen")) not in ("0", ""),
        "media": media if re.search(r"\.(jpe?g|png|gif|webp)(\?|$)", media, re.I) else "",
        "sticker": m.get("stickers") if ".gif" in str(m.get("stickers") or "") else "",
        "has_attachment": bool(media),
    }


class MessageIn(BaseModel):
    text: str
    hash_id: Optional[str] = None
    story_id: Optional[str] = None


@api_router.get("/chats")
async def chats(x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get_chats", {"user_limit": 50, "data_type": "users"}, token)
    out = []
    for c in data.get("data") or []:
        if not isinstance(c, dict) or c.get("chat_type", "user") != "user":
            continue
        last = c.get("last_message") if isinstance(c.get("last_message"), dict) else {}
        out.append({
            "user": norm_user(c),
            "online": c.get("lastseen_status") == "on",
            "unread": to_int(c.get("message_count")),
            "time": to_int(c.get("chat_time")),
            "last_message": norm_message(last, x_user_id or "") if last else None,
        })
    return {"chats": out}


STICKER_RE = re.compile(r"^https://fonts\.gstatic\.com/s/e/notoemoji/latest/[0-9a-f_]{4,40}/(128|512)\.gif$")
MAX_CHAT_PHOTO = 15 * 1024 * 1024


@api_router.post("/chats/{user_id}/media")
async def send_media(user_id: str, file: Optional[UploadFile] = File(None), gif: Optional[str] = Form(None),
                     hash_id: Optional[str] = Form(None), x_user_id: Optional[str] = Header(None),
                     authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if not file and not gif:
        raise HTTPException(400, "Pilih foto atau stiker")
    if gif and not STICKER_RE.match(gif):
        raise HTTPException(400, "Stiker tidak valid")
    files = None
    if file:
        ctype = file.content_type or "image/jpeg"
        if not ctype.startswith("image/"):
            raise HTTPException(400, "Hanya foto yang bisa dikirim")
        content = await file.read()
        if len(content) > MAX_CHAT_PHOTO:
            raise HTTPException(400, "Foto terlalu besar (maks. 15 MB)")
        files = [("file", (file.filename or "photo.jpg", content, ctype))]
    data = await wo("send-message", {"user_id": user_id, "gif": gif,
                                     "message_hash_id": hash_id or str(int(datetime.now(timezone.utc).timestamp() * 1000))},
                    token, files=files)
    msgs = data.get("message_data") or []
    return norm_message(msgs[0], x_user_id or "") if msgs and isinstance(msgs[0], dict) else {"ok": True}


@api_router.get("/chats/{user_id}/messages")
async def chat_messages(user_id: str, after_message_id: Optional[str] = None, before_message_id: Optional[str] = None,
                        x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get_user_messages", {"recipient_id": user_id, "limit": 40,
                                          "after_message_id": after_message_id,
                                          "before_message_id": before_message_id}, token)
    msgs = [norm_message(m, x_user_id or "") for m in data.get("messages") or [] if isinstance(m, dict)]
    msgs.sort(key=lambda m: to_int(m["id"]))
    return {"messages": msgs, "typing": bool(data.get("typing"))}


@api_router.post("/chats/{user_id}/messages")
async def send_message(user_id: str, body: MessageIn, x_user_id: Optional[str] = Header(None),
                       authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if not body.text.strip():
        raise HTTPException(400, "Pesan tidak boleh kosong")
    data = await wo("send-message", {"user_id": user_id, "text": body.text,
                                     "message_hash_id": body.hash_id or str(int(datetime.now(timezone.utc).timestamp() * 1000)),
                                     "story_id": body.story_id}, token)
    msgs = data.get("message_data") or []
    return norm_message(msgs[0], x_user_id or "") if msgs and isinstance(msgs[0], dict) else {"ok": True}

# ---------- stories ----------
def first_file(items: Any) -> str:
    if isinstance(items, list) and items and isinstance(items[0], dict):
        return items[0].get("filename") or ""
    return ""


def norm_story(st: dict) -> dict:
    video = first_file(st.get("videos"))
    image = first_file(st.get("images"))
    return {
        "id": str(st.get("id") or ""),
        "type": "video" if video else "image",
        "media": video or image or st.get("thumbnail") or "",
        "thumbnail": st.get("thumbnail") or image or "",
        "description": clean_text(st.get("description")),
        "time": to_int(st.get("posted")),
        "view_count": to_int(st.get("view_count")),
    }


@api_router.get("/stories")
async def stories(authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get-user-stories", {"limit": 50}, token)
    out = []
    for u in data.get("stories") or []:
        if not isinstance(u, dict):
            continue
        items = [norm_story(st) for st in u.get("stories") or [] if isinstance(st, dict)]
        if items:
            out.append({"user": norm_user(u), "stories": items})
    return {"stories": out}


@api_router.post("/stories")
async def create_story(file: UploadFile = File(...), description: str = Form(""),
                       authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    ctype = file.content_type or "image/jpeg"
    file_type = "video" if ctype.startswith("video") else "image"
    content = await file.read()
    data = await wo("create-story", {"file_type": file_type, "story_description": description}, token,
                    files=[("file", (file.filename or f"story.{'mp4' if file_type == 'video' else 'jpg'}", content, ctype))])
    return {"story_id": str(data.get("story_id") or "")}


@api_router.delete("/stories/{story_id}")
async def delete_story(story_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    await wo("delete-story", {"story_id": story_id}, token)
    return {"ok": True}


# ---------- groups & pages ----------
def norm_group(g: dict) -> dict:
    return {
        "id": str(g.get("group_id") or g.get("id") or ""),
        "title": clean_text(g.get("group_title") or g.get("name") or g.get("group_name")),
        "username": g.get("group_name") or "",
        "avatar": g.get("avatar") or "",
        "cover": g.get("cover") or "",
        "about": clean_text(g.get("about")),
        "members": to_int(g.get("members") or g.get("members_count")),
        "is_joined": g.get("is_joined") in (True, 1, "1", "yes") or str(g.get("is_joined")) == "1",
        "is_owner": bool(g.get("is_owner")),
        "privacy": str(g.get("privacy") or ""),
        "category": g.get("category") or "",
    }


def norm_page(pg: dict) -> dict:
    return {
        "id": str(pg.get("page_id") or pg.get("id") or ""),
        "title": clean_text(pg.get("page_title") or pg.get("name") or pg.get("page_name")),
        "username": pg.get("page_name") or "",
        "avatar": pg.get("avatar") or "",
        "cover": pg.get("cover") or "",
        "about": clean_text(pg.get("about") or pg.get("page_description")),
        "likes": to_int(pg.get("likes") or pg.get("likes_count")),
        "is_liked": pg.get("is_liked") in (True, 1, "1", "yes"),
        "is_owner": bool(pg.get("is_page_onwer") or pg.get("is_owner")),
        "category": pg.get("category") or "",
    }


@api_router.get("/groups")
async def groups(type: str = "joined_groups", x_user_id: Optional[str] = Header(None),
                 authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if type not in ("joined_groups", "my_groups"):
        raise HTTPException(400, "Jenis grup tidak valid")
    data = await wo("get-my-groups", {"type": type, "user_id": x_user_id, "limit": 50}, token)
    return {"groups": [norm_group(g) for g in data.get("data") or [] if isinstance(g, dict)]}


@api_router.get("/groups/{group_id}")
async def group(group_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get-group-data", {"group_id": group_id}, token)
    return norm_group(data.get("group_data") or {})


@api_router.get("/groups/{group_id}/posts")
async def group_posts(group_id: str, after_post_id: Optional[str] = None, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("posts", {"type": "get_group_posts", "id": group_id, "limit": 15, "after_post_id": after_post_id}, token)
    return {"posts": [norm_post(p) for p in data.get("data") or [] if isinstance(p, dict)]}


@api_router.post("/groups/{group_id}/join")
async def join_group(group_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("join-group", {"group_id": group_id}, token)
    return {"join_status": data.get("join_status")}


@api_router.get("/pages")
async def pages(type: str = "liked_pages", x_user_id: Optional[str] = Header(None),
                authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if type not in ("liked_pages", "my_pages"):
        raise HTTPException(400, "Jenis halaman tidak valid")
    data = await wo("get-my-pages", {"type": type, "user_id": x_user_id, "limit": 50}, token)
    return {"pages": [norm_page(pg) for pg in data.get("data") or [] if isinstance(pg, dict)]}


@api_router.get("/pages/{page_id}")
async def page(page_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get-page-data", {"page_id": page_id}, token)
    return norm_page(data.get("page_data") or {})


@api_router.get("/pages/{page_id}/posts")
async def page_posts(page_id: str, after_post_id: Optional[str] = None, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("posts", {"type": "get_page_posts", "id": page_id, "limit": 15, "after_post_id": after_post_id}, token)
    return {"posts": [norm_post(p) for p in data.get("data") or [] if isinstance(p, dict)]}


@api_router.post("/pages/{page_id}/like")
async def like_page(page_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("like-page", {"page_id": page_id}, token)
    return {"like_status": data.get("like_status")}


# ---------- search ----------
@api_router.get("/search")
async def search(q: str = Query(..., min_length=1), x_user_id: Optional[str] = Header(None),
                 authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("search", {"search_key": q, "limit": 30}, token)
    users = [norm_user(u) for u in data.get("users") or [] if isinstance(u, dict)]
    # WoWonder searches posts per timeline, so search my own timeline and the matched users'.
    timeline_ids = list(dict.fromkeys([x_user_id or ""] + [u["id"] for u in users[:5]]))

    async def timeline_posts(uid: str) -> list:
        if not uid:
            return []
        try:
            pd = await wo("search_for_posts", {"search_query": q, "type": "user", "id": uid, "limit": 20}, token)
            return [norm_post(p) for p in pd.get("data") or [] if isinstance(p, dict)]
        except HTTPException:
            return []

    seen, posts = set(), []
    for chunk in await asyncio.gather(*(timeline_posts(uid) for uid in timeline_ids)):
        for p in chunk:
            if p["id"] not in seen:
                seen.add(p["id"])
                posts.append(p)
    return {
        "users": users,
        "groups": [norm_group(g) for g in data.get("groups") or [] if isinstance(g, dict)],
        "pages": [norm_page(pg) for pg in data.get("pages") or [] if isinstance(pg, dict)],
        "posts": posts,
    }


# ---------- profile edit / share ----------
@api_router.post("/me")
async def update_me(first_name: Optional[str] = Form(None), last_name: Optional[str] = Form(None),
                    about: Optional[str] = Form(None), avatar: Optional[UploadFile] = File(None),
                    cover: Optional[UploadFile] = File(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    files = []
    for field, f in (("avatar", avatar), ("cover", cover)):
        if f:
            files.append((field, (f.filename or f"{field}.jpg", await f.read(), f.content_type or "image/jpeg")))
    await wo("update-user-data", {"first_name": first_name, "last_name": last_name, "about": about}, token,
             files=files or None)
    return {"ok": True}


class ShareIn(BaseModel):
    text: Optional[str] = None


@api_router.post("/posts/{post_id}/share")
async def share_post(post_id: str, body: ShareIn, x_user_id: Optional[str] = Header(None),
                     authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    await wo("posts", {"type": "share_post_on_timeline", "id": post_id, "user_id": x_user_id, "text": body.text}, token)
    return {"ok": True}


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown():
    await http.aclose()
