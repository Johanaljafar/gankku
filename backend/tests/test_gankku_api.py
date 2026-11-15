"""Gankku WoWonder proxy API tests (REAL production site - keep data minimal)."""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
USERNAME = "gankku_tester"
PASSWORD = "Tester#2026"


@pytest.fixture(scope="session")
def auth():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": USERNAME, "password": PASSWORD}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code} {r.text}")
    d = r.json()
    ctx = {"token": d["access_token"], "user_id": d["user_id"],
           "h": {"Authorization": f"Bearer {d['access_token']}"}}
    yield ctx
    requests.post(f"{BASE_URL}/api/auth/logout", headers=ctx["h"], timeout=60)


@pytest.fixture(scope="session")
def test_post(auth):
    r = requests.post(f"{BASE_URL}/api/posts", data={"text": "[test] T1 automated post", "privacy": "0"},
                      headers=auth["h"], timeout=60)
    assert r.status_code == 200, r.text
    post = r.json()
    yield post
    if post.get("id"):
        d = requests.delete(f"{BASE_URL}/api/posts/{post['id']}", headers=auth["h"], timeout=60)
        print("cleanup delete", d.status_code, d.text)


# --- Auth ---
class TestAuth:
    def test_login_success(self, auth):
        assert auth["user_id"] == "3"
        assert len(auth["token"]) > 10

    def test_login_wrong_password(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": USERNAME, "password": "wrong_pw_x"}, timeout=60)
        assert r.status_code in (400, 401)
        assert isinstance(r.json().get("detail"), str)

    def test_register_password_mismatch(self):
        r = requests.post(f"{BASE_URL}/api/auth/register", json={
            "username": "TEST_t1mismatch", "email": "t1mismatch@example.com",
            "password": "abc12345", "confirm_password": "zzz99999"}, timeout=60)
        print(r.status_code, r.text)
        assert r.status_code == 400

    def test_register_duplicate_username(self):
        r = requests.post(f"{BASE_URL}/api/auth/register", json={
            "username": USERNAME, "email": "gankku.tester2026@gmail.com",
            "password": "abc12345", "confirm_password": "abc12345"}, timeout=60)
        print(r.status_code, r.text)
        assert r.status_code == 400

    def test_register_missing_fields(self):
        r = requests.post(f"{BASE_URL}/api/auth/register", json={"username": "x"}, timeout=60)
        assert r.status_code == 422

    @pytest.mark.parametrize("method,path", [("get", "/api/feed"), ("get", "/api/notifications"),
                                             ("get", "/api/users/1"), ("get", "/api/posts/3"),
                                             ("post", "/api/auth/logout")])
    def test_no_token_401(self, method, path):
        r = getattr(requests, method)(f"{BASE_URL}{path}", timeout=60)
        assert r.status_code == 401

    def test_invalid_token_401(self):
        r = requests.get(f"{BASE_URL}/api/feed", headers={"Authorization": "Bearer invalidtoken123"}, timeout=60)
        print(r.status_code, r.text)
        assert r.status_code == 401


# --- Feed / posts ---
class TestPosts:
    def test_feed(self, auth):
        r = requests.get(f"{BASE_URL}/api/feed", headers=auth["h"], timeout=60)
        assert r.status_code == 200
        posts = r.json()["posts"]
        assert isinstance(posts, list)
        if posts:
            p = posts[0]
            for k in ("id", "text", "images", "author", "reactions_count", "is_reacted", "comments_count"):
                assert k in p
            assert p["author"]["id"]

    def test_feed_pagination(self, auth):
        r = requests.get(f"{BASE_URL}/api/feed?limit=1", headers=auth["h"], timeout=60)
        posts = r.json()["posts"]
        if not posts:
            pytest.skip("empty feed")
        r2 = requests.get(f"{BASE_URL}/api/feed?limit=5&after_post_id={posts[0]['id']}", headers=auth["h"], timeout=60)
        assert r2.status_code == 200
        assert posts[0]["id"] not in [p["id"] for p in r2.json()["posts"]]

    def test_get_post_3(self, auth):
        r = requests.get(f"{BASE_URL}/api/posts/3", headers=auth["h"], timeout=60)
        assert r.status_code == 200
        assert r.json()["id"] == "3"

    def test_get_post_nonexistent(self, auth):
        r = requests.get(f"{BASE_URL}/api/posts/99999999", headers=auth["h"], timeout=60)
        print(r.status_code, r.text)
        assert r.status_code in (400, 404)

    def test_create_post_empty(self, auth):
        r = requests.post(f"{BASE_URL}/api/posts", data={"text": "  "}, headers=auth["h"], timeout=60)
        assert r.status_code == 400

    def test_create_and_get_post(self, auth, test_post):
        assert test_post["id"]
        assert "[test]" in test_post["text"]
        r = requests.get(f"{BASE_URL}/api/posts/{test_post['id']}", headers=auth["h"], timeout=60)
        assert r.status_code == 200
        assert r.json()["author"]["id"] == "3"

    def test_react_toggle(self, auth, test_post):
        pid = test_post["id"]
        r1 = requests.post(f"{BASE_URL}/api/posts/{pid}/react", json={"reaction": "1"}, headers=auth["h"], timeout=60)
        print("react1", r1.status_code, r1.text)
        assert r1.status_code == 200
        g = requests.get(f"{BASE_URL}/api/posts/{pid}", headers=auth["h"], timeout=60).json()
        print("after like", g["is_reacted"], g["reactions_count"])
        assert g["is_reacted"] is True and g["reactions_count"] == 1
        # frontend sends reaction: null to unlike
        r2 = requests.post(f"{BASE_URL}/api/posts/{pid}/react", json={"reaction": None}, headers=auth["h"], timeout=60)
        print("react null", r2.status_code, r2.text)
        g2 = requests.get(f"{BASE_URL}/api/posts/{pid}", headers=auth["h"], timeout=60).json()
        print("after unlike(null)", g2["is_reacted"], g2["reactions_count"])
        assert r2.status_code == 200
        assert g2["is_reacted"] is False and g2["reactions_count"] == 0

    def test_comments(self, auth, test_post):
        pid = test_post["id"]
        e = requests.post(f"{BASE_URL}/api/posts/{pid}/comments", json={"text": " "}, headers=auth["h"], timeout=60)
        assert e.status_code == 400
        r = requests.post(f"{BASE_URL}/api/posts/{pid}/comments", json={"text": "[test] comment"}, headers=auth["h"], timeout=60)
        print("comment", r.status_code, r.text)
        assert r.status_code == 200
        lst = requests.get(f"{BASE_URL}/api/posts/{pid}/comments", headers=auth["h"], timeout=60)
        assert lst.status_code == 200
        texts = [c["text"] for c in lst.json()["comments"]]
        assert "[test] comment" in texts

    def test_comments_post3(self, auth):
        r = requests.get(f"{BASE_URL}/api/posts/3/comments", headers=auth["h"], timeout=60)
        assert r.status_code == 200
        assert len(r.json()["comments"]) >= 1


# --- Users / notifications ---
class TestUsers:
    def test_get_user(self, auth):
        r = requests.get(f"{BASE_URL}/api/users/1", headers=auth["h"], timeout=60)
        assert r.status_code == 200
        assert r.json()["id"] == "1"

    def test_get_self(self, auth):
        r = requests.get(f"{BASE_URL}/api/users/3", headers=auth["h"], timeout=60)
        d = r.json()
        print(d)
        assert d["username"] == USERNAME

    def test_user_posts(self, auth):
        r = requests.get(f"{BASE_URL}/api/users/3/posts", headers=auth["h"], timeout=60)
        assert r.status_code == 200
        assert all(p["author"]["id"] == "3" for p in r.json()["posts"])

    def test_follow_toggle(self, auth):
        before = requests.get(f"{BASE_URL}/api/users/2", headers=auth["h"], timeout=60).json()
        r1 = requests.post(f"{BASE_URL}/api/users/2/follow", headers=auth["h"], timeout=60)
        print("follow1", r1.text)
        mid = requests.get(f"{BASE_URL}/api/users/2", headers=auth["h"], timeout=60).json()
        r2 = requests.post(f"{BASE_URL}/api/users/2/follow", headers=auth["h"], timeout=60)
        print("follow2", r2.text)
        after = requests.get(f"{BASE_URL}/api/users/2", headers=auth["h"], timeout=60).json()
        print("is_following", before["is_following"], mid["is_following"], after["is_following"])
        assert r1.status_code == 200 and r2.status_code == 200
        assert r1.json()["follow_status"] != r2.json()["follow_status"]
        assert after["is_following"] == before["is_following"]
        assert mid["is_following"] != before["is_following"]

    def test_notifications(self, auth):
        r = requests.get(f"{BASE_URL}/api/notifications", headers=auth["h"], timeout=60)
        assert r.status_code == 200
        assert isinstance(r.json()["notifications"], list)
