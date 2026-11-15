"""Helper: create one [test] post and one story for UI delete-confirmation tests (prints ids)."""
import io
import os
import sys
import requests
from PIL import Image

BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
r = requests.post(f"{BASE}/api/auth/login", json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60)
h = {"Authorization": f"Bearer {r.json()['access_token']}", "X-User-Id": "3"}
what = sys.argv[1] if len(sys.argv) > 1 else "both"
if what in ("both", "post"):
    p = requests.post(f"{BASE}/api/posts", data={"text": "[test] hapus konfirmasi iter3"}, headers=h, timeout=60)
    print("POST", p.status_code, p.json().get("id"))
if what in ("both", "story"):
    buf = io.BytesIO()
    Image.new("RGB", (600, 1000), (30, 120, 200)).save(buf, "JPEG")
    s = requests.post(f"{BASE}/api/stories", headers=h, files={"file": ("t.jpg", buf.getvalue(), "image/jpeg")}, timeout=120)
    print("STORY", s.status_code, s.text)
if what == "list":
    st = requests.get(f"{BASE}/api/stories", headers=h, timeout=60).json()["stories"]
    print("MY STORIES", [[i["id"] for i in g["stories"]] for g in st if g["user"]["id"] == "3"])
    feed = requests.get(f"{BASE}/api/users/3/posts", headers=h, timeout=60).json()["posts"]
    print("MY POSTS", [(p["id"], p.get("text", "")[:40]) for p in feed])
