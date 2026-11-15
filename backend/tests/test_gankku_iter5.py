"""Iteration 5: Popular reels (GET /api/reels/popular) sorting + auth (REAL site, minimal writes)."""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")


@pytest.fixture(scope="module")
def h():
    r = requests.post(f"{BASE_URL}/api/auth/login",
                      json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.text}")
    return {"Authorization": f"Bearer {r.json()['access_token']}", "X-User-Id": "3"}


def _popular(h):
    r = requests.get(f"{BASE_URL}/api/reels/popular", headers=h, timeout=120)
    assert r.status_code == 200, r.text
    return r.json()["reels"]


# --- Popular reels ---
class TestPopularReels:
    def test_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/reels/popular", timeout=30)
        assert r.status_code == 401

    def test_shape_and_sorted(self, h):
        reels = _popular(h)
        print("popular", [(p["id"], p["reactions_count"], p["comments_count"]) for p in reels])
        assert isinstance(reels, list) and len(reels) <= 10
        assert all(p["video"] for p in reels)
        counts = [p["reactions_count"] for p in reels]
        assert counts == sorted(counts, reverse=True)
        for p in reels:
            assert isinstance(p["reactions_count"], int)
            assert p["author"]["id"]

    def test_contains_reel_15(self, h):
        reels = _popular(h)
        assert any(p["id"] == "15" for p in reels)

    def test_like_reel_15_reflected_then_unlike(self, h):
        before = {p["id"]: p for p in _popular(h)}
        assert "15" in before
        was_liked = before["15"]["is_reacted"]
        base = before["15"]["reactions_count"]
        try:
            if not was_liked:
                r = requests.post(f"{BASE_URL}/api/posts/15/react", headers=h, json={"reaction": "1"}, timeout=60)
                assert r.status_code == 200, r.text
                time.sleep(1)
                after = _popular(h)
                p15 = next(p for p in after if p["id"] == "15")
                print("after like", [(p["id"], p["reactions_count"]) for p in after])
                assert p15["reactions_count"] == base + 1
                assert p15["is_reacted"] is True
                counts = [p["reactions_count"] for p in after]
                assert counts == sorted(counts, reverse=True)
        finally:
            if not was_liked:
                requests.post(f"{BASE_URL}/api/posts/15/react", headers=h, json={"reaction": None}, timeout=60)
        final = next(p for p in _popular(h) if p["id"] == "15")
        assert final["reactions_count"] == base
        assert final["is_reacted"] == was_liked

    def test_reels_feed_still_ok(self, h):
        r = requests.get(f"{BASE_URL}/api/reels", headers=h, timeout=90)
        assert r.status_code == 200
        assert all(p["video"] for p in r.json()["reels"])

    def test_single_post_15_is_video(self, h):
        r = requests.get(f"{BASE_URL}/api/posts/15", headers=h, timeout=60)
        assert r.status_code == 200
        assert r.json()["id"] == "15" and r.json()["video"]
