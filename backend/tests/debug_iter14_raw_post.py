"""Debug helper: show raw WoWonder fields for a text post containing social links (creates + deletes TEST posts)."""
import asyncio
import os
import sys

import requests

sys.path.insert(0, "/app/backend")
from server import wo  # noqa: E402

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
LINKS = ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.tiktok.com/@scout2015/video/6718335390845095173"]


async def main():
    d = requests.post(f"{BASE}/api/auth/login", json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60).json()
    h = {"Authorization": f"Bearer {d['access_token']}", "X-User-Id": str(d["user_id"])}
    for link in LINKS:
        p = requests.post(f"{BASE}/api/posts", data={"text": f"TEST_T1 raw {link}", "privacy": "0"}, headers=h, timeout=60).json()
        try:
            raw = (await wo("get-post-data", {"post_id": p["id"], "fetch": "post_data"}, d["access_token"])).get("post_data") or {}
            print(link, "-> norm text:", repr(p.get("text")))
            for k in ("postText", "Orginaltext", "postYoutube", "postLink", "postLinkTitle", "postVimeo", "postFacebook", "postPlaytube", "postDeepsound"):
                print("   ", k, repr(raw.get(k))[:200])
        finally:
            requests.delete(f"{BASE}/api/posts/{p['id']}", headers=h, timeout=60)
            print("deleted", p["id"])


asyncio.run(main())
