# Iteration 10/11: Google login removed (endpoint must 404) + username/password login regression
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")


@pytest.fixture
def s():
    x = requests.Session()
    x.headers.update({"Content-Type": "application/json"})
    return x


# Google auth endpoint removed in iteration 11
class TestGoogleAuthRemoved:
    def test_google_endpoint_404(self, s):
        r = s.post(f"{BASE_URL}/api/auth/google", json={"id_token": "garbage"})
        assert r.status_code == 404, r.text

    def test_google_endpoint_404_no_body(self, s):
        r = s.post(f"{BASE_URL}/api/auth/google")
        assert r.status_code == 404, r.text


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

    def test_login_empty_payload(self, s):
        r = s.post(f"{BASE_URL}/api/auth/login", json={})
        assert r.status_code == 422
