"""Iteration 3: post search, story create/delete, auth guards, feed/profile regression (REAL site, minimal writes)."""
import io
import os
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


# --- Search: posts returned ---
class TestSearch:
    def test_search_halo_returns_posts(self, h):
        r = requests.get(f"{BASE_URL}/api/search", params={"q": "Halo"}, headers=h, timeout=90)
        assert r.status_code == 200, r.text
        d = r.json()
        print("posts", [(p["id"], p.get("text", "")[:40]) for p in d["posts"]], "users", len(d["users"]))
        assert len(d["posts"]) >= 1
        assert all("halo" in (p.get("text") or "").lower() for p in d["posts"])

    def test_search_without_user_id_still_200(self, h):
        hh = {"Authorization": h["Authorization"]}
        r = requests.get(f"{BASE_URL}/api/search", params={"q": "Halo"}, headers=hh, timeout=90)
        assert r.status_code == 200, r.text
        assert set(r.json().keys()) >= {"users", "groups", "pages", "posts"}

    def test_search_empty_q_422(self, h):
        r = requests.get(f"{BASE_URL}/api/search", params={"q": ""}, headers=h, timeout=30)
        assert r.status_code == 422


# --- Auth guard ---
class TestAuthGuard:
    def test_feed_without_token_401(self):
        r = requests.get(f"{BASE_URL}/api/feed", timeout=30)
        assert r.status_code == 401, r.text


# --- Regression: feed / profile / notifications ---
class TestRegression:
    def test_feed(self, h):
        r = requests.get(f"{BASE_URL}/api/feed", headers=h, timeout=60)
        assert r.status_code == 200
        assert isinstance(r.json()["posts"], list) and r.json()["posts"]

    def test_user_posts(self, h):
        r = requests.get(f"{BASE_URL}/api/users/3/posts", headers=h, timeout=60)
        assert r.status_code == 200
        assert isinstance(r.json()["posts"], list)

    def test_notifications_indonesian(self, h):
        r = requests.get(f"{BASE_URL}/api/notifications", headers=h, timeout=60)
        assert r.status_code == 200, r.text
        items = r.json().get("notifications", [])
        texts = [n.get("text") for n in items]
        print(texts[:10])
        english = [t for t in texts if t and any(w in t.lower() for w in ["followed you", "liked your", "commented on", "started following"])]
        assert not english, english

    def test_like_toggle(self, h):
        posts = requests.get(f"{BASE_URL}/api/feed", headers=h, timeout=60).json()["posts"]
        p = next((x for x in posts if not x.get("reaction") and not x.get("is_liked")), posts[0])
        r1 = requests.post(f"{BASE_URL}/api/posts/{p['id']}/react", json={"reaction": "1"}, headers=h, timeout=60)
        print("react1", r1.status_code, r1.text[:200])
        r2 = requests.post(f"{BASE_URL}/api/posts/{p['id']}/react", json={"reaction": "1"}, headers=h, timeout=60)
        print("react2", r2.status_code, r2.text[:200])
        assert r1.status_code == 200 and r2.status_code == 200


# --- Story create -> list -> delete ---
class TestStory:
    def test_story_create_delete(self, h):
        from PIL import Image
        buf = io.BytesIO()
        Image.new("RGB", (400, 700), (200, 60, 120)).save(buf, "JPEG")
        r = requests.post(f"{BASE_URL}/api/stories", headers=h,
                          files={"file": ("test.jpg", buf.getvalue(), "image/jpeg")}, timeout=120)
        print("create", r.status_code, r.text[:300])
        assert r.status_code == 200, r.text
        lst = requests.get(f"{BASE_URL}/api/stories", headers=h, timeout=60).json()
        print(str(lst)[:500])
        mine = [s for s in (lst.get("stories") or []) if str((s.get("user") or {}).get("id")) == "3"]
        assert mine
        items = mine[0].get("items") or mine[0].get("stories") or []
        assert items
        for it in items:
            d = requests.delete(f"{BASE_URL}/api/stories/{it['id']}", headers=h, timeout=60)
            print("delete", it["id"], d.status_code, d.text[:200])
            assert d.status_code == 200
