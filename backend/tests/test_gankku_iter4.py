"""Iteration 4: Reels (GET /api/reels), video post upload, story reply via chat message (REAL site, minimal writes)."""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
VIDEO = "/tmp/reel_video.mp4"


@pytest.fixture(scope="module")
def h():
    r = requests.post(f"{BASE_URL}/api/auth/login",
                      json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.text}")
    return {"Authorization": f"Bearer {r.json()['access_token']}", "X-User-Id": "3"}


# --- Reels feed ---
class TestReels:
    def test_reels_list_contains_video_post_13(self, h):
        r = requests.get(f"{BASE_URL}/api/reels", headers=h, timeout=90)
        assert r.status_code == 200, r.text
        d = r.json()
        print("reels", [(p["id"], p["video"][:80]) for p in d["reels"]], "next", d.get("next"))
        assert "reels" in d and "next" in d
        assert all(p["video"] for p in d["reels"])
        assert any(p["id"] == "13" for p in d["reels"])

    def test_reel_video_url_reachable(self, h):
        d = requests.get(f"{BASE_URL}/api/reels", headers=h, timeout=90).json()
        reel = next(p for p in d["reels"] if p["id"] == "13")
        assert reel["video"].startswith("http")
        v = requests.get(reel["video"], headers={"Range": "bytes=0-1023"}, timeout=60)
        print("video status", v.status_code, v.headers.get("content-type"))
        assert v.status_code in (200, 206)

    def test_reels_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/reels", timeout=30)
        assert r.status_code == 401

    def test_post_13_detail_has_video(self, h):
        r = requests.get(f"{BASE_URL}/api/posts/13", headers=h, timeout=60)
        assert r.status_code == 200, r.text
        assert r.json()["video"].endswith(".mp4")


# --- Video post upload (create -> verify -> delete) ---
class TestVideoUpload:
    def test_upload_video_post_then_delete(self, h):
        with open(VIDEO, "rb") as f:
            r = requests.post(f"{BASE_URL}/api/posts", headers=h, timeout=180,
                              data={"text": "[test] reel upload iter4", "privacy": "0"},
                              files={"video": ("reel.mp4", f, "video/mp4")})
        assert r.status_code == 200, r.text
        p = r.json()
        print("created", p.get("id"), p.get("video"))
        pid = p.get("id")
        assert pid
        try:
            assert p["video"], "created post has no video url"
            g = requests.get(f"{BASE_URL}/api/posts/{pid}", headers=h, timeout=60).json()
            assert g["video"]
        finally:
            d = requests.delete(f"{BASE_URL}/api/posts/{pid}", headers=h, timeout=60)
            print("delete", d.status_code, d.text[:200])
            assert d.status_code == 200

    def test_empty_post_400(self, h):
        r = requests.post(f"{BASE_URL}/api/posts", headers=h, data={"text": " "}, timeout=30)
        assert r.status_code == 400


# --- Story reply (1 write) ---
class TestStoryReply:
    def test_story_reply_returns_story(self, h):
        st = requests.get(f"{BASE_URL}/api/stories", headers=h, timeout=60).json()["stories"]
        g = next((x for x in st if x["user"]["id"] == "1"), None)
        if not g:
            pytest.skip("user 1 has no story")
        sid = g["stories"][0]["id"]
        r = requests.post(f"{BASE_URL}/api/chats/1/messages", headers=h, timeout=60,
                          json={"text": "[test] story reply api", "story_id": sid})
        assert r.status_code == 200, r.text
        m = r.json()
        print("msg", m)
        assert m.get("story") and m["story"]["id"] == sid
        assert m["story"].get("thumbnail", "").startswith("http")
        msgs = requests.get(f"{BASE_URL}/api/chats/1/messages", headers=h, timeout=60).json()["messages"]
        mine = [x for x in msgs if x["id"] == m["id"]]
        assert mine and mine[0].get("story") and mine[0]["story"]["id"] == sid

    def test_empty_message_400(self, h):
        r = requests.post(f"{BASE_URL}/api/chats/1/messages", headers=h, json={"text": " ", "story_id": "5"}, timeout=30)
        assert r.status_code == 400
