"""Gankku mobile backend: a thin proxy in front of the WoWonder API v2 at WOWONDER_URL.

The WoWonder server_key stays on this server; the app only holds the user's
WoWonder access_token (sent as `Authorization: Bearer <token>`).
"""
import html
import logging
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
    try:
        res = await http.post(f"{WOWONDER_URL}/api/{endpoint}", params=params, data=payload, files=files)
        body = res.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.error("WoWonder %s failed: %s", endpoint, exc)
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
    pf = p.get("postFile_full") or ""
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
    }


def norm_comment(c: dict) -> dict:
    return {
        "id": str(c.get("id") or ""),
        "text": clean_text(c.get("Orginaltext") or c.get("text")),
        "time": to_int(c.get("time")),
        "author": norm_user(c.get("publisher")),
    }


def norm_notification(n: dict) -> dict:
    return {
        "id": str(n.get("id") or ""),
        "type": n.get("type") or "",
        "text": clean_text(n.get("type_text") or n.get("text")),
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


@api_router.get("/posts/{post_id}")
async def get_post(post_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get-post-data", {"post_id": post_id, "fetch": "post_data"}, token)
    return norm_post(data.get("post_data") or {})


@api_router.post("/posts")
async def create_post(text: str = Form(""), privacy: str = Form("0"), photo: Optional[UploadFile] = File(None),
                      authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if not text.strip() and not photo:
        raise HTTPException(400, "Tulis sesuatu atau tambahkan foto")
    files = None
    if photo:
        content = await photo.read()
        files = [("postPhotos[]", (photo.filename or "photo.jpg", content, photo.content_type or "image/jpeg"))]
    data = await wo("new_post", {"postText": text, "postPrivacy": privacy}, token, files=files)
    post = data.get("post_data")
    return norm_post(post) if isinstance(post, dict) else {"ok": True}


@api_router.delete("/posts/{post_id}")
async def delete_post(post_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    await wo("post-actions", {"post_id": post_id, "action": "delete"}, token)
    return {"ok": True}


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
