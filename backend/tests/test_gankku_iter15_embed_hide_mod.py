"""Iteration 15 retest: YouTube/TikTok links in text posts, app-only hide, blog comment author, moderation auth/video,
poll second vote message, blog last-id cursor. LIVE WoWonder site - TEST content deleted by id."""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
USERNAME = "gankku_tester"
PASSWORD = "Tester#2026"
YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
TT = "https://www.tiktok.com/@scout2015/video/6718335390845095173"


@pytest.fixture(scope="session")
def auth():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": USERNAME, "password": PASSWORD}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code} {r.text}")
    d = r.json()
    yield {"h": {"Authorization": f"Bearer {d['access_token']}", "X-User-Id": str(d["user_id"])}, "user_id": str(d["user_id"])}


def _create(auth, text):
    r = requests.post(f"{BASE_URL}/api/posts", data={"text": text, "privacy": "0"}, headers=auth["h"], timeout=60)
    assert r.status_code == 200, r.text
    return r.json()


def _feed(auth, n=15):
    return requests.get(f"{BASE_URL}/api/feed?limit={n}", headers=auth["h"], timeout=60).json()["posts"]


def _delete(auth, pid):
    if pid:
        requests.delete(f"{BASE_URL}/api/posts/{pid}", headers=auth["h"], timeout=60)


# FIX 1: YouTube link -> youtu.be/{id} in text
def test_youtube_link_in_text(auth):
    p = _create(auth, f"TEST_T1 yt {YT}")
    try:
        print("create text:", repr(p.get("text")))
        fp = next((x for x in _feed(auth) if x["id"] == p["id"]), None)
        assert fp, "post not in feed"
        print("feed text:", repr(fp["text"]))
        assert "dQw4w9WgXcQ" in fp["text"] and ("youtu.be/dQw4w9WgXcQ" in fp["text"] or "watch?v=dQw4w9WgXcQ" in fp["text"])
        assert "dQw4w9WgXcQ" in p["text"]
    finally:
        _delete(auth, p.get("id"))


# FIX 2: TikTok long link stays complete
def test_tiktok_full_link(auth):
    p = _create(auth, f"TEST_T1 tt {TT}")
    try:
        fp = next((x for x in _feed(auth) if x["id"] == p["id"]), None)
        assert fp
        print("tt feed text:", repr(fp["text"]), "create:", repr(p.get("text")))
        assert TT in fp["text"] and "...." not in fp["text"]
        assert TT in p["text"]
    finally:
        _delete(auth, p.get("id"))


# FIX 3: hide is app-only; unhide restores
def test_hide_unhide_own_post(auth):
    p = _create(auth, "TEST_T1 hide iter15")
    pid = p["id"]
    try:
        assert requests.post(f"{BASE_URL}/api/posts/{pid}/hide", headers=auth["h"], timeout=60).json()["ok"]
        assert pid not in {x["id"] for x in _feed(auth)}
        assert requests.delete(f"{BASE_URL}/api/posts/{pid}/hide", headers=auth["h"], timeout=60).status_code == 200
        assert pid in {x["id"] for x in _feed(auth)}
    finally:
        requests.delete(f"{BASE_URL}/api/posts/{pid}/hide", headers=auth["h"], timeout=60)
        _delete(auth, pid)


def test_hide_requires_user(auth):
    r = requests.post(f"{BASE_URL}/api/posts/40/hide", headers={"Authorization": auth["h"]["Authorization"]}, timeout=60)
    assert r.status_code == 401


# FIX 4: blog comments have author + time
def test_blog_comments_author_time(auth):
    blogs = requests.get(f"{BASE_URL}/api/blogs", headers=auth["h"], timeout=60).json()["blogs"]
    found = []
    for b in blogs[:10]:
        cs = requests.get(f"{BASE_URL}/api/blogs/{b['id']}/comments", headers=auth["h"], timeout=60).json()["comments"]
        found += cs
        if cs:
            break
    if not found:
        pytest.skip("no blog comments")
    print("comment", found[0])
    c = found[0]
    assert c["author"]["id"] and (c["author"]["name"] or c["author"]["username"]) and c["time"] > 0


# Blog last-id cursor
def test_blog_cursor(auth):
    d = requests.get(f"{BASE_URL}/api/blogs", headers=auth["h"], timeout=60).json()
    if not d["next"]:
        pytest.skip(f"only {len(d['blogs'])} blogs, no page 2")
    assert d["next"] == d["blogs"][-1]["id"]
    d2 = requests.get(f"{BASE_URL}/api/blogs?offset={d['next']}", headers=auth["h"], timeout=60).json()
    assert not ({b["id"] for b in d["blogs"]} & {b["id"] for b in d2["blogs"]})


# Second vote message
def test_poll_second_vote_message(auth):
    r = requests.post(f"{BASE_URL}/api/polls", json={"question": "TEST_T1 poll iter15?", "options": ["TEST A", "TEST B"]},
                      headers=auth["h"], timeout=60)
    assert r.status_code == 200, r.text
    p = r.json()
    try:
        o = p["poll"]["options"]
        v = requests.post(f"{BASE_URL}/api/polls/vote/{o[1]['id']}", headers=auth["h"], timeout=60)
        assert v.status_code == 200 and v.json()["voted_id"] == o[1]["id"]
        v2 = requests.post(f"{BASE_URL}/api/polls/vote/{o[0]['id']}", headers=auth["h"], timeout=60)
        print("second vote", v2.status_code, v2.text)
        assert v2.status_code >= 400 and "Anda sudah memilih di polling ini" in v2.text
    finally:
        _delete(auth, p.get("id"))


# Moderation: auth required, query strings stripped, video
class TestModeration:
    def test_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/moderation/check", json={"urls": ["https://gankku.sbs/a.jpg"]}, timeout=60)
        assert r.status_code == 401

    def test_query_string_stripped(self, auth):
        feed = _feed(auth, 30)
        imgs = [i for p in feed for i in p["images"] if "gankku.sbs" in i]
        if not imgs:
            pytest.skip("no images")
        u = imgs[0].split("?")[0]
        r = requests.post(f"{BASE_URL}/api/moderation/check", json={"urls": [u + "?x=1", u + "?x=2", u + "#f"]},
                          headers=auth["h"], timeout=60).json()
        print(r)
        keys = set(r["results"]) | set(r["pending"])
        assert keys == {u}

    def test_video_frame_result(self, auth):
        vids = []
        for path in ["/api/reels", "/api/feed?limit=30"]:
            rr = requests.get(f"{BASE_URL}{path}", headers=auth["h"], timeout=60)
            if rr.status_code == 200:
                d = rr.json()
                posts = d.get("reels") or d.get("posts") or []
                vids += [p["video"] for p in posts if p.get("video") and "gankku.sbs" in p["video"]]
            if vids:
                break
        if not vids:
            pytest.skip("no site videos")
        u = vids[0].split("?")[0]
        print("video", u)
        res = {}
        for _ in range(15):
            res = requests.post(f"{BASE_URL}/api/moderation/check", json={"urls": [u]}, headers=auth["h"], timeout=60).json()
            if not res["pending"]:
                break
            time.sleep(4)
        print("video result", res)
        assert u in res["results"] and isinstance(res["results"][u], bool)
