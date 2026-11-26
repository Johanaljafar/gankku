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
import time
from pathlib import Path
from typing import Any, Optional

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from pydantic import BaseModel
from starlette.middleware.cors import CORSMiddleware

from moderation import db as mod_db, router as moderation_router
import push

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
    "event not found": "Acara tidak ditemukan",
    "not the event owner": "Hanya penyelenggara yang bisa menghapus acara ini",
    "fund not found": "Penggalangan dana tidak ditemukan",
    "already verified": "Akun Anda sudah terverifikasi",
    "already sent": "Permintaan verifikasi sudah dikirim, mohon tunggu",
    "verification request already": "Permintaan verifikasi sudah dikirim, mohon tunggu",
    "too many login attempts": "Terlalu banyak percobaan masuk. Coba lagi dalam 10 menit",
    "already voted": "Anda sudah memilih di polling ini",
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
    if str(body.get("api_status", body.get("status"))) != "200":  # get_event_by_id answers with "status"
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
        "text": post_text(p),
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
        "poll": norm_poll(p.get("options"), p.get("voted_id")),
        "blog_id": str(p.get("blog_id") or "") if str(p.get("blog_id") or "0") != "0" else "",
    }


def norm_poll(options: Any, voted_id: Any = None) -> Optional[dict]:
    if not isinstance(options, list) or not options:
        return None
    opts = [
        {"id": str(o.get("id")), "text": clean_text(o.get("text")), "votes": to_int(o.get("option_votes")),
         "percent": to_int(o.get("percentage_num"))}
        for o in options if isinstance(o, dict)
    ]
    return {"options": opts, "total": sum(o["votes"] for o in opts), "voted_id": str(voted_id) if voted_id and str(voted_id) != "0" else ""}


HREF_RE = re.compile(r"<a[^>]*?href=[\"']([^\"']+)[\"'][^>]*>(.*?)</a>", re.I | re.S)


def post_text(p: dict) -> str:
    """The site shortens long links ("....") in the visible text and moves YouTube links to postYoutube."""
    raw = str(p.get("postText") or p.get("Orginaltext") or "")
    # Only real links get their full URL back; hashtag and mention links keep their visible text.
    text = clean_text(HREF_RE.sub(lambda m: m.group(1) if re.match(r"\s*https?://|.*\.\.\.", TAG_RE.sub("", m.group(2))) else m.group(0), raw))
    yt = str(p.get("postYoutube") or "").strip()
    if yt and yt not in text:
        text = f"{text}\nhttps://youtu.be/{yt}".strip()
    return text


