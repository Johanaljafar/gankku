"""Iteration 16 retest: post_text keeps hashtag/mention text, real links (TikTok/YouTube) still restored.
LIVE WoWonder site - TEST content deleted by id."""
import os
import re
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
    yield {"h": {"Authorization": f"Bearer {d['access_token']}", "X-User-Id": str(d["user_id"])}}


def _feed(auth, n=40):
    r = requests.get(f"{BASE_URL}/api/feed?limit={n}", headers=auth["h"], timeout=60)
    assert r.status_code == 200, r.text
    return r.json()["posts"]


def _create(auth, text):
    r = requests.post(f"{BASE_URL}/api/posts", data={"text": text, "privacy": "0"}, headers=auth["h"], timeout=60)
    assert r.status_code == 200, r.text
    return r.json()


def _delete(auth, pid):
    if pid:
        requests.delete(f"{BASE_URL}/api/posts/{pid}", headers=auth["h"], timeout=60)


# Hashtags: no post text should contain hashtag/mention URLs
def test_feed_no_hashtag_urls(auth):
    feed = _feed(auth)
    bad = [(p["id"], p["text"][:120]) for p in feed if re.search(r"gankku\.sbs/(hashtag/|@)", p["text"] or "")]
    for pid in ("36", "37", "38"):
        p = next((x for x in feed if x["id"] == pid), None)
        print(pid, repr(p["text"][:200]) if p else "NOT IN FEED")
    assert not bad, bad


def test_posts_36_38_show_hashtag_text(auth):
    feed = {p["id"]: p for p in _feed(auth)}
    present = [pid for pid in ("36", "37", "38") if pid in feed]
    if not present:
        pytest.skip("posts 36-38 not in feed")
    for pid in present:
        t = feed[pid]["text"]
        assert "https://gankku.sbs/hashtag" not in t
    assert any("#ai" in feed[pid]["text"].lower() for pid in present), [feed[p]["text"][:100] for p in present]


# Mentions: create post with @mention and verify visible text kept
def test_mention_kept(auth):
    p = _create(auth, "TEST_T1 mention @gankku_tester #testtag")
    try:
        fp = next((x for x in _feed(auth, 15) if x["id"] == p["id"]), None)
        assert fp
        print("mention feed text:", repr(fp["text"]), "create:", repr(p.get("text")))
        assert "@gankku_tester" in fp["text"] or "gankku_tester" in fp["text"]
        assert "#testtag" in fp["text"]
        assert "gankku.sbs/hashtag" not in fp["text"] and "gankku.sbs/@" not in fp["text"]
    finally:
        _delete(auth, p.get("id"))


# Real links still restored
def test_tiktok_full_link(auth):
    p = _create(auth, f"TEST_T1 tt16 {TT}")
    try:
        fp = next((x for x in _feed(auth, 15) if x["id"] == p["id"]), None)
        assert fp
        print("tt:", repr(fp["text"]))
        assert TT in fp["text"] and "...." not in fp["text"]
        assert TT in p["text"]
    finally:
        _delete(auth, p.get("id"))


def test_youtube_link(auth):
    p = _create(auth, f"TEST_T1 yt16 {YT}")
    try:
        fp = next((x for x in _feed(auth, 15) if x["id"] == p["id"]), None)
        assert fp
        print("yt:", repr(fp["text"]))
        assert "youtu.be/dQw4w9WgXcQ" in fp["text"] or "watch?v=dQw4w9WgXcQ" in fp["text"]
    finally:
        _delete(auth, p.get("id"))


# Smoke: blogs + polls lists
def test_blogs_and_polls_lists(auth):
    b = requests.get(f"{BASE_URL}/api/blogs", headers=auth["h"], timeout=60)
    assert b.status_code == 200 and isinstance(b.json()["blogs"], list)
    p = requests.get(f"{BASE_URL}/api/polls", headers=auth["h"], timeout=60)
    assert p.status_code == 200, p.text
    print("blogs", len(b.json()["blogs"]), "polls keys", list(p.json().keys()))
