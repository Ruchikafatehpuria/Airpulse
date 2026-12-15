"""Website: every page renders, sign-up and unsubscribe work, admin is protected.
Uses a fake forecast so no internet is needed."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402

import app as webapp  # noqa: E402
from airalert import config, predictor, storage  # noqa: E402

SMOGGY = dict(target_date="2025-11-12", wind_kmh=2.0, night_min_temp=11.0, morning_rh=93,
              night_blh=30, today_aqi=425, model_aqi=380, node_trend_pct=15, smog_season=True)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "SUBSCRIBERS_FILE", tmp_path / "subscribers.json")
    monkeypatch.setattr(config, "TEAM_FILE", tmp_path / "team.json")
    monkeypatch.setattr(config, "DB_PATH", tmp_path / "test.db")
    fc = predictor.predict(SMOGGY)
    fc.update(generated_at="2025-11-11T20:00:00", node_source="simulated",
              location={"name": "New Delhi", "lat": 28.6, "lon": 77.2},
              advice={g: ["Wear an N95 mask."] for g in ("rider", "police", "teacher", "general")})
    hourly = [{"time": "2025-11-11T20:00", "temperature": 12, "humidity": 90, "wind": 2, "blh": 30,
               "pm25": 200, "pm10": 300, "aqi": 380}]
    monkeypatch.setattr(webapp, "current", lambda refresh=False: (fc, hourly, []))
    webapp._hits.clear()
    webapp.app.config["TESTING"] = True
    return webapp.app.test_client()


@pytest.mark.parametrize("path", ["/", "/dashboard", "/map", "/forecast", "/analytics", "/model", "/health",
                                  "/about", "/alerts", "/m", "/admin/login", "/healthz"])
def test_pages_render(client, path):
    r = client.get(path)
    assert r.status_code == 200


@pytest.mark.parametrize("old,new", [("/how-it-works", "/about#method"), ("/research", "/about#research"),
                                     ("/hardware", "/about#hardware"), ("/team", "/about#team"), ("/subscribe", "/alerts")])
def test_old_addresses_redirect(client, old, new):
    r = client.get(old)
    assert r.status_code == 301 and r.headers["Location"].endswith(new)


def test_unknown_page_is_404(client):
    assert client.get("/no-such-page").status_code == 404


def test_forecast_api_has_tomorrows_warning(client):
    d = client.get("/api/forecast").get_json()
    assert d["headline"] == "Very poor or severe air likely tomorrow"
    assert d["advice"]["rider"] == ["Wear an N95 mask."]


def test_subscribe_and_unsubscribe(client):
    r = client.post("/api/subscribe", json={"name": "Arjun", "group": "rider", "channel": "sms", "to": "98765 43210"})
    assert r.status_code == 200 and r.get_json()["contact"] == "+919876543210"
    subs = json.loads(config.SUBSCRIBERS_FILE.read_text())
    assert any(s["to"] == "+919876543210" and s["group"] == "rider" for s in subs)
    # same number again updates, does not duplicate
    client.post("/api/subscribe", json={"name": "Arjun", "group": "police", "channel": "sms", "to": "9876543210"})
    subs = [s for s in json.loads(config.SUBSCRIBERS_FILE.read_text()) if s["to"] == "+919876543210"]
    assert len(subs) == 1 and subs[0]["group"] == "police"
    r = client.post("/api/unsubscribe", json={"to": "09876543210"})
    assert r.get_json()["removed"] == 1


@pytest.mark.parametrize("body,error", [
    ({"name": "", "group": "rider", "channel": "sms", "to": "9876543210"}, "name"),
    ({"name": "A", "group": "pilot", "channel": "sms", "to": "9876543210"}, "who you are"),
    ({"name": "A", "group": "rider", "channel": "fax", "to": "9876543210"}, "how to get"),
    ({"name": "A", "group": "rider", "channel": "sms", "to": "12345"}, "mobile number"),
    ({"name": "A", "group": "rider", "channel": "email", "to": "not-an-email"}, "email"),
])
def test_subscribe_validation(client, body, error):
    r = client.post("/api/subscribe", json=body)
    assert r.status_code == 400 and error in r.get_json()["error"]


def test_signup_rate_limit(client):
    for i in range(6):
        assert client.post("/api/subscribe", json={"name": "A", "group": "rider", "channel": "email",
                                                   "to": f"a{i}@x.in"}).status_code == 200
    assert client.post("/api/subscribe", json={"name": "A", "group": "rider", "channel": "email",
                                               "to": "z@x.in"}).status_code == 429


def test_admin_is_protected(client):
    assert client.get("/admin").status_code == 302
    assert client.post("/api/alerts/test").status_code == 401
    assert client.post("/api/admin/team", json={}).status_code == 401
    assert client.post("/admin/login", data={"password": "wrong"}).status_code == 200
    r = client.post("/admin/login", data={"password": config.ADMIN_PASSWORD})
    assert r.status_code == 302
    assert client.get("/admin").status_code == 200


def test_admin_login_ignores_offsite_redirect(client):
    r = client.post("/admin/login?next=//evil.example", data={"password": config.ADMIN_PASSWORD})
    assert r.headers["Location"].endswith("/admin")


def test_admin_team_edit_shows_in_team_api(client):
    client.post("/admin/login", data={"password": config.ADMIN_PASSWORD})
    client.post("/api/admin/team", json={"team_name": "Clear Skies", "college": "",
                                         "members": [{"name": "Asha", "usn": "1RN00XX000", "role": "Hardware"}]})
    t = client.get("/api/team").get_json()
    assert t["team_name"] == "Clear Skies" and t["members"][0]["name"] == "Asha"
    assert len(t["members"]) == 6                    # padded to 6 slots


def test_team_names_are_escaped_on_admin_page(client):
    client.post("/admin/login", data={"password": config.ADMIN_PASSWORD})
    client.post("/api/admin/team", json={"team_name": "<script>x</script>", "members": []})
    assert "<script>x</script>" not in client.get("/admin").get_data(as_text=True)


def test_admin_test_alert_reaches_console_subscriber(client):
    storage.connect().__enter__()  # create the temp DB
    client.post("/admin/login", data={"password": config.ADMIN_PASSWORD})
    r = client.post("/api/alerts/test").get_json()
    assert r["sent"] >= 1
