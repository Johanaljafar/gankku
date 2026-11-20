"""Iteration 14: Tulisan (blogs), polls, social embeds, hide post, sensitive-media moderation, feed cursor.
LIVE WoWonder site - everything created is prefixed TEST and deleted by id afterwards."""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
USERNAME = "gankku_tester"
PASSWORD = "Tester#2026"
YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"


@pytest.fixture(scope="session")
def auth():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": USERNAME, "password": PASSWORD}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code} {r.text}")
    d = r.json()
    h = {"Authorization": f"Bearer {d['access_token']}", "X-User-Id": str(d["user_id"])}
    yield {"h": h, "user_id": str(d["user_id"])}


# --- Feed cursor (regression) ---
def test_feed_shape_and_cursor(auth):
    r = requests.get(f"{BASE_URL}/api/feed?limit=5", headers=auth["h"], timeout=60)
    assert r.status_code == 200, r.text
    d = r.json()
    assert isinstance(d["posts"], list) and len(d["posts"]) > 0
    assert d["next"]
    r2 = requests.get(f"{BASE_URL}/api/feed?limit=5&after_post_id={d['next']}", headers=auth["h"], timeout=60)
    assert r2.status_code == 200
    ids1 = {p["id"] for p in d["posts"]}
    ids2 = {p["id"] for p in r2.json()["posts"]}
    assert ids2 and not (ids1 & ids2), f"page overlap {ids1 & ids2}"


