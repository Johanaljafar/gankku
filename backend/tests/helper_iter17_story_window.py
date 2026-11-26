"""Iteration 17 helper: create a TEST story, confirm /api/stories shows it with a fresh timestamp, then delete it by id."""
import io
import os
import time

import requests
from PIL import Image

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
r = requests.post(f"{BASE}/api/auth/login", json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60)
d = r.json()
h = {"Authorization": f"Bearer {d['access_token']}", "X-User-Id": d["user_id"]}
buf = io.BytesIO()
Image.new("RGB", (400, 700), (200, 40, 90)).save(buf, "JPEG")
sid = ""
try:
    c = requests.post(f"{BASE}/api/stories", headers=h, data={"description": "TEST_ story iter17"},
                      files={"file": ("t.jpg", buf.getvalue(), "image/jpeg")}, timeout=90)
    print("create", c.status_code, c.text)
    sid = c.json().get("story_id", "")
    s = requests.get(f"{BASE}/api/stories", headers=h, timeout=60).json()
    found = [x for g in s["stories"] for x in g["stories"] if x["id"] == sid]
    print("found in /api/stories:", bool(found), found[:1], "age_s", round(time.time() - found[0]["time"]) if found else None)
finally:
    if sid:
        print("delete", requests.delete(f"{BASE}/api/stories/{sid}", headers=h, timeout=60).status_code)
    requests.post(f"{BASE}/api/auth/logout", headers=h, timeout=30)
