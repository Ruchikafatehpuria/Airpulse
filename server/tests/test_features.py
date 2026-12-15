"""Planner (3-day outlook, best hours), personal alert settings, app install files."""
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402

from airalert import alerts, config, planner, predictor, storage  # noqa: E402
from test_website import client  # noqa: E402,F401  (reuse the fixture)


def hourly_rows(start, hours, pm=lambda h: 100):
    rows = []
    for i in range(hours):
        t = start + timedelta(hours=i)
        rows.append(dict(time=t.strftime("%Y-%m-%dT%H:00"), temperature=12.0, humidity=90, wind=2.0, blh=40,
                         pm25=pm(t.hour), pm10=pm(t.hour) * 1.5, aqi=300))
    return rows


def test_best_hours_finds_clean_afternoon():
    rows = hourly_rows(datetime(2025, 11, 12), 24, pm=lambda h: 40 if 13 <= h < 16 else 150)
    bh = planner.best_hours(rows, "2025-11-12")
    assert bh["best"]["from"] == "13:00" and bh["best"]["to"] == "16:00"
    assert bh["worst"]["pm25"] == 150
    assert len(bh["hours"]) == 16          # 06:00 to 21:00


def test_outlook_three_days_first_matches_main():
    rows = hourly_rows(datetime(2025, 11, 10), 24 * 5)
    now = datetime(2025, 11, 11, 20, 0)
    main = predictor.predict(predictor.build_features(rows, now=now))
    out = planner.outlook(rows, now=now, first=main)
    assert [d["date"] for d in out] == ["2025-11-12", "2025-11-13", "2025-11-14"]
    assert out[0]["level"] == main["level"] and out[0]["score"] == main["score"]
    assert [d["confidence"] for d in out] == ["High", "Medium", "Low"]


def test_outlook_stops_at_end_of_data():
    rows = hourly_rows(datetime(2025, 11, 10), 24 * 3)
    assert len(planner.outlook(rows, now=datetime(2025, 11, 11, 20))) == 1


# ---------- personal settings ----------
def test_subscribe_returns_private_settings_link(client):  # noqa: F811
    r = client.post("/api/subscribe", json={"name": "Priya", "group": "teacher", "channel": "email",
                                            "to": "priya@example.com", "min_level": "MODERATE"}).get_json()
    assert "/me/" in r["manage_url"] and r["min_level"] == "MODERATE"
    token = r["manage_url"].rsplit("/", 1)[-1]
    page = client.get(f"/me/{token}")
    assert page.status_code == 200 and "Priya" in page.get_data(as_text=True)
    assert "priya@example.com" not in page.get_data(as_text=True)      # contact is masked


def test_settings_update_pause_and_delete(client):  # noqa: F811
    r = client.post("/api/subscribe", json={"name": "S", "group": "police", "channel": "sms", "to": "9811111111"}).get_json()
    token = r["manage_url"].rsplit("/", 1)[-1]
    u = client.post(f"/api/me/{token}", json={"group": "rider", "min_level": "SEVERE", "paused": True}).get_json()
    assert u == {"ok": True, "group": "rider", "min_level": "SEVERE", "paused": True}
    assert client.post(f"/api/me/{token}", json={"min_level": "LOL"}).status_code == 400
    assert client.post(f"/api/me/{token}/delete").get_json()["ok"] is True
    assert client.get(f"/me/{token}").status_code == 404
    assert client.post(f"/api/me/{token}", json={"paused": False}).status_code == 404


def test_bad_token_is_404(client):  # noqa: F811
    assert client.get("/me/not-a-real-token").status_code == 404


def test_each_subscriber_gets_alerts_at_their_own_level(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "SUBSCRIBERS_FILE", tmp_path / "subs.json")
    monkeypatch.setattr(config, "DB_PATH", tmp_path / "t.db")
    sent = []
    monkeypatch.setattr(alerts, "send", lambda sub, body: sent.append(sub["name"]))
    alerts.upsert_subscriber("email", "a@x.in", "Careful", "teacher", "MODERATE")
    alerts.upsert_subscriber("email", "b@x.in", "Normal", "rider", "POOR")
    alerts.upsert_subscriber("email", "c@x.in", "Paused", "rider", "MODERATE")
    token = alerts.find_subscriber("email", "c@x.in")["token"]
    alerts.update_by_token(token, paused=True)
    fc = predictor.predict({"target_date": "2025-11-12", "wind_kmh": 4.0, "night_min_temp": 15,
                            "today_aqi": 160, "smog_season": True})       # a MODERATE night
    assert fc["level"] == "MODERATE"
    alerts.send_alerts(fc)
    assert sent == ["Careful"]                       # only the person who asked for Moderate


def test_settings_link_in_message_when_public_url_set(monkeypatch):
    monkeypatch.setattr(config, "PUBLIC_URL", "https://airalert.example")
    link = alerts.settings_link({"token": "abc"})
    msg = alerts.compose(predictor.predict({"target_date": "2025-11-12", "today_aqi": 400, "wind_kmh": 2}), "rider", "A", link)
    assert "https://airalert.example/me/abc" in msg


# ---------- installable app ----------
def test_manifest_and_service_worker(client):  # noqa: F811
    m = client.get("/manifest.webmanifest")
    assert m.status_code == 200 and json.loads(m.data)["short_name"] == "AIRPULSE"
    sw = client.get("/sw.js")
    assert sw.status_code == 200 and sw.headers["Service-Worker-Allowed"] == "/"
    assert client.get("/offline").status_code == 200
