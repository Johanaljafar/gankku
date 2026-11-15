"""Gankku chat proxy API tests (REAL production site). Sends exactly ONE '[test]' message to user 1."""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
USERNAME = "gankku_tester"
PASSWORD = "Tester#2026"
PEER = "1"


@pytest.fixture(scope="module")
def auth():
    # Reuse an existing token (GANKKU_TOKEN) to avoid WoWonder login lockout
    tok = os.environ.get("GANKKU_TOKEN")
    if tok:
        yield {"user_id": "3", "h": {"Authorization": f"Bearer {tok}", "X-User-Id": "3"}}
        return
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": USERNAME, "password": PASSWORD}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code} {r.text}")
    d = r.json()
    yield {"user_id": d["user_id"],
           "h": {"Authorization": f"Bearer {d['access_token']}", "X-User-Id": str(d["user_id"])}}


# --- Chat list ---
class TestChatList:
    def test_list_chats(self, auth):
        r = requests.get(f"{BASE_URL}/api/chats", headers=auth["h"], timeout=60)
        assert r.status_code == 200, r.text
        chats = r.json()["chats"]
        print(chats[:2])
        assert isinstance(chats, list) and len(chats) >= 1
        c = next((c for c in chats if c["user"]["id"] == PEER), None)
        assert c is not None, "conversation with user 1 missing"
        assert c["user"]["name"]
        assert isinstance(c["unread"], int) and isinstance(c["time"], int)
        lm = c["last_message"]
        assert lm and isinstance(lm["text"], str)
        # decrypted: should not look like raw base64 ciphertext
        assert not (lm["text"].endswith("==") and " " not in lm["text"]), lm["text"]

    def test_list_chats_no_token(self):
        r = requests.get(f"{BASE_URL}/api/chats", timeout=60)
        assert r.status_code == 401


# --- Messages ---
class TestMessages:
    def test_get_messages(self, auth):
        r = requests.get(f"{BASE_URL}/api/chats/{PEER}/messages", headers=auth["h"], timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        msgs = d["messages"]
        print([(m["id"], m["text"], m["from_me"]) for m in msgs][-5:])
        assert isinstance(d["typing"], bool)
        assert len(msgs) >= 2
        ids = [int(m["id"]) for m in msgs]
        assert ids == sorted(ids)
        mine = [m for m in msgs if m["from_me"]]
        assert any(m["text"].startswith("[test]") for m in mine), "decrypted [test] msg not found / from_me wrong"

    def test_messages_without_x_user_id(self, auth):
        h = {"Authorization": auth["h"]["Authorization"]}
        r = requests.get(f"{BASE_URL}/api/chats/{PEER}/messages", headers=h, timeout=60)
        assert r.status_code == 200
        print("from_me any without header:", any(m["from_me"] for m in r.json()["messages"]))

    def test_messages_no_token(self):
        r = requests.get(f"{BASE_URL}/api/chats/{PEER}/messages", timeout=60)
        assert r.status_code == 401

    def test_send_empty(self, auth):
        r = requests.post(f"{BASE_URL}/api/chats/{PEER}/messages", json={"text": "   "}, headers=auth["h"], timeout=60)
        assert r.status_code == 400
        assert isinstance(r.json()["detail"], str)

    def test_send_no_token(self):
        r = requests.post(f"{BASE_URL}/api/chats/{PEER}/messages", json={"text": "[test] x"}, timeout=60)
        assert r.status_code == 401

    def test_send_and_verify(self, auth):
        txt = f"[test] T1 backend chat check {int(time.time())}"
        r = requests.post(f"{BASE_URL}/api/chats/{PEER}/messages", json={"text": txt}, headers=auth["h"], timeout=60)
        print(r.status_code, r.text)
        assert r.status_code == 200
        d = r.json()
        assert d.get("text") == txt and d.get("from_me") is True
        g = requests.get(f"{BASE_URL}/api/chats/{PEER}/messages", headers=auth["h"], timeout=60).json()["messages"]
        assert g[-1]["text"] == txt and g[-1]["from_me"] is True
        cl = requests.get(f"{BASE_URL}/api/chats", headers=auth["h"], timeout=60).json()["chats"]
        c = next(c for c in cl if c["user"]["id"] == PEER)
        assert c["last_message"]["text"] == txt and c["last_message"]["from_me"] is True
