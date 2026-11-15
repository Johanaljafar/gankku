# Iteration 10: Google login endpoint + login regression
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")


@pytest.fixture
def s():
    x = requests.Session()
    x.headers.update({"Content-Type": "application/json"})
    return x


# Google auth endpoint validation
class TestGoogleAuth:
    def test_garbage_token_401(self, s):
        r = s.post(f"{BASE_URL}/api/auth/google", json={"id_token": "garbage"})
        assert r.status_code == 401, r.text
        assert r.json()["detail"] == "Login Google tidak valid, coba lagi"

    def test_jwt_shaped_fake_token_401(self, s):
        fake = "eyJhbGciOiJSUzI1NiIsImtpZCI6ImFiYyJ9.eyJhdWQiOiJ4In0.c2ln"
        r = s.post(f"{BASE_URL}/api/auth/google", json={"id_token": fake})
        assert r.status_code == 401, r.text
        assert r.json()["detail"] == "Login Google tidak valid, coba lagi"

    def test_empty_token_401(self, s):
        r = s.post(f"{BASE_URL}/api/auth/google", json={"id_token": ""})
        assert r.status_code == 401, r.text

    def test_missing_body_422(self, s):
        r = s.post(f"{BASE_URL}/api/auth/google")
        assert r.status_code == 422, r.text

    def test_missing_field_422(self, s):
        r = s.post(f"{BASE_URL}/api/auth/google", json={})
        assert r.status_code == 422, r.text


# Regression: username/password login
class TestLoginRegression:
    def test_login_ok(self, s):
        r = s.post(f"{BASE_URL}/api/auth/login", json={"username": "gankku_tester", "password": "Tester#2026"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["access_token"]
        assert d["user_id"] == "3"

    def test_login_wrong_password(self, s):
        r = s.post(f"{BASE_URL}/api/auth/login", json={"username": "gankku_tester", "password": "wrong-pass-xyz"})
        assert r.status_code >= 400
