# Iteration 13: retest of delete-account fixes (per-username login limiter, auth regression).
# Keep failed site logins minimal: the live WoWonder site locks the backend IP after ~5 failures.
import os
import uuid

import pytest
import requests

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")).rstrip("/")
MAIN_USER = ("gankku_tester", "Tester#2026")


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


def login(s, u, p):
    return s.post(f"{BASE_URL}/api/auth/login", json={"username": u, "password": p}, timeout=60)


# Regression: main tester login still works
def test_main_tester_login(s):
    r = login(s, *MAIN_USER)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["user_id"] == "3"
    assert isinstance(d["access_token"], str) and len(d["access_token"]) > 20


# FIX 2: per-username limiter -> 3 unknown-username failures, then 429 without reaching the site
def test_login_limiter_unknown_username(s):
    name = f"zz_nouser_{uuid.uuid4().hex[:8]}"
    codes = []
    for _ in range(3):
        r = login(s, name, "whatever123")
        codes.append((r.status_code, r.json().get("detail")))
    print("first 3:", codes)
    assert all(c == 400 for c, _ in codes), codes
    assert all(d == "Username tidak ditemukan" for _, d in codes), codes
    r = login(s, name, "whatever123")
    assert r.status_code == 429, r.text
    assert r.json()["detail"] == "Terlalu banyak percobaan. Coba lagi dalam 10 menit"
    # limiter key is case-insensitive
    r = login(s, name.upper(), "whatever123")
    assert r.status_code == 429, r.text


# Limiter is per username: main tester unaffected
def test_main_tester_not_affected_by_other_lock(s):
    r = login(s, *MAIN_USER)
    assert r.status_code == 200, r.text


# delete-account basic guards (no site login involved)
def test_delete_account_requires_auth(s):
    r = s.post(f"{BASE_URL}/api/auth/delete-account", json={"password": "x"}, timeout=30)
    assert r.status_code == 401
    assert r.json()["detail"] == "Silakan masuk terlebih dahulu"


def test_delete_account_empty_password(s):
    tok = login(s, *MAIN_USER).json()["access_token"]
    r = s.post(f"{BASE_URL}/api/auth/delete-account", json={"password": ""},
               headers={"Authorization": f"Bearer {tok}", "X-User-Id": "3"}, timeout=30)
    assert r.status_code == 400
    assert r.json()["detail"] == "Masukkan password Anda"