# --- Blogs ---
class TestBlogs:
    def test_list(self, auth):
        r = requests.get(f"{BASE_URL}/api/blogs", headers=auth["h"], timeout=60)
        assert r.status_code == 200, r.text
        blogs = r.json()["blogs"]
        assert blogs and blogs[0]["id"] and blogs[0]["title"]
        pytest.blog_ids = [b["id"] for b in blogs]
        pytest.blog_next = r.json()["next"]

    def test_pagination_no_duplicates(self, auth):
        if not getattr(pytest, "blog_next", None):
            pytest.skip("only one page of blogs")
        # The app sends offset=<count of loaded items>
        r = requests.get(f"{BASE_URL}/api/blogs?offset={len(pytest.blog_ids)}", headers=auth["h"], timeout=60)
        assert r.status_code == 200
        ids2 = [b["id"] for b in r.json()["blogs"]]
        print("page1", pytest.blog_ids[:3], "...", pytest.blog_ids[-3:], "page2(offset=count)", ids2[:5])
        assert ids2 and not set(ids2) & set(pytest.blog_ids), "offset=count returns overlapping/empty page"

    def test_detail(self, auth):
        bid = pytest.blog_ids[0]
        r = requests.get(f"{BASE_URL}/api/blogs/{bid}", headers=auth["h"], timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["id"] == bid and d["title"] and isinstance(d["blocks"], list) and d["blocks"]
        kinds = {b["type"] for b in d["blocks"]}
        print("block kinds", kinds)
        assert kinds <= {"text", "heading", "image", "link"}

    def test_detail_404(self, auth):
        r = requests.get(f"{BASE_URL}/api/blogs/99999999", headers=auth["h"], timeout=60)
        assert r.status_code == 404

    def test_comments_list_and_empty_validation(self, auth):
        bid = pytest.blog_ids[0]
        r = requests.get(f"{BASE_URL}/api/blogs/{bid}/comments", headers=auth["h"], timeout=60)
        assert r.status_code == 200 and isinstance(r.json()["comments"], list)
        r = requests.post(f"{BASE_URL}/api/blogs/{bid}/comments", json={"text": "  "}, headers=auth["h"], timeout=60)
        assert r.status_code == 400


# --- Polls ---
class TestPolls:
    def test_list_contains_post_40(self, auth):
        r = requests.get(f"{BASE_URL}/api/polls", headers=auth["h"], timeout=60)
        assert r.status_code == 200, r.text
        polls = r.json()["polls"]
        assert all(p["poll"] for p in polls)
        p40 = next((p for p in polls if p["id"] == "40"), None)
        assert p40, f"poll 40 missing: {[p['id'] for p in polls]}"
        print("poll 40", p40["poll"])
        assert p40["poll"]["voted_id"] == "1"
        assert sum(o["percent"] for o in p40["poll"]["options"]) in range(99, 102)

    @pytest.mark.parametrize("body,code", [
        ({"question": "TEST q?", "options": ["a"]}, 400),
        ({"question": "TEST q?", "options": ["a", "b", "c", "d", "e", "f", "g"]}, 400),
        ({"question": "TEST q?", "options": ["Same", "same"]}, 400),
        ({"question": "  ", "options": ["a", "b"]}, 400),
        ({"question": "TEST q?", "options": ["a", "  "]}, 400),
    ])
    def test_create_validation(self, auth, body, code):
        r = requests.post(f"{BASE_URL}/api/polls", json=body, headers=auth["h"], timeout=60)
        assert r.status_code == code, r.text

    def test_create_vote_delete(self, auth):
        r = requests.post(f"{BASE_URL}/api/polls", json={"question": "TEST_T1 poll iter14?", "options": ["TEST A", "TEST B"]},
                          headers=auth["h"], timeout=60)
        assert r.status_code == 200, r.text
        p = r.json()
        print("created poll", p.get("id"), p.get("poll"))
        try:
            assert p.get("id") and p["poll"] and len(p["poll"]["options"]) == 2
            opt = p["poll"]["options"][1]["id"]
            v = requests.post(f"{BASE_URL}/api/polls/vote/{opt}", headers=auth["h"], timeout=60)
            assert v.status_code == 200, v.text
            vd = v.json()
            print("vote", vd)
            assert vd["voted_id"] == opt and vd["total"] == 1
            assert next(o for o in vd["options"] if o["id"] == opt)["percent"] == 100
            lst = requests.get(f"{BASE_URL}/api/polls", headers=auth["h"], timeout=60).json()["polls"]
            assert any(x["id"] == p["id"] for x in lst)
            # Second vote on an already-voted poll
            v2 = requests.post(f"{BASE_URL}/api/polls/vote/{p['poll']['options'][0]['id']}", headers=auth["h"], timeout=60)
            print("second vote", v2.status_code, v2.text[:300])
        finally:
            if p.get("id"):
                d = requests.delete(f"{BASE_URL}/api/posts/{p['id']}", headers=auth["h"], timeout=60)
                print("cleanup poll", d.status_code)


# --- Embeds: text post with a YouTube link ---
def test_text_post_with_youtube_link(auth):
    r = requests.post(f"{BASE_URL}/api/posts", data={"text": f"TEST_T1 embed {YT}", "privacy": "0"}, headers=auth["h"], timeout=60)
    assert r.status_code == 200, r.text
    p = r.json()
    try:
        assert p.get("id") and YT in p["text"], p.get("text")
        pytest.embed_post_id = p["id"]
        feed = requests.get(f"{BASE_URL}/api/feed?limit=10", headers=auth["h"], timeout=60).json()["posts"]
        fp = next((x for x in feed if x["id"] == p["id"]), None)
        assert fp and YT in fp["text"] and not fp["images"] and not fp["video"]
    finally:
        if p.get("id"):
            requests.delete(f"{BASE_URL}/api/posts/{p['id']}", headers=auth["h"], timeout=60)


# --- Hide post ---
class TestHide:
    def test_hide_requires_user(self, auth):
        r = requests.post(f"{BASE_URL}/api/posts/40/hide", headers={"Authorization": auth["h"]["Authorization"]}, timeout=60)
        assert r.status_code == 401

    def test_hide_own_post_excluded_then_unhide(self, auth):
        # Own TEST post: the site refuses site-level hiding of own posts, so this doesn't touch site state for others' posts.
        r = requests.post(f"{BASE_URL}/api/posts", data={"text": "TEST_T1 hide me", "privacy": "0"}, headers=auth["h"], timeout=60)
        pid = r.json().get("id")
        assert pid
        try:
            h = requests.post(f"{BASE_URL}/api/posts/{pid}/hide", headers=auth["h"], timeout=60)
            assert h.status_code == 200 and h.json()["ok"]
            feed = requests.get(f"{BASE_URL}/api/feed?limit=10", headers=auth["h"], timeout=60).json()["posts"]
            assert pid not in {x["id"] for x in feed}
            u = requests.delete(f"{BASE_URL}/api/posts/{pid}/hide", headers=auth["h"], timeout=60)
            assert u.status_code == 200
            feed = requests.get(f"{BASE_URL}/api/feed?limit=10", headers=auth["h"], timeout=60).json()["posts"]
            assert pid in {x["id"] for x in feed}, "post not back in feed after unhide"
        finally:
            requests.delete(f"{BASE_URL}/api/posts/{pid}/hide", headers=auth["h"], timeout=60)
            requests.delete(f"{BASE_URL}/api/posts/{pid}", headers=auth["h"], timeout=60)


# --- Moderation ---
class TestModeration:
    def test_non_site_urls_ignored(self):
        r = requests.post(f"{BASE_URL}/api/moderation/check", json={"urls": ["https://example.com/a.jpg", "http://gankku.sbs/x.jpg"]}, timeout=60)
        assert r.status_code == 200
        assert r.json() == {"results": {}, "pending": []}

    def test_queue_then_result(self, auth):
        feed = requests.get(f"{BASE_URL}/api/feed?limit=30", headers=auth["h"], timeout=60).json()["posts"]
        imgs = [i for p in feed for i in p["images"] if "gankku.sbs" in i][:2]
        if not imgs:
            pytest.skip("no site images in feed")
        r = requests.post(f"{BASE_URL}/api/moderation/check", json={"urls": imgs}, timeout=60)
        assert r.status_code == 200
        d = r.json()
        print("first", d)
        assert set(d["pending"]) | set(d["results"]) == set(imgs)
        res = {}
        for _ in range(10):
            time.sleep(4)
            res = requests.post(f"{BASE_URL}/api/moderation/check", json={"urls": imgs}, timeout=60).json()
            if not res["pending"]:
                break
        print("later", res)
        assert not res["pending"] and all(isinstance(v, bool) for v in res["results"].values())
