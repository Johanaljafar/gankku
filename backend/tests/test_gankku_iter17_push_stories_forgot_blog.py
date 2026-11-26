"""Iteration 17: stories 24h, feed without blog shares, forgot password, blog-create validation, register-push auth.
LIVE WoWonder site - only ONE successful login, no real blog creation, nonexistent email for reset."""
import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
USERNAME = "gankku_tester"
PASSWORD = "Tester#2026"
PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
       b"\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82")


@pytest.fixture(scope="module")
def auth():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": USERNAME, "password": PASSWORD}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code} {r.text}")
    d = r.json()
    assert d["user_id"] == "3" and d["access_token"]
    yield {"token": d["access_token"], "uid": d["user_id"],
           "h": {"Authorization": f"Bearer {d['access_token']}", "X-User-Id": d["user_id"]}}


# ---- Feed: no blog-article shares ----
class TestFeed:
    def test_feed_has_no_blog_posts_across_pages(self, auth):
        after, seen = None, 0
        for _ in range(3):
            url = f"{BASE_URL}/api/feed?limit=30" + (f"&after_post_id={after}" if after else "")
            r = requests.get(url, headers=auth["h"], timeout=60)
            assert r.status_code == 200, r.text
            d = r.json()
            for p in d["posts"]:
                assert not p.get("blog_id"), f"blog post {p['id']} in feed"
                assert p["id"] not in ("82", "83", "84")
            seen += len(d["posts"])
            after = d["next"]
            if not after:
                break
        assert seen > 0


# ---- Stories: 24 hour window ----
class TestStories:
    def test_stories_within_24h(self, auth):
        r = requests.get(f"{BASE_URL}/api/stories", headers=auth["h"], timeout=60)
        assert r.status_code == 200, r.text
        cutoff = time.time() - 86400 - 60
        for grp in r.json()["stories"]:
            assert grp["stories"], "empty group returned"
            for s in grp["stories"]:
                assert s["time"] >= cutoff, s


# ---- Forgot password ----
class TestForgot:
    def test_invalid_email_400(self):
        r = requests.post(f"{BASE_URL}/api/auth/forgot-password", json={"email": "not-an-email"}, timeout=30)
        assert r.status_code == 400 and "email" in r.json()["detail"].lower()

    def test_missing_email_422(self):
        r = requests.post(f"{BASE_URL}/api/auth/forgot-password", json={}, timeout=30)
        assert r.status_code == 422

    def test_unknown_email_ok(self):
        email = f"nobody-zz-{uuid.uuid4().hex[:8]}@example.org"
        r = requests.post(f"{BASE_URL}/api/auth/forgot-password", json={"email": email}, timeout=60)
        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True}


# ---- Blog create (validation only, NO real blog) ----
class TestBlogCreate:
    base = {"title": "TEST_ judul artikel panjang", "description": "TEST_ ringkasan yang cukup panjang untuk lolos 33",
            "content": "TEST_ isi artikel yang cukup panjang untuk lolos validasi.", "category": "1", "tags": "test"}

    def _post(self, auth, override=None, files=None):
        data = {**self.base, **(override or {})}
        files = files if files is not None else {"thumbnail": ("c.png", PNG, "image/gif")}  # gif -> rejected before site call
        return requests.post(f"{BASE_URL}/api/blogs", data=data, files=files, headers=auth["h"], timeout=60)

    def test_categories(self, auth):
        r = requests.get(f"{BASE_URL}/api/blogs/categories", headers=auth["h"], timeout=60)
        assert r.status_code == 200, r.text
        cats = r.json()["categories"]
        assert len(cats) > 0 and all(c["id"].isdigit() and c["id"] != "0" and c["name"] for c in cats)
        TestBlogCreate.base["category"] = cats[0]["id"]

    @pytest.mark.parametrize("override,msg", [
        ({"title": "short"}, "Judul"), ({"description": "terlalu pendek"}, "Ringkasan"),
        ({"content": "pendek"}, "Isi artikel"), ({"category": "0"}, "kategori"), ({"category": "abc"}, "kategori"),
        ({"title": "          x         "}, "Judul"),
    ])
    def test_field_validation(self, auth, override, msg):
        r = self._post(auth, override)
        assert r.status_code == 400, r.text
        assert msg in r.json()["detail"]

    def test_bad_thumbnail_type(self, auth):
        r = self._post(auth)
        assert r.status_code == 400 and "Sampul" in r.json()["detail"]

    def test_missing_thumbnail_422(self, auth):
        r = requests.post(f"{BASE_URL}/api/blogs", data=self.base, headers=auth["h"], timeout=60)
        assert r.status_code == 422


# ---- Regression lists ----
class TestLists:
    def test_blogs_and_polls(self, auth):
        b = requests.get(f"{BASE_URL}/api/blogs", headers=auth["h"], timeout=60)
        assert b.status_code == 200 and isinstance(b.json()["blogs"], list) and b.json()["blogs"]
        p = requests.get(f"{BASE_URL}/api/polls", headers=auth["h"], timeout=60)
        assert p.status_code == 200 and isinstance(p.json()["polls"], list)


# ---- Push registration auth + logout (runs last: logout kills the token) ----
class TestZPush:
    def _reg(self, headers, uid, platform="android"):
        return requests.post(f"{BASE_URL}/api/register-push", headers=headers,
                             json={"user_id": uid, "platform": platform, "device_token": "TEST_devtoken"}, timeout=30)

    def test_no_auth_401(self):
        assert self._reg({}, "3").status_code == 401

    def test_unknown_token_401(self):
        assert self._reg({"Authorization": "Bearer bogus-token-xyz"}, "3").status_code == 401

    def test_mismatched_user_401(self, auth):
        assert self._reg({"Authorization": f"Bearer {auth['token']}"}, "999").status_code == 401

    def test_bad_platform_400(self, auth):
        assert self._reg({"Authorization": f"Bearer {auth['token']}"}, auth["uid"], "web").status_code == 400

    def test_correct_user_reaches_relay(self, auth):
        r = self._reg({"Authorization": f"Bearer {auth['token']}"}, auth["uid"])
        # Placeholder key in preview -> 500 with the documented message (201 if a real key were set)
        assert r.status_code in (201, 500), r.text
        if r.status_code == 500:
            assert "EMERGENT_PUSH_KEY" in r.json()["detail"]

    def test_logout_forgets_session(self, auth):
        r = requests.post(f"{BASE_URL}/api/auth/logout", headers={"Authorization": f"Bearer {auth['token']}"}, timeout=30)
        assert r.status_code == 200 and r.json()["ok"] is True
        assert self._reg({"Authorization": f"Bearer {auth['token']}"}, auth["uid"]).status_code == 401
