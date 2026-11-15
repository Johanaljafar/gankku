"""Gankku social features (REAL production site): stories, search, groups, pages, profile edit, reactions, share, chat send."""
import io
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
ORIGINAL_ABOUT = "Akun uji aplikasi Gankku"


@pytest.fixture(scope="module")
def h():
    tok = os.environ.get("GANKKU_TOKEN")
    if not tok:
        r = requests.post(f"{BASE_URL}/api/auth/login",
                          json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60)
        if r.status_code != 200:
            pytest.skip(f"login failed {r.text}")
        tok = r.json()["access_token"]
    return {"Authorization": f"Bearer {tok}", "X-User-Id": "3"}


def _png():
    try:
        from PIL import Image
        b = io.BytesIO()
        Image.new("RGB", (64, 64), (200, 30, 60)).save(b, "PNG")
        return b.getvalue()
    except Exception:
        return None


# --- Stories ---
class TestStories:
    def test_list_stories(self, h):
        r = requests.get(f"{BASE_URL}/api/stories", headers=h, timeout=60)
        assert r.status_code == 200, r.text
        s = r.json()["stories"]
        mine = next((x for x in s if x["user"]["id"] == "3"), None)
        assert mine and mine["stories"][0]["media"].startswith("http")

    def test_create_story_missing_file(self, h):
        r = requests.post(f"{BASE_URL}/api/stories", headers=h, data={"description": "x"}, timeout=60)
        assert r.status_code == 422

    def test_create_and_delete_story(self, h):
        png = _png()
        if not png:
            pytest.skip("PIL missing")
        r = requests.post(f"{BASE_URL}/api/stories", headers=h, timeout=90,
                          files={"file": ("t.png", png, "image/png")}, data={"description": "[test] tmp story"})
        print("create", r.status_code, r.text)
        assert r.status_code == 200, r.text
        sid = r.json()["story_id"]
        assert sid
        lst = requests.get(f"{BASE_URL}/api/stories", headers=h, timeout=60).json()["stories"]
        mine = next(x for x in lst if x["user"]["id"] == "3")
        assert sid in [st["id"] for st in mine["stories"]]
        d = requests.delete(f"{BASE_URL}/api/stories/{sid}", headers=h, timeout=60)
        assert d.status_code == 200, d.text
        lst = requests.get(f"{BASE_URL}/api/stories", headers=h, timeout=60).json()["stories"]
        ids = [st["id"] for x in lst for st in x["stories"]]
        assert sid not in ids

    def test_stories_no_token(self):
        assert requests.get(f"{BASE_URL}/api/stories", timeout=60).status_code == 401


