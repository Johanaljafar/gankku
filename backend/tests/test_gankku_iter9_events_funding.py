"""Iteration 9: Events (Acara) + Funding (Penggalangan dana) via WoWonder proxy. REAL site - cleans up created data."""
import os
import struct
import zlib
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
T = 90


def make_png(w=64, h=64):
    raw = b"".join(b"\x00" + b"\xff\x80\x00" * w for _ in range(h))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


PNG = make_png()


@pytest.fixture(scope="module")
def h():
    r = requests.post(f"{BASE_URL}/api/auth/login",
                      json={"username": "gankku_tester", "password": "Tester#2026"}, timeout=60)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.text}")
    return {"Authorization": f"Bearer {r.json()['access_token']}", "X-User-Id": "3"}


EV_OK = {"name": "TEST Acara Otomatis", "location": "TEST Lokasi Jakarta", "description": "TEST deskripsi acara otomatis",
         "start_date": "2027-03-10", "start_time": "19:00", "end_date": "2027-03-10", "end_time": "21:00"}


# --- Events list ---
class TestEventLists:
    @pytest.mark.parametrize("t", ["events", "going", "interested", "invited", "my_events", "past"])
    def test_list_types(self, h, t):
        r = requests.get(f"{BASE_URL}/api/events", params={"type": t}, headers=h, timeout=T)
        assert r.status_code == 200, r.text
        evs = r.json()["events"]
        assert isinstance(evs, list)
        for e in evs:
            for k in ("id", "name", "start_date", "start_time", "end_date", "location", "is_owner", "going_count", "host"):
                assert k in e

    def test_invalid_type(self, h):
        r = requests.get(f"{BASE_URL}/api/events", params={"type": "bogus"}, headers=h, timeout=T)
        assert r.status_code == 400

    def test_event1_detail(self, h):
        r = requests.get(f"{BASE_URL}/api/events/1", headers=h, timeout=T)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["id"] == "1" and d["is_owner"] is True
        assert len(d["start_date"]) == 10 and d["start_date"][4] == "-"
        assert "going_users" in d

    def test_event_not_found(self, h):
        r = requests.get(f"{BASE_URL}/api/events/99999999", headers=h, timeout=T)
        print("missing event:", r.status_code, r.text[:200])
        assert r.status_code == 404


# --- Event create validation ---
class TestEventValidation:
    @pytest.mark.parametrize("patch,msg", [
        ({"name": "abc"}, "Nama acara"),
        ({"description": "short"}, "Deskripsi"),
        ({"start_date": "2027-13-40"}, "Format"),
        ({"start_time": "25:99"}, "Format"),
        ({"end_date": "2027-03-09"}, "selesai"),
    ])
    def test_invalid(self, h, patch, msg):
        r = requests.post(f"{BASE_URL}/api/events", data={**EV_OK, **patch}, headers=h, timeout=T)
        assert r.status_code == 400, r.text
        assert msg in r.json()["detail"]

    def test_empty_location(self, h):
        r = requests.post(f"{BASE_URL}/api/events", data={**EV_OK, "location": "   "}, headers=h, timeout=T)
        print("empty location:", r.status_code, r.text[:200])
        assert r.status_code == 400


# --- Event full lifecycle ---
class TestEventLifecycle:
    def test_create_toggle_delete(self, h):
        files = {"cover": ("cover.png", PNG, "image/png")}
        r = requests.post(f"{BASE_URL}/api/events", data=EV_OK, files=files, headers=h, timeout=T)
        assert r.status_code == 200, r.text
        ev = r.json()
        eid = ev["id"]
        print("created event", eid, ev)
        assert eid and eid != "None"
        try:
            d = requests.get(f"{BASE_URL}/api/events/{eid}", headers=h, timeout=T).json()
            assert d["name"] == EV_OK["name"] and d["location"] == EV_OK["location"]
            assert d["start_date"] == "2027-03-10" and d["start_time"] == "19:00" and d["end_time"] == "21:00"
            assert d["is_owner"] is True
            print("cover:", d["cover"])
            mine = requests.get(f"{BASE_URL}/api/events", params={"type": "my_events"}, headers=h, timeout=T).json()["events"]
            assert any(e["id"] == eid for e in mine)

            g1 = requests.post(f"{BASE_URL}/api/events/{eid}/go", headers=h, timeout=T).json()
            d = requests.get(f"{BASE_URL}/api/events/{eid}", headers=h, timeout=T).json()
            print("after go", g1, d["is_going"], d["going_count"])
            assert d["is_going"] == g1["is_going"]
            g2 = requests.post(f"{BASE_URL}/api/events/{eid}/go", headers=h, timeout=T).json()
            assert g2["is_going"] != g1["is_going"]

            i1 = requests.post(f"{BASE_URL}/api/events/{eid}/interest", headers=h, timeout=T).json()
            d = requests.get(f"{BASE_URL}/api/events/{eid}", headers=h, timeout=T).json()
            print("after interest", i1, d["is_interested"], d["interested_count"])
            assert d["is_interested"] == i1["is_interested"]
            i2 = requests.post(f"{BASE_URL}/api/events/{eid}/interest", headers=h, timeout=T).json()
            assert i2["is_interested"] != i1["is_interested"]
        finally:
            dr = requests.delete(f"{BASE_URL}/api/events/{eid}", headers=h, timeout=T)
            assert dr.status_code == 200, dr.text
        g = requests.get(f"{BASE_URL}/api/events/{eid}", headers=h, timeout=T)
        assert g.status_code == 404, g.text


