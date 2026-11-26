"""Iteration 18 retest: /api/register-push returns 403 (never 401) for unknown sessions, and lazily
re-verifies pre-existing sessions via the token's notifications recipient_id. LIVE site: ONE login, logout at end."""
import hashlib
import os
from pathlib import Path

import pytest
import requests
from dotenv import dotenv_values
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
ENV = dotenv_values(Path(__file__).resolve().parents[1] / ".env")
USERNAME = "gankku_tester"
PASSWORD = "Tester#2026"


@pytest.fixture(scope="module")
def sessions():
    c = MongoClient(ENV["MONGO_URL"])
    yield c[ENV["DB_NAME"]]["sessions"]
    c.close()


@pytest.fixture(scope="module")
def auth():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": USERNAME, "password": PASSWORD}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code} {r.text}")
    d = r.json()
    assert d["user_id"] == "3" and d["access_token"]
    yield {"token": d["access_token"], "uid": d["user_id"], "hash": hashlib.sha256(d["access_token"].encode()).hexdigest()}


def reg(token, uid, platform="android"):
    h = {"Authorization": f"Bearer {token}"} if token else {}
    return requests.post(f"{BASE_URL}/api/register-push", headers=h,
                         json={"user_id": uid, "platform": platform, "device_token": "TEST_devtoken"}, timeout=60)


def assert_relay_500(r):
    # Placeholder EMERGENT_PUSH_KEY in preview -> relay 401 -> backend 500 (201 with a real key)
    assert r.status_code in (201, 500), r.text
    if r.status_code == 500:
        assert "EMERGENT_PUSH_KEY" in r.json()["detail"]


# ---- register-push: unknown session -> 403 ----
class TestA403:
    def test_no_auth_403(self):
        r = reg(None, "3")
        assert r.status_code == 403, r.text
        assert "masuk ulang" in r.json()["detail"]

    def test_random_token_403(self):
        r = reg("bogus-token-xyz-iter18", "3")
        assert r.status_code == 403, r.text

    def test_session_saved_at_login(self, auth, sessions):
        doc = sessions.find_one({"_id": auth["hash"]})
        assert doc and doc["user_id"] == "3"

    def test_mismatched_user_403(self, auth):
        assert reg(auth["token"], "999").status_code == 403

    def test_bad_platform_400(self, auth):
        assert reg(auth["token"], auth["uid"], "web").status_code == 400

    def test_correct_user_reaches_relay(self, auth):
        assert_relay_500(reg(auth["token"], auth["uid"]))


# ---- register-push: pre-existing session (no Mongo mapping) is re-verified via notifications ----
class TestBReverify:
    def test_mismatch_without_mapping_403_and_not_saved(self, auth, sessions):
        sessions.delete_one({"_id": auth["hash"]})
        r = reg(auth["token"], "999")
        assert r.status_code == 403, r.text
        assert sessions.find_one({"_id": auth["hash"]}) is None

    def test_correct_user_without_mapping_reverified(self, auth, sessions):
        sessions.delete_one({"_id": auth["hash"]})
        r = reg(auth["token"], auth["uid"])
        assert_relay_500(r)
        doc = sessions.find_one({"_id": auth["hash"]})
        assert doc and doc["user_id"] == "3", "mapping not re-saved after notifications verification"


# ---- logout: mapping removed, dead token -> 403 (not 401) ----
class TestZLogout:
    def test_logout_then_403(self, auth, sessions):
        r = requests.post(f"{BASE_URL}/api/auth/logout", headers={"Authorization": f"Bearer {auth['token']}"}, timeout=30)
        assert r.status_code == 200 and r.json()["ok"] is True
        assert sessions.find_one({"_id": auth["hash"]}) is None
        r2 = reg(auth["token"], auth["uid"])
        assert r2.status_code == 403, r2.text
        assert sessions.find_one({"_id": auth["hash"]}) is None
