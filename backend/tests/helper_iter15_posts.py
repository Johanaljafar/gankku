"""Helper for iteration 15 UI test: `create` makes TEST YouTube/TikTok posts + a TEST poll, `delete <ids...>` removes them."""
import os
import sys
import requests

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
r = requests.post(f"{BASE}/api/auth/login", json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60)
d = r.json()
H = {"Authorization": f"Bearer {d['access_token']}", "X-User-Id": str(d["user_id"])}

if sys.argv[1] == "create":
    ids = []
    for t in ["TEST_T1 ui yt https://www.youtube.com/watch?v=dQw4w9WgXcQ",
              "TEST_T1 ui tt https://www.tiktok.com/@scout2015/video/6718335390845095173"]:
        ids.append(requests.post(f"{BASE}/api/posts", data={"text": t, "privacy": "0"}, headers=H, timeout=60).json()["id"])
    p = requests.post(f"{BASE}/api/polls", json={"question": "TEST_T1 ui poll?", "options": ["TEST X", "TEST Y"]}, headers=H, timeout=60).json()
    ids.append(p["id"])
    print(" ".join(ids), "poll_options:", [o["id"] for o in p["poll"]["options"]])
else:
    for pid in sys.argv[2:]:
        print(pid, requests.delete(f"{BASE}/api/posts/{pid}", headers=H, timeout=60).status_code)