# --- Funding ---
FUND_OK = {"title": "TEST Dana Otomatis", "description": "TEST cerita penggalangan dana otomatis", "amount": "250000"}


class TestFunding:
    @pytest.mark.parametrize("t", ["funding", "user_funding"])
    def test_list(self, h, t):
        r = requests.get(f"{BASE_URL}/api/funding", params={"type": t}, headers=h, timeout=T)
        assert r.status_code == 200, r.text
        fs = r.json()["funding"]
        if t == "user_funding":
            assert all(f["is_owner"] for f in fs), fs
            assert any(f["id"] == "1" for f in fs)
        for f in fs:
            assert 0 <= f["percent"] <= 100

    def test_invalid_type(self, h):
        r = requests.get(f"{BASE_URL}/api/funding", params={"type": "pay"}, headers=h, timeout=T)
        assert r.status_code == 400

    def test_fund1_detail(self, h):
        r = requests.get(f"{BASE_URL}/api/funding/1", headers=h, timeout=T)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["id"] == "1" and d["is_owner"] is True
        assert isinstance(d["recent_donations"], list)
        assert "/show_fund/" in d["url"], d["url"]

    def test_fund_not_found(self, h):
        r = requests.get(f"{BASE_URL}/api/funding/99999999", headers=h, timeout=T)
        assert r.status_code == 404

    @pytest.mark.parametrize("patch,ctype,msg", [
        ({"title": "abc"}, "image/png", "Judul"),
        ({"description": "short"}, "image/png", "Cerita"),
        ({"amount": "0"}, "image/png", "Target"),
        ({"amount": "abc"}, "image/png", "Target"),
        ({}, "image/gif", "JPG"),
    ])
    def test_create_invalid(self, h, patch, ctype, msg):
        r = requests.post(f"{BASE_URL}/api/funding", data={**FUND_OK, **patch},
                          files={"image": ("x.png", PNG, ctype)}, headers=h, timeout=T)
        assert r.status_code == 400, r.text
        assert msg in r.json()["detail"]

    def test_create_missing_image(self, h):
        r = requests.post(f"{BASE_URL}/api/funding", data=FUND_OK, headers=h, timeout=T)
        assert r.status_code == 422

    def test_create_detail_delete(self, h):
        r = requests.post(f"{BASE_URL}/api/funding", data=FUND_OK,
                          files={"image": ("fund.png", PNG, "image/png")}, headers=h, timeout=T)
        assert r.status_code == 200, r.text
        f = r.json()
        print("created fund", f)
        fid = f.get("id")
        assert fid and fid != "1", f
        try:
            assert f["title"] == FUND_OK["title"]
            assert f["amount"] == 250000 and f["raised"] == 0 and f["percent"] == 0
            d = requests.get(f"{BASE_URL}/api/funding/{fid}", headers=h, timeout=T)
            assert d.status_code == 200, d.text
            assert d.json()["title"] == FUND_OK["title"] and "/show_fund/" in d.json()["url"]
        finally:
            dr = requests.delete(f"{BASE_URL}/api/funding/{fid}", headers=h, timeout=T)
            assert dr.status_code == 200, dr.text
        g = requests.get(f"{BASE_URL}/api/funding/{fid}", headers=h, timeout=T)
        assert g.status_code == 404, g.text
