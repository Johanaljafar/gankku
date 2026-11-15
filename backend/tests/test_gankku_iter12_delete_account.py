# Iteration 12: POST /api/auth/delete-account — negative/validation cases ONLY (never send correct pw for gankku_tester)
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
URL = f"{BASE_URL}/api/auth/delete-account"


@pytest.fixture(scope="module")
def tester():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE_URL}/api/auth/login", json={"username": "gankku_tester", "password": "Tester#2026"})
    if r.status_code != 200:
        pytest.skip(f"login failed {r.text}")
    d = r.json()
    s.headers.update({"Authorization": f"Bearer {d['access_token']}", "X-User-Id": d["user_id"]})
    return s


# Delete-account validation
class TestDeleteAccountValidation:
    def test_no_auth_401(self):
        r = requests.post(URL, json={"password": "whatever"})
        assert r.status_code == 401, r.text

    def test_missing_password_422(self, tester):
        r = tester.post(URL, json={})
        assert r.status_code in (400, 422), r.text

    def test_empty_password_400(self, tester):
        r = tester.post(URL, json={"password": ""})
        assert r.status_code == 400, r.text
        assert r.json()["detail"] == "Masukkan password Anda"

    def test_wrong_password_400(self, tester):
        r = tester.post(URL, json={"password": "WrongPass#xyz"})
        assert r.status_code == 400, r.text
        assert r.json()["detail"] == "Password salah"

    def test_missing_user_id_header_400(self, tester):
        r = requests.post(URL, json={"password": "WrongPass#xyz"},
                          headers={"Authorization": tester.headers["Authorization"]})
        assert r.status_code == 400, r.text

    def test_account_still_alive_after_wrong_pw(self, tester):
        r = tester.post(f"{BASE_URL}/api/auth/login", json={"username": "gankku_tester", "password": "Tester#2026"})
        assert r.status_code == 200, r.text
        assert r.json()["user_id"] == "3"