def norm_comment(c: dict) -> dict:
    return {
        "id": str(c.get("id") or ""),
        "text": clean_text(c.get("Orginaltext") or c.get("text")),
        "time": to_int(c.get("time") or c.get("posted")),
        "author": norm_user(c.get("publisher") or c.get("user_data")),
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
    data = await checked_auth(body.username, body.password)
    if not data.get("access_token"):
        raise HTTPException(400, data.get("message") or "Akun memerlukan verifikasi")
    await push.remember_session(data["access_token"], str(data.get("user_id")))
    return {"access_token": data["access_token"], "user_id": str(data.get("user_id"))}


class DeleteAccountIn(BaseModel):
    password: str


# Every request reaches gankku.sbs from this server's single IP, and the site locks that IP after ~5 failed
# logins. Cap failures per username here so one person's typos can't lock out every app user.
FAILED_LOGINS: dict[str, list[float]] = {}
MAX_FAILS, MAX_GLOBAL_FAILS, FAIL_WINDOW = 3, 4, 600


def guard_login(username: str) -> None:
    now = time.time()
    for key in list(FAILED_LOGINS):
        FAILED_LOGINS[key] = [t for t in FAILED_LOGINS[key] if now - t < FAIL_WINDOW]
        if not FAILED_LOGINS[key]:
            del FAILED_LOGINS[key]
    # Stay under the site's ~5-per-IP lockout across all usernames, not just this one.
    if len(FAILED_LOGINS.get(username.lower(), [])) >= MAX_FAILS or sum(map(len, FAILED_LOGINS.values())) >= MAX_GLOBAL_FAILS:
        raise HTTPException(429, "Terlalu banyak percobaan. Coba lagi dalam 10 menit")


async def checked_auth(username: str, password: str) -> dict:
    if not username:
        raise HTTPException(400, "Akun tidak ditemukan")
    guard_login(username)
    try:
        data = await wo("auth", {"username": username, "password": password, "device_type": "phone"})
    except HTTPException as exc:
        if exc.detail in ("Password salah", "Username tidak ditemukan"):
            FAILED_LOGINS.setdefault(username.lower(), []).append(time.time())
        raise
    FAILED_LOGINS.pop(username.lower(), None)
    return data

@api_router.post("/auth/delete-account")
async def delete_account(body: DeleteAccountIn, x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    """WoWonder's delete-user only checks that a password is present, so we verify it ourselves first."""
    token = token_from(authorization)
    if not body.password or not x_user_id:
        raise HTTPException(400, "Masukkan password Anda")
    me = (await wo("get-user-data", {"user_id": x_user_id, "fetch": "user_data"}, token)).get("user_data") or {}
    # The password check opens a session for the account whose password was given; deleting through that
    # session (not the caller's bearer token) guarantees only that account can ever be removed.
    check = await checked_auth(me.get("username") or "", body.password)
    if str(check.get("user_id")) != str(x_user_id) or not check.get("access_token"):
        if check.get("access_token"):
            try:
                await wo("delete-access-token", {}, check["access_token"])
            except HTTPException:
                pass
        raise HTTPException(400, "Password salah")
    await wo("delete-user", {"password": body.password}, check["access_token"])
    return {"ok": True}


@api_router.post("/auth/register")
async def register(body: RegisterIn):
    data = await wo("create-account", {**body.model_dump(), "device_type": "phone"})
    if not data.get("access_token"):
        return {"access_token": None, "user_id": str(data.get("user_id") or ""),
                "message": data.get("message") or "Silakan cek email untuk aktivasi akun"}
    await push.remember_session(data["access_token"], str(data.get("user_id")))
    return {"access_token": data["access_token"], "user_id": str(data.get("user_id"))}


class ForgotIn(BaseModel):
    email: str


@api_router.post("/auth/forgot-password")
async def forgot_password(body: ForgotIn):
    email = body.email.strip()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(400, "Masukkan email yang valid")
    try:
        await wo("send-reset-password-email", {"email": email})
    except HTTPException as exc:
        # Same answer whether or not the email is registered, so accounts can't be discovered here.
        if exc.status_code >= 500:
            raise
    return {"ok": True}


@api_router.post("/auth/logout")
async def logout(authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    await push.forget_session(token)
    try:
        await wo("delete-access-token", {}, token)
    except HTTPException:
        pass
    return {"ok": True}


@api_router.get("/feed")
async def feed(after_post_id: Optional[str] = None, limit: int = Query(15, ge=1, le=50),
               x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data, hidden = await asyncio.gather(
        wo("posts", {"type": "get_news_feed", "limit": limit, "after_post_id": after_post_id}, token), hidden_ids(x_user_id))
    raw = [p for p in data.get("data") or [] if isinstance(p, dict)]
    # Pagination cursor comes from the raw page so hiding posts never stalls "load more".
    # Blog articles live in Tulisan, not on the home feed.
    return {"posts": [p for p in map(norm_post, raw) if p["id"] not in hidden and not p["blog_id"]],
            "next": str(raw[-1].get("post_id") or raw[-1].get("id")) if raw else None}


async def hidden_ids(user_id: Optional[str]) -> set:
    if not user_id:
        return set()
    return {d["post_id"] async for d in mod_db.hidden_posts.find({"user_id": user_id}, {"_id": 0, "post_id": 1})}


@api_router.post("/posts/{post_id}/hide")
async def hide_post(post_id: str, x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token_from(authorization)
    if not x_user_id:
        raise HTTPException(401, "Silakan masuk lagi")
    await mod_db.hidden_posts.update_one({"user_id": x_user_id, "post_id": post_id},
                                         {"$set": {"user_id": x_user_id, "post_id": post_id, "at": datetime.now(timezone.utc)}}, upsert=True)
    # Kept in the app only: the site's hide_post can't be undone, which would break "Urungkan".
    return {"ok": True}


@api_router.delete("/posts/{post_id}/hide")
async def unhide_post(post_id: str, x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token_from(authorization)
    await mod_db.hidden_posts.delete_one({"user_id": x_user_id, "post_id": post_id})
    return {"ok": True}


# ---------- polls ----------
class PollIn(BaseModel):
    question: str
    options: list[str]


@api_router.get("/polls")
async def polls(x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    """WoWonder has no poll-only listing, so recent feed posts are filtered for polls."""
    token = token_from(authorization)
    data, hidden = await asyncio.gather(wo("posts", {"type": "get_news_feed", "limit": 50}, token), hidden_ids(x_user_id))
    items = [norm_post(p) for p in data.get("data") or [] if isinstance(p, dict)]
    return {"polls": [p for p in items if p["poll"] and p["id"] not in hidden]}


@api_router.post("/polls")
async def create_poll(body: PollIn, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    question = body.question.strip()
    options = [o.strip() for o in body.options if o.strip()]
    if len(question) < 3:
        raise HTTPException(400, "Tulis pertanyaan polling")
    if len(options) < 2:
        raise HTTPException(400, "Polling butuh minimal 2 pilihan")
    if len(options) > 6 or len({o.lower() for o in options}) != len(options):
        raise HTTPException(400, "Maksimal 6 pilihan dan tidak boleh sama")
    data = await wo("new_post", {"postText": question, "postPrivacy": "0", "answer[]": options}, token)
    post = data.get("post_data")
    return norm_post(post) if isinstance(post, dict) else {"ok": True}


@api_router.post("/polls/vote/{option_id}")
async def vote_poll(option_id: str, authorization: Optional[str] = Header(None)):
    data = await wo("vote_up", {"id": option_id}, token_from(authorization))
    return norm_poll(data.get("votes"), option_id)


# ---------- blogs ----------
def norm_blog(b: dict) -> dict:
    author = b.get("author") if isinstance(b.get("author"), dict) else {}
    return {
        "id": str(b.get("id") or ""),
        "title": clean_text(b.get("title")),
        "description": clean_text(b.get("description")),
        "thumbnail": b.get("thumbnail") or "",
        "category": b.get("category_name") or b.get("category") or "",
        "views": to_int(b.get("view")),
        "posted": b.get("posted") or "",
        "time": to_int(b.get("posted_time") or b.get("time")),
        "url": b.get("url") or "",
        "author": norm_user(author),
    }


IMG_RE = re.compile(r"<img[^>]*?src=[\"']([^\"']+)[\"'][^>]*>", re.I)
IFRAME_RE = re.compile(r"<iframe[^>]*?src=[\"']([^\"']+)[\"'][^>]*>.*?(</iframe>)?", re.I | re.S)
LINK_RE = re.compile(r"<a[^>]*?href=[\"']([^\"']+)[\"'][^>]*>(.*?)</a>", re.I | re.S)


def blog_blocks(content: str) -> list[dict]:
    """Article HTML -> simple blocks the app renders natively: text, heading, image, link (embeddable URLs)."""
    s = html.unescape(html.unescape(content or ""))
    s = IFRAME_RE.sub(lambda m: f"\n[[link:{m.group(1)}]]\n", s)
    s = IMG_RE.sub(lambda m: f"\n[[img:{m.group(1)}]]\n", s)
    # Keep anchor text, and surface the URL on its own line so the app can embed social videos.
    s = LINK_RE.sub(lambda m: f"{m.group(2)}\n[[link:{m.group(1)}]]\n", s)
    s = re.sub(r"<h[1-6][^>]*>(.*?)</h[1-6]>", lambda m: f"\n[[h:{m.group(1)}]]\n", s, flags=re.I | re.S)
    s = re.sub(r"<(br|/p|/div|/li|/blockquote)[^>]*>", "\n", s, flags=re.I)
    s = re.sub(r"<li[^>]*>", "• ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    blocks: list[dict] = []
    for raw in s.split("\n"):
        line = html.unescape(raw).strip()
        if not line:
            continue
        m = re.fullmatch(r"\[\[(img|link|h):(.*)\]\]", line, re.S)
        if m:
            kind, val = m.group(1), m.group(2).strip()
            if kind == "img":
                blocks.append({"type": "image", "url": val if val.startswith("http") else f"{WOWONDER_URL}/{val.lstrip('/')}"})
            elif kind == "link" and val.startswith("http"):
                blocks.append({"type": "link", "url": val})
            elif kind == "h" and re.sub(r"<[^>]+>", "", val).strip():
                blocks.append({"type": "heading", "text": re.sub(r"<[^>]+>", "", val).strip()})
            continue
        for part in re.split(r"(https?://\S+)", line):
            part = part.strip()
            if not part:
                continue
            if re.fullmatch(r"https?://\S+", part):
                blocks.append({"type": "link", "url": part})
            else:
                blocks.append({"type": "text", "text": part})
    return blocks


@api_router.get("/blogs")
async def blogs(offset: int = 0, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("get-articles", {"limit": 20, "offset": offset or None}, token)  # offset = last article id seen
    raw = [b for b in data.get("articles") or [] if isinstance(b, dict)]
    return {"blogs": [norm_blog(b) for b in raw], "next": str(raw[-1].get("id")) if len(raw) >= 20 else None}


_blog_categories: list[dict] = []


async def site_page(path: str, token: str) -> str:
    """The website accepts the API session as its login cookie."""
    async with httpx.AsyncClient(cookies={"user_id": token}, timeout=30, follow_redirects=True) as site:
        r = await site.get(f"{WOWONDER_URL}/{path}")
    r.raise_for_status()
    return r.text


@api_router.get("/blogs/categories")
async def blog_categories(authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if not _blog_categories:
        page = await site_page("create-blog", token)
        sel = re.search(r'<select[^>]*name="blog_category".*?</select>', page, re.S)
        for v, label in re.findall(r'<option value="(\d+)">([^<]+)</option>', sel.group(0) if sel else ""):
            if v != "0":
                _blog_categories.append({"id": v, "name": html.unescape(label.strip())})
    return {"categories": _blog_categories}


@api_router.post("/blogs")
async def create_blog(title: str = Form(...), description: str = Form(...), content: str = Form(...),
                      category: str = Form(...), tags: str = Form(""), thumbnail: UploadFile = File(...),
                      authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    title, description, content = title.strip(), description.strip(), content.strip()
    if len(title) < 10:
        raise HTTPException(400, "Judul minimal 10 karakter")
    if len(description) < 33:
        raise HTTPException(400, "Ringkasan minimal 33 karakter")
    if len(content) < 30:
        raise HTTPException(400, "Isi artikel minimal 30 karakter")
    if not category.isdigit() or category == "0":
        raise HTTPException(400, "Pilih kategori")
    ctype = thumbnail.content_type or "image/jpeg"
    if ctype not in ("image/jpeg", "image/jpg", "image/png", "image/webp"):
        raise HTTPException(400, "Sampul harus JPG, PNG, atau WEBP")
    img = await thumbnail.read()
    if len(img) > 8 * 1024 * 1024:
        raise HTTPException(413, "Sampul maksimal 8 MB")
    # The form hash is tied to the PHP session, so the page load and the submit share one cookie jar.
    site = httpx.AsyncClient(cookies={"user_id": token}, timeout=60, follow_redirects=True)
    try:
        page = (await site.get(f"{WOWONDER_URL}/create-blog")).text
        hm = re.search(r'name="hash_id" value="([^"]+)"', page)
        if not hm or 'id="insert-blog"' not in page:
            raise HTTPException(401, "Silakan masuk lagi")
        return await _submit_blog(site, hm.group(1), title, description, content, category, tags, thumbnail.filename, img, ctype)
    finally:
        await site.aclose()


async def _submit_blog(site: httpx.AsyncClient, hash_id: str, title: str, description: str, content: str,
                       category: str, tags: str, filename: Optional[str], img: bytes, ctype: str) -> dict:
    # Plain text from the app becomes simple paragraphs on the website (links stay as text and auto-embed in the app).
    body_html = "".join(f"<p>{html.escape(par).replace(chr(10), '<br>')}</p>" for par in re.split(r"\n\s*\n", content) if par.strip())
    r = await site.post(f"{WOWONDER_URL}/requests.php", params={"f": "insert-blog", "hash": hash_id},
                        headers={"X-Requested-With": "XMLHttpRequest", "Referer": f"{WOWONDER_URL}/create-blog"},
                        data={"blog_title": title, "blog_description": description, "blog_content": body_html,
                              "blog_category": category, "blog_tags": ",".join(t.strip() for t in tags.split(",") if t.strip()),
                              "hash_id": hash_id},
                        files=[("thumbnail", (filename or "cover.jpg", img, ctype))])
    try:
        out = r.json()
    except ValueError:
        raise HTTPException(502, "Situs gankku.sbs tidak merespons dengan benar")
    if str(out.get("status")) == "300":
        return {"pending": True, "id": ""}
    if str(out.get("status")) != "200":
        raise HTTPException(400, translate(clean_text(re.sub(r"<[^>]+>", "", str(out.get("message") or "")))) or "Gagal menerbitkan artikel")
    m = re.search(r"/read-blog/(\d+)", str(out.get("url") or ""))
    return {"pending": False, "id": m.group(1) if m else "", "url": out.get("url") or ""}


@api_router.get("/blogs/{blog_id}")
async def blog_detail(blog_id: str, authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data, listed = await asyncio.gather(
        wo("get-blog-by-id", {"blog_id": blog_id}, token),
        wo("get-articles", {"limit": 50}, token),
    )
    b = data.get("data") or {}
    # The single-article call strips HTML; the list call keeps images and links, so prefer its content.
    full = next((x for x in listed.get("articles") or [] if isinstance(x, dict) and str(x.get("id")) == blog_id), None)
    if not b and not full:
        raise HTTPException(404, "Artikel tidak ditemukan")
    out = norm_blog(full or b)
    out["blocks"] = blog_blocks((full or b).get("content") or "")
    out["tags"] = [t for t in ((full or b).get("tags_array") or []) if isinstance(t, str)]
    return out


@api_router.get("/blogs/{blog_id}/comments")
async def blog_comments(blog_id: str, authorization: Optional[str] = Header(None)):
    data = await wo("blogs", {"type": "get_comments", "blog_id": blog_id, "limit": 50}, token_from(authorization))
    return {"comments": [norm_comment(c) for c in data.get("data") or [] if isinstance(c, dict)]}


class BlogCommentIn(BaseModel):
    text: str


@api_router.post("/blogs/{blog_id}/comments")
async def add_blog_comment(blog_id: str, body: BlogCommentIn, authorization: Optional[str] = Header(None)):
    if not body.text.strip():
        raise HTTPException(400, "Tulis komentar")
    data = await wo("blogs", {"type": "add_comment", "blog_id": blog_id, "text": body.text.strip()}, token_from(authorization))
    c = data.get("data")
    return norm_comment(c) if isinstance(c, dict) else {"ok": True}


@api_router.get("/users/{user_id}/posts")
async def user_posts(user_id: str, after_post_id: Optional[str] = None, limit: int = Query(15, ge=1, le=50),
                     authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data = await wo("posts", {"type": "get_user_posts", "id": user_id, "limit": limit,
                              "after_post_id": after_post_id}, token)
    return {"posts": [norm_post(p) for p in data.get("data") or [] if isinstance(p, dict)]}


@api_router.get("/reels")
async def reels(after_post_id: Optional[str] = None, x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data, hidden = await asyncio.gather(
        wo("posts", {"type": "get_random_videos", "limit": 10, "after_post_id": after_post_id}, token), hidden_ids(x_user_id))
    raw = [p for p in data.get("data") or [] if isinstance(p, dict)]
    items = [norm_post(p) for p in raw]
    last_id = str(raw[-1].get("post_id") or raw[-1].get("id")) if raw else None
    # Only natively playable files; YouTube/Vimeo embeds are skipped.
    return {"reels": [r for r in items if r["video"] and r["id"] not in hidden], "next": last_id if len(raw) >= 10 else None}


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
    rp = m.get("reply") if isinstance(m.get("reply"), dict) and m["reply"].get("id") else None
    return {
        "audio": media if re.search(r"\.(mp3|m4a|wav|aac|ogg|webm)(\?|$)", media, re.I) else "",
        "reply": {
            "id": str(rp.get("id")),
            "text": decrypt_message(rp.get("text"), rp.get("time")),
            "from_me": str(rp.get("from_id")) == me,
            "media": "" if re.search(r"\.(mp3|m4a|wav|aac|ogg|webm)(\?|$)", rp.get("media") or "", re.I) else rp.get("media") or "",
            "audio": rp.get("media") if re.search(r"\.(mp3|m4a|wav|aac|ogg|webm)(\?|$)", rp.get("media") or "", re.I) else "",
            "sticker": rp.get("stickers") if ".gif" in str(rp.get("stickers") or "") else "",
        } if rp else None,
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
    reply_id: Optional[str] = None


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
                     hash_id: Optional[str] = Form(None), reply_id: Optional[str] = Form(None),
                     x_user_id: Optional[str] = Header(None),
                     authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if not file and not gif:
        raise HTTPException(400, "Pilih foto atau stiker")
    if gif and not STICKER_RE.match(gif):
        raise HTTPException(400, "Stiker tidak valid")
    files = None
    if file:
        ctype = file.content_type or "image/jpeg"
        if not (ctype.startswith("image/") or ctype.startswith("audio/")):
            raise HTTPException(400, "Hanya foto atau pesan suara yang bisa dikirim")
        content = await file.read()
        if len(content) > MAX_CHAT_PHOTO:
            raise HTTPException(400, "File terlalu besar (maks. 15 MB)")
        # The site only accepts .mp3 for sounds; recorded AAC plays fine under that name.
        is_wav = ctype in ("audio/wav", "audio/x-wav", "audio/wave") or (file.filename or "").lower().endswith(".wav")
        if ctype.startswith("audio/"):
            name, ctype = ("voice.wav", "audio/wav") if is_wav else ("voice.mp3", "audio/mpeg")
        else:
            name = file.filename or "photo.jpg"
        files = [("file", (name, content, ctype))]
    data = await wo("send-message", {"user_id": user_id, "gif": gif, "reply_id": reply_id,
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
                                     "story_id": body.story_id, "reply_id": body.reply_id}, token)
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
        cutoff = time.time() - 86400  # stories live 24 hours
        items = [s for s in (norm_story(st) for st in u.get("stories") or [] if isinstance(st, dict)) if s["time"] >= cutoff]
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


@api_router.post("/verification")
async def request_verification(name: str = Form(...), text: str = Form(""), passport: UploadFile = File(...),
                               photo: UploadFile = File(...), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if not name.strip():
        raise HTTPException(400, "Nama lengkap wajib diisi")
    files = []
    for field, f in (("passport", passport), ("photo", photo)):
        ctype = f.content_type or "image/jpeg"
        if not ctype.startswith("image/"):
            raise HTTPException(400, "Dokumen harus berupa foto")
        content = await f.read()
        if len(content) > MAX_CHAT_PHOTO:
            raise HTTPException(400, "Foto terlalu besar (maks. 15 MB)")
        files.append((field, (f.filename or f"{field}.jpg", content, ctype)))
    data = await wo("verification", {"name": name.strip(), "text": text.strip()}, token, files=files)
    return {"ok": True, "message": "Permintaan verifikasi terkirim"}


# ---------- events ----------
EVENT_LISTS = ("events", "going", "interested", "invited", "my_events", "past")


def iso_date(edit: Any, shown: Any) -> str:
    """WoWonder lists dates in the site's date_style (m/d/y); the detail also has a Y-m-d copy."""
    if edit:
        return str(edit)
    try:
        return datetime.strptime(str(shown), "%m/%d/%y").strftime("%Y-%m-%d")
    except ValueError:
        return str(shown or "")


def norm_event(e: dict, me: Optional[str]) -> dict:
    return {
        "id": str(e.get("id") or ""),
        "name": clean_text(e.get("name")),
        "location": clean_text(e.get("location")),
        "description": clean_text(e.get("description")),
        "start_date": iso_date(e.get("start_edit_date"), e.get("start_date")),
        "start_time": str(e.get("start_time") or "")[:5],
        "end_date": iso_date(e.get("end_edit_date"), e.get("end_date")),
        "end_time": str(e.get("end_time") or "")[:5],
        "cover": e.get("cover") or "",
        "url": e.get("url") or f"{WOWONDER_URL}/events/{e.get('id')}/",
        "is_owner": bool(me) and str(e.get("poster_id")) == str(me),
        "is_going": bool(e.get("is_going")),
        "is_interested": bool(e.get("is_interested")),
        "going_count": to_int(e.get("going_count")),
        "interested_count": to_int(e.get("interested_count")),
        "host": norm_user(e.get("user_data")),
    }


def event_limits(n: int) -> dict:
    return {"limit": n, "my_limit": n, "going_limit": n, "interested_limit": n, "invited_limit": n, "past_limit": n}


@api_router.get("/events")
async def events(type: str = "events", x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if type not in EVENT_LISTS:
        raise HTTPException(400, "Jenis acara tidak valid")
    data = await wo("get-events", {"fetch": type, **event_limits(50)}, token)
    return {"events": [norm_event(e, x_user_id) for e in data.get(type) or [] if isinstance(e, dict)]}


@api_router.get("/events/{event_id}")
async def event_detail(event_id: str, x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    data, mine, going, interested = await asyncio.gather(
        wo("get_event_by_id", {"id": event_id}, token),
        wo("get-events", {"fetch": "going,interested", **event_limits(50)}, token),
        wo("events", {"type": "going", "event_id": event_id, "limit": 50}, token),
        wo("events", {"type": "interested", "event_id": event_id, "limit": 50}, token),
    )
    e = data.get("event_data")
    if not isinstance(e, dict) or not e:
        raise HTTPException(404, "Acara tidak ditemukan")
    ev = norm_event(e, x_user_id)
    going_users = [norm_user(u) for u in going.get("data") or [] if isinstance(u, dict)]
    interested_users = [norm_user(u) for u in interested.get("data") or [] if isinstance(u, dict)]
    ev["is_going"] = any(str(x.get("id")) == event_id for x in mine.get("going") or []) or any(u["id"] == x_user_id for u in going_users)
    ev["is_interested"] = any(str(x.get("id")) == event_id for x in mine.get("interested") or []) or any(u["id"] == x_user_id for u in interested_users)
    ev["going_count"] = len(going_users)
    ev["interested_count"] = len(interested_users)
    ev["going_users"] = going_users[:12]
    return ev


@api_router.post("/events")
async def create_event(name: str = Form(...), location: str = Form(...), description: str = Form(...),
                       start_date: str = Form(...), start_time: str = Form(...), end_date: str = Form(...),
                       end_time: str = Form(...), cover: Optional[UploadFile] = File(None),
                       x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    name, description = name.strip(), description.strip()
    if len(name) < 5:
        raise HTTPException(400, "Nama acara minimal 5 karakter")
    if len(description) < 10:
        raise HTTPException(400, "Deskripsi minimal 10 karakter")
    if not location.strip():
        raise HTTPException(400, "Lokasi acara wajib diisi")
    try:
        start = datetime.strptime(f"{start_date} {start_time}", "%Y-%m-%d %H:%M")
        end = datetime.strptime(f"{end_date} {end_time}", "%Y-%m-%d %H:%M")
    except ValueError:
        raise HTTPException(400, "Format tanggal/jam tidak valid")
    if end <= start:
        raise HTTPException(400, "Waktu selesai harus setelah waktu mulai")
    files = None
    if cover:
        ctype = cover.content_type or "image/jpeg"
        if not ctype.startswith("image/"):
            raise HTTPException(400, "Sampul harus berupa foto")
        files = [("event_cover", (cover.filename or "cover.jpg", await cover.read(), ctype))]
    data = await wo("create-event", {
        "event_name": name, "event_location": location.strip(), "event_description": description,
        "event_start_date": start_date, "event_end_date": end_date,
        "event_start_time": start_time, "event_end_time": end_time,
    }, token, files=files)
    return norm_event(data.get("data") or {"id": data.get("event_id")}, x_user_id)


@api_router.post("/events/{event_id}/go")
async def go_event(event_id: str, authorization: Optional[str] = Header(None)):
    data = await wo("go-to-event", {"event_id": event_id}, token_from(authorization))
    return {"is_going": data.get("go_status") == "going"}


@api_router.post("/events/{event_id}/interest")
async def interest_event(event_id: str, authorization: Optional[str] = Header(None)):
    data = await wo("interest-event", {"event_id": event_id}, token_from(authorization))
    return {"is_interested": data.get("interest_status") == "interested"}


@api_router.delete("/events/{event_id}")
async def delete_event(event_id: str, authorization: Optional[str] = Header(None)):
    await wo("events", {"type": "delete", "event_id": event_id}, token_from(authorization))
    return {"ok": True}


# ---------- funding ----------
def to_float(v: Any) -> float:
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def norm_fund(f: dict, me: Optional[str]) -> dict:
    amount, raised = to_float(f.get("amount")), to_float(f.get("raised"))
    return {
        "id": str(f.get("id") or ""),
        "hashed_id": f.get("hashed_id") or "",
        "title": clean_text(f.get("title")),
        "description": clean_text(f.get("description")),
        "amount": amount,
        "raised": raised,
        "percent": min(100.0, round(raised * 100 / amount, 1)) if amount else 0.0,
        "donations": to_int(f.get("all_donation")),
        "image": f.get("image") or "",
        "time": to_int(f.get("time")),
        "url": f"{WOWONDER_URL}/show_fund/{f.get('hashed_id')}" if f.get("hashed_id") else WOWONDER_URL,
        "is_owner": bool(me) and str(f.get("user_id")) == str(me),
        "user": norm_user(f.get("user_data")),
    }


@api_router.get("/funding")
async def funding(type: str = "funding", x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    if type not in ("funding", "user_funding"):
        raise HTTPException(400, "Jenis penggalangan dana tidak valid")
    data = await wo("funding", {"type": type, "user_id": x_user_id if type == "user_funding" else None, "limit": 50}, token)
    return {"funding": [norm_fund(f, x_user_id) for f in data.get("data") or [] if isinstance(f, dict)]}


@api_router.get("/funding/{fund_id}")
async def fund_detail(fund_id: str, x_user_id: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    try:
        fund = (await wo("funding", {"type": "get_by_id", "fund_id": fund_id}, token)).get("data")
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
        # get_by_id misses some funds on this site; fall back to the public list.
        listed = (await wo("funding", {"type": "funding", "limit": 50}, token)).get("data") or []
        fund = next((f for f in listed if isinstance(f, dict) and str(f.get("id")) == fund_id), None)
    if not isinstance(fund, dict):
        raise HTTPException(404, "Penggalangan dana tidak ditemukan")
    out = norm_fund(fund, x_user_id)
    try:
        recent = (await wo("funding", {"type": "get_recent_donations", "fund_id": fund_id, "limit": 20}, token)).get("data") or []
    except HTTPException:
        recent = []
    out["recent_donations"] = [
        {"user": norm_user(d.get("user_data")), "amount": to_float(d.get("amount")), "time": to_int(d.get("time"))}
        for d in recent if isinstance(d, dict)
    ]
    if not out["donations"]:
        out["donations"] = len(out["recent_donations"])
    return out


@api_router.post("/funding")
async def create_fund(title: str = Form(...), description: str = Form(...), amount: str = Form(...),
                      image: UploadFile = File(...), x_user_id: Optional[str] = Header(None),
                      authorization: Optional[str] = Header(None)):
    token = token_from(authorization)
    title, description = title.strip(), description.strip()
    if len(title) < 5:
        raise HTTPException(400, "Judul minimal 5 karakter")
    if len(description) < 10:
        raise HTTPException(400, "Cerita minimal 10 karakter")
    if to_float(amount) <= 0:
        raise HTTPException(400, "Target dana harus lebih dari 0")
    ctype = image.content_type or "image/jpeg"
    if ctype not in ("image/jpeg", "image/jpg", "image/png", "image/bmp"):
        raise HTTPException(400, "Foto harus JPG atau PNG")
    await wo("funding", {"type": "create", "title": title, "description": description, "amount": str(int(to_float(amount)))},
             token, files=[("image", (image.filename or "fund.jpg", await image.read(), ctype))])
    mine = (await wo("funding", {"type": "user_funding", "user_id": x_user_id, "limit": 5}, token)).get("data") or []
    return norm_fund(mine[0], x_user_id) if mine and isinstance(mine[0], dict) else {"ok": True}


@api_router.delete("/funding/{fund_id}")
async def delete_fund(fund_id: str, authorization: Optional[str] = Header(None)):
    await wo("funding", {"type": "delete", "id": fund_id}, token_from(authorization))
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
app.include_router(moderation_router, prefix="/api")
app.include_router(push.router, prefix="/api")


@app.on_event("startup")
async def start_push_poller():
    app.state.push_task = asyncio.create_task(push.poll_forever(wo, norm_notification))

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
