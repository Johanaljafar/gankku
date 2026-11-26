"""Iteration 17 helper: inspect raw WoWonder story timestamps and feed blog_id values (read only)."""
import asyncio
import sys
import time

sys.path.insert(0, "/app/backend")
import server  # noqa: E402


async def main():
    d = await server.wo("auth", {"username": "gankku_tester", "password": "Tester#2026", "device_type": "phone"})
    tok = d["access_token"]
    try:
        st = await server.wo("get-user-stories", {"limit": 50}, tok)
        now = time.time()
        for u in st.get("stories") or []:
            for s in u.get("stories") or []:
                print("story", s.get("id"), "user", u.get("user_id"), "posted", s.get("posted"), "expire", s.get("expire"),
                      "age_h", round((now - int(s.get("posted") or 0)) / 3600, 1))
        feed = await server.wo("posts", {"type": "get_news_feed", "limit": 50}, tok)
        for p in feed.get("data") or []:
            if str(p.get("blog_id") or "0") != "0":
                print("raw feed blog post", p.get("post_id"), "blog_id", p.get("blog_id"))
    finally:
        await server.wo("delete-access-token", {}, tok)


asyncio.run(main())
