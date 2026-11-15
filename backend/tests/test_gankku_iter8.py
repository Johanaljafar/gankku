"""Iteration 8 retest: reply.audio, wav voice (msg 25), verification validation (REAL site - NO writes)."""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")


@pytest.fixture(scope="module")
def h():
    r = requests.post(f"{BASE_URL}/api/auth/login",
                      json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.text}")
    return {"Authorization": f"Bearer {r.json()['access_token']}", "X-User-Id": "3"}


@pytest.fixture(scope="module")
def msgs(h):
    r = requests.get(f"{BASE_URL}/api/chats/1/messages", headers=h, timeout=60)
    assert r.status_code == 200, r.text
    return {m["id"]: m for m in r.json()["messages"]}


# --- GET messages: reply + audio shape ---
class TestMessageShape:
    def test_all_have_audio_and_reply_keys(self, msgs):
        for m in msgs.values():
            assert "audio" in m and "reply" in m
            assert isinstance(m["audio"], str)

    def test_msg20_replies_to_19(self, msgs):
        if "20" not in msgs:
            pytest.skip("msg 20 not in latest 40")
        rp = msgs["20"]["reply"]
        assert rp and rp["id"] == "19"
        assert set(rp.keys()) == {"id", "text", "from_me", "media", "sticker", "audio"}
        assert isinstance(rp["from_me"], bool)
        if "19" in msgs:
            assert rp["text"] == msgs["19"]["text"]

    @pytest.mark.parametrize("mid", ["21", "22", "23", "25"])
    def test_voice_messages(self, msgs, mid):
        if mid not in msgs:
            pytest.skip(f"msg {mid} not in latest 40")
        m = msgs[mid]
        assert m["audio"].lower().split("?")[0].endswith((".mp3", ".m4a", ".aac", ".wav", ".ogg", ".webm")), m
        assert m["media"] == ""  # audio is not classified as photo
        assert m["has_attachment"] is True

    def test_voice_audio_url_reachable(self, msgs):
        m = msgs.get("21")
        if not m:
            pytest.skip("msg 21 missing")
        r = requests.get(m["audio"], timeout=30, stream=True)
        assert r.status_code == 200
        print("audio content-type:", r.headers.get("content-type"))

    def test_msg23_voice_reply_to_19(self, msgs):
        if "23" not in msgs:
            pytest.skip("msg 23 missing")
        assert msgs["23"]["reply"] and msgs["23"]["reply"]["id"] == "19"

    def test_chat_list_last_message_has_audio(self, h):
        r = requests.get(f"{BASE_URL}/api/chats", headers=h, timeout=60)
        assert r.status_code == 200
        c = next((c for c in r.json()["chats"] if c["user"]["id"] == "1"), None)
        assert c and c["last_message"] is not None
        assert "audio" in c["last_message"]
        print("last_message:", c["last_message"])


# --- Send validation (no writes) ---
class TestSendValidation:
    def test_text_reply_id_schema_accepted_empty_text_400(self, h):
        r = requests.post(f"{BASE_URL}/api/chats/1/messages", headers=h,
                          json={"text": "   ", "reply_id": "19"}, timeout=30)
        assert r.status_code == 400
        assert r.json()["detail"] == "Pesan tidak boleh kosong"

    def test_media_rejects_non_image_non_audio(self, h):
        r = requests.post(f"{BASE_URL}/api/chats/1/media", headers=h, data={"reply_id": "19"},
                          files={"file": ("a.txt", b"hello", "text/plain")}, timeout=30)
        assert r.status_code == 400
        assert r.json()["detail"] == "Hanya foto atau pesan suara yang bisa dikirim"

    def test_media_audio_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/chats/1/media",
                          files={"file": ("v.m4a", b"\x00" * 10, "audio/mp4")}, timeout=30)
        assert r.status_code == 401


# --- Verification validation (never submits a valid request) ---
class TestVerificationValidation:
    def test_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/verification", data={"name": "TEST_x"},
                          files={"passport": ("p.png", PNG, "image/png"), "photo": ("s.png", PNG, "image/png")},
                          timeout=30)
        assert r.status_code == 401, r.text

    def test_missing_name_422(self, h):
        r = requests.post(f"{BASE_URL}/api/verification", headers=h,
                          files={"passport": ("p.png", PNG, "image/png"), "photo": ("s.png", PNG, "image/png")},
                          timeout=30)
        assert r.status_code == 422

    def test_blank_name_400(self, h):
        r = requests.post(f"{BASE_URL}/api/verification", headers=h, data={"name": "   "},
                          files={"passport": ("p.png", PNG, "image/png"), "photo": ("s.png", PNG, "image/png")},
                          timeout=30)
        assert r.status_code == 400
        assert r.json()["detail"] == "Nama lengkap wajib diisi"

    def test_missing_selfie_422(self, h):
        r = requests.post(f"{BASE_URL}/api/verification", headers=h, data={"name": "TEST_x"},
                          files={"passport": ("p.png", PNG, "image/png")}, timeout=30)
        assert r.status_code == 422

    def test_non_image_passport_400(self, h):
        r = requests.post(f"{BASE_URL}/api/verification", headers=h, data={"name": "TEST_x"},
                          files={"passport": ("p.pdf", b"%PDF-1.4", "application/pdf"),
                                 "photo": ("s.png", PNG, "image/png")}, timeout=30)
        assert r.status_code == 400
        assert r.json()["detail"] == "Dokumen harus berupa foto"

    def test_non_image_selfie_400(self, h):
        r = requests.post(f"{BASE_URL}/api/verification", headers=h, data={"name": "TEST_x"},
                          files={"passport": ("p.png", PNG, "image/png"),
                                 "photo": ("s.txt", b"hi", "text/plain")}, timeout=30)
        assert r.status_code == 400
        assert r.json()["detail"] == "Dokumen harus berupa foto"


# --- Iter8: reply audio classification + wav voice ---
class TestIter8ReplyAudio:
    AUDIO_EXT = (".mp3", ".m4a", ".aac", ".wav", ".ogg", ".webm")

    def test_every_reply_has_audio_key_and_no_audio_in_media(self, msgs):
        for m in msgs.values():
            rp = m["reply"]
            if not rp:
                continue
            assert "audio" in rp, m["id"]
            assert not rp["media"].lower().split("?")[0].endswith(self.AUDIO_EXT), m["id"]
            if rp["audio"]:
                assert rp["audio"].lower().split("?")[0].endswith(self.AUDIO_EXT)

    def test_reply_audio_matches_replied_voice(self, msgs):
        checked = 0
        for m in msgs.values():
            rp = m["reply"]
            if rp and rp["id"] in msgs and msgs[rp["id"]]["audio"]:
                assert rp["audio"] == msgs[rp["id"]]["audio"] and rp["media"] == ""
                checked += 1
        print("replies-to-voice checked:", checked)

    def test_msg25_is_wav_and_reachable(self, msgs):
        m = msgs.get("25")
        if not m:
            pytest.skip("msg 25 missing")
        assert m["audio"].lower().split("?")[0].endswith(".wav"), m
        r = requests.get(m["audio"], timeout=30, stream=True)
        assert r.status_code == 200
        head = next(r.iter_content(12))
        print("msg25 ctype:", r.headers.get("content-type"), head[:12])
        assert head[:4] == b"RIFF" and head[8:12] == b"WAVE"

    def test_media_audio_wrong_type_still_rejected(self, h):
        r = requests.post(f"{BASE_URL}/api/chats/1/media", headers=h,
                          files={"file": ("voice.wav", b"abc", "text/plain")}, timeout=60)
        assert r.status_code == 400
