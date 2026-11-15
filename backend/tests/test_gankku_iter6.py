"""Iteration 6: Chat photo & sticker messages (POST /api/chats/{id}/media) on REAL site - minimal writes."""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
VALID_GIF = "https://fonts.gstatic.com/s/e/notoemoji/latest/1f44d/512.gif"


@pytest.fixture(scope="module")
def h():
    r = requests.post(f"{BASE_URL}/api/auth/login",
                      json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.text}")
    return {"Authorization": f"Bearer {r.json()['access_token']}", "X-User-Id": "3"}


# --- Validation errors (no writes) ---
class TestMediaValidation:
    def test_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/chats/1/media", data={"gif": VALID_GIF}, timeout=30)
        assert r.status_code == 401, r.text

    def test_neither_file_nor_gif(self, h):
        r = requests.post(f"{BASE_URL}/api/chats/1/media", headers=h, data={"hash_id": "x"}, timeout=30)
        assert r.status_code == 400
        assert r.json()["detail"] == "Pilih foto atau stiker"

    @pytest.mark.parametrize("gif", [
        "https://evil.com/a.gif",
        "https://fonts.gstatic.com/s/e/notoemoji/latest/1f44d/512.png",
        "http://fonts.gstatic.com/s/e/notoemoji/latest/1f44d/512.gif",
        "https://fonts.gstatic.com.evil.com/s/e/notoemoji/x.gif",
    ])
    def test_invalid_sticker(self, h, gif):
        r = requests.post(f"{BASE_URL}/api/chats/1/media", headers=h, data={"gif": gif}, timeout=30)
        assert r.status_code == 400
        assert r.json()["detail"] == "Stiker tidak valid"

    def test_non_image_file(self, h):
        r = requests.post(f"{BASE_URL}/api/chats/1/media", headers=h,
                          files={"file": ("a.txt", b"hello", "text/plain")}, timeout=30)
        assert r.status_code == 400
        assert r.json()["detail"] == "Hanya foto yang bisa dikirim"


# --- Rendering data for existing messages 16 (sticker) / 17 (photo) ---
class TestMessagesShape:
    def test_messages_have_sticker_and_media(self, h):
        r = requests.get(f"{BASE_URL}/api/chats/1/messages", headers=h, timeout=60)
        assert r.status_code == 200, r.text
        msgs = {m["id"]: m for m in r.json()["messages"]}
        print({k: (v["sticker"], v["media"], v["text"]) for k, v in msgs.items() if v["sticker"] or v["media"]})
        assert all("sticker" in m for m in msgs.values())
        assert "16" in msgs and msgs["16"]["sticker"].startswith("https://fonts.gstatic.com/s/e/notoemoji/")
        assert "17" in msgs and msgs["17"]["media"] and msgs["17"]["text"] == ""

    def test_chats_list_last_message(self, h):
        r = requests.get(f"{BASE_URL}/api/chats", headers=h, timeout=60)
        assert r.status_code == 200
        c = [c for c in r.json()["chats"] if c["user"]["id"] == "1"]
        assert c and c[0]["last_message"] is not None
        print("last", c[0]["last_message"])
        assert "sticker" in c[0]["last_message"]


# --- Single real photo upload (writes 1 message) ---
class TestPhotoUpload:
    def test_upload_photo(self, h):
        if not os.path.exists("/tmp/st.jpg"):
            pytest.skip("/tmp/st.jpg missing")
        with open("/tmp/st.jpg", "rb") as f:
            r = requests.post(f"{BASE_URL}/api/chats/1/media", headers=h,
                              files={"file": ("TEST_photo.jpg", f, "image/jpeg")},
                              data={"hash_id": "TEST_iter6"}, timeout=120)
        assert r.status_code == 200, r.text
        d = r.json()
        print("upload", d)
        assert d.get("from_me") is True
        assert d.get("media") and d["media"].startswith("http")
        assert d.get("sticker") == ""
        mid = d["id"]
        g = requests.get(f"{BASE_URL}/api/chats/1/messages", headers=h, timeout=60).json()["messages"]
        assert any(m["id"] == mid and m["media"] for m in g)
