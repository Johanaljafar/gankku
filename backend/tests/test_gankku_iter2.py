"""Iteration 2: save/saved, groups/pages detail errors, chats read, auth guards (REAL site, read-mostly)."""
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


# --- Save / Saved toggle ---
class TestSave:
    def test_save_toggle_and_saved_list(self, h):
        posts = requests.get(f"{BASE_URL}/api/feed", headers=h, timeout=60).json()["posts"]
        p = next((x for x in posts if not x["is_saved"]), None)
        if not p:
            pytest.skip("all posts saved")
        pid = p["id"]
        r = requests.post(f"{BASE_URL}/api/posts/{pid}/save", headers=h, timeout=60)
        assert r.status_code == 200, r.text
        try:
            assert r.json()["saved"] is True
            saved = requests.get(f"{BASE_URL}/api/saved", headers=h, timeout=60).json()["posts"]
            assert pid in [x["id"] for x in saved]
            assert requests.get(f"{BASE_URL}/api/posts/{pid}", headers=h, timeout=60).json()["is_saved"] is True
        finally:
            r2 = requests.post(f"{BASE_URL}/api/posts/{pid}/save", headers=h, timeout=60)
        assert r2.json()["saved"] is False
        saved = requests.get(f"{BASE_URL}/api/saved", headers=h, timeout=60).json()["posts"]
        assert pid not in [x["id"] for x in saved]


# --- Group / Page detail invalid ids ---
class TestCommunityDetail:
    @pytest.mark.parametrize("path", ["groups/999999", "pages/999999", "groups/999999/posts", "pages/999999/posts"])
    def test_invalid_id(self, h, path):
        r = requests.get(f"{BASE_URL}/api/{path}", headers=h, timeout=60)
        print(path, r.status_code, r.text[:200])
        assert r.status_code in (400, 404) or (r.status_code == 200 and not r.json().get("id"))


# --- Chats read ---
class TestChatsRead:
    def test_chats_list_has_gankku(self, h):
        r = requests.get(f"{BASE_URL}/api/chats", headers=h, timeout=60)
        assert r.status_code == 200, r.text
        chats = r.json()["chats"]
        print([(c["user"]["id"], c["user"]["username"], (c["last_message"] or {}).get("text")) for c in chats])
        assert any(c["user"]["id"] == "1" for c in chats)

    def test_messages_decrypted(self, h):
        r = requests.get(f"{BASE_URL}/api/chats/1/messages", headers=h, timeout=60)
        assert r.status_code == 200, r.text
        msgs = r.json()["messages"]
        print([(m["id"], m["text"], m["from_me"]) for m in msgs[-5:]])
        assert msgs and all(isinstance(m["text"], str) for m in msgs)
        ids = [int(m["id"]) for m in msgs]
        assert ids == sorted(ids)

    def test_send_empty_rejected(self, h):
        r = requests.post(f"{BASE_URL}/api/chats/1/messages", headers=h, json={"text": "  "}, timeout=60)
        assert r.status_code == 400


# --- Auth guards on new endpoints ---
@pytest.mark.parametrize("method,path", [("get", "search?q=a"), ("get", "saved"), ("get", "chats"),
                                         ("get", "groups"), ("get", "pages"), ("post", "me")])
def test_no_token(method, path):
    r = getattr(requests, method)(f"{BASE_URL}/api/{path}", timeout=60)
    assert r.status_code == 401