# --- Search ---
class TestSearch:
    def test_search_gank(self, h):
        r = requests.get(f"{BASE_URL}/api/search", params={"q": "gank"}, headers=h, timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        print({k: len(v) for k, v in d.items()})
        for k in ("users", "posts", "groups", "pages"):
            assert isinstance(d[k], list)
        assert any("gank" in u["username"].lower() for u in d["users"])

    def test_search_empty_q(self, h):
        assert requests.get(f"{BASE_URL}/api/search", params={"q": ""}, headers=h, timeout=60).status_code == 422


# --- Groups & Pages ---
class TestCommunities:
    @pytest.mark.parametrize("t", ["joined_groups", "my_groups"])
    def test_groups(self, h, t):
        r = requests.get(f"{BASE_URL}/api/groups", params={"type": t}, headers=h, timeout=60)
        print(t, r.status_code, r.text[:300])
        assert r.status_code == 200, r.text
        assert isinstance(r.json()["groups"], list)

    @pytest.mark.parametrize("t", ["liked_pages", "my_pages"])
    def test_pages(self, h, t):
        r = requests.get(f"{BASE_URL}/api/pages", params={"type": t}, headers=h, timeout=60)
        print(t, r.status_code, r.text[:300])
        assert r.status_code == 200, r.text
        assert isinstance(r.json()["pages"], list)

    def test_invalid_types(self, h):
        assert requests.get(f"{BASE_URL}/api/groups", params={"type": "x"}, headers=h, timeout=60).status_code == 400
        assert requests.get(f"{BASE_URL}/api/pages", params={"type": "x"}, headers=h, timeout=60).status_code == 400


# --- Profile edit (about only) ---
class TestEditProfile:
    def test_update_about_and_restore(self, h):
        new = f"[test] about {int(time.time())}"
        r = requests.post(f"{BASE_URL}/api/me", headers=h, data={"about": new}, timeout=60)
        assert r.status_code == 200, r.text
        u = requests.get(f"{BASE_URL}/api/users/3", headers=h, timeout=60).json()
        try:
            assert u["about"] == new
        finally:
            requests.post(f"{BASE_URL}/api/me", headers=h, data={"about": ORIGINAL_ABOUT}, timeout=60)
        u = requests.get(f"{BASE_URL}/api/users/3", headers=h, timeout=60).json()
        assert u["about"] == ORIGINAL_ABOUT


# --- Reactions 1-6 + null ---
class TestReactions:
    def test_all_reactions(self, h):
        posts = requests.get(f"{BASE_URL}/api/users/3/posts", headers=h, timeout=60).json()["posts"]
        if not posts:
            posts = requests.get(f"{BASE_URL}/api/feed", headers=h, timeout=60).json()["posts"]
        pid = posts[0]["id"]
        orig = posts[0]["reaction_type"] if posts[0]["is_reacted"] else None
        try:
            for rt in ["1", "2", "3", "4", "5", "6"]:
                r = requests.post(f"{BASE_URL}/api/posts/{pid}/react", headers=h, json={"reaction": rt}, timeout=60)
                assert r.status_code == 200, r.text
                p = requests.get(f"{BASE_URL}/api/posts/{pid}", headers=h, timeout=60).json()
                print(rt, r.json(), p["is_reacted"], p["reaction_type"], p["reactions_count"])
                assert p["is_reacted"] is True
                assert p["reaction_type"] == rt
            r = requests.post(f"{BASE_URL}/api/posts/{pid}/react", headers=h, json={"reaction": None}, timeout=60)
            print("null", r.status_code, r.text)
            assert r.status_code == 200, r.text
            p = requests.get(f"{BASE_URL}/api/posts/{pid}", headers=h, timeout=60).json()
            print("after null", p["is_reacted"], p["reaction_type"])
            assert p["is_reacted"] is False
        finally:
            if orig:
                requests.post(f"{BASE_URL}/api/posts/{pid}/react", headers=h, json={"reaction": orig}, timeout=60)


# --- Share (once, then delete shared post) ---
class TestShare:
    def test_share_and_cleanup(self, h):
        feed = requests.get(f"{BASE_URL}/api/feed", headers=h, timeout=60).json()["posts"]
        src = next((p for p in feed if p["author"]["id"] != "3"), None)
        if not src:
            pytest.skip("no foreign post to share")
        before = {p["id"] for p in requests.get(f"{BASE_URL}/api/users/3/posts", headers=h, timeout=60).json()["posts"]}
        r = requests.post(f"{BASE_URL}/api/posts/{src['id']}/share", headers=h, json={"text": "[test] share"}, timeout=60)
        print("share", src["id"], r.status_code, r.text)
        assert r.status_code == 200, r.text
        time.sleep(2)
        after = requests.get(f"{BASE_URL}/api/users/3/posts", headers=h, timeout=60).json()["posts"]
        new = [p for p in after if p["id"] not in before]
        print("new shared posts", [(p["id"], p["text"]) for p in new])
        for p in new:
            d = requests.delete(f"{BASE_URL}/api/posts/{p['id']}", headers=h, timeout=60)
            print("deleted", p["id"], d.status_code)
        assert len(new) == 1, "shared post not found on own timeline"
