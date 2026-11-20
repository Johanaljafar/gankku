"""Debug helper: raw WoWonder blog comment fields + try deleting a TEST blog comment by id (argv: blog_id comment_id)."""
import asyncio
import json
import sys

sys.path.insert(0, "/app/backend")
from server import wo  # noqa: E402

TOKEN = open("/tmp/tok").read().strip()


async def main(blog_id: str, comment_id: str):
    raw = await wo("blogs", {"type": "get_comments", "blog_id": blog_id, "limit": 50}, TOKEN)
    print(json.dumps(raw.get("data"), default=str)[:900])
    for typ in ("delete_comment",):
        try:
            r = await wo("blogs", {"type": typ, "comment_id": comment_id, "blog_id": blog_id}, TOKEN)
            print(typ, "->", str(r)[:300])
        except Exception as e:  # noqa: BLE001
            print(typ, "failed", e)
    raw = await wo("blogs", {"type": "get_comments", "blog_id": blog_id, "limit": 50}, TOKEN)
    print("after:", len(raw.get("data") or []))


asyncio.run(main(sys.argv[1], sys.argv[2]))
