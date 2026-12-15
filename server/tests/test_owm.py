"""OpenWeather integration, tested with responses shaped like the documented API."""
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
import requests  # noqa: E402

from airalert import config, engine, owm, predictor, sources  # noqa: E402

START = int(datetime(2025, 11, 11, 0, 0, tzinfo=timezone.utc).timestamp())


def fake_api(url, params, timeout=20):
    assert params["appid"] == "test-key"
    if url.endswith("/weather"):
        return {"dt": START, "main": {"temp": 14.2, "feels_like": 13.1, "humidity": 82},
                "wind": {"speed": 1.5}, "visibility": 1800,
                "weather": [{"description": "haze", "icon": "50n"}],
                "sys": {"sunrise": START + 3600, "sunset": START + 40000}}
    if url.endswith("/air_pollution"):
        return {"list": [{"dt": START, "main": {"aqi": 5}, "components": {
            "co": 1800.0, "no": 5.0, "no2": 60.0, "o3": 20.0, "so2": 15.0, "pm2_5": 180.0, "pm10": 260.0, "nh3": 12.0}}]}
    if url.endswith("/air_pollution/forecast"):
        return {"list": [{"dt": START + h * 3600, "main": {"aqi": 5},
                          "components": {"pm2_5": 150.0, "pm10": 220.0}} for h in range(96)]}
    if url.endswith("/forecast"):
        return {"list": [{"dt": START + h * 3600, "main": {"temp": 13.0, "humidity": 85},
                          "wind": {"speed": 1.0}} for h in range(0, 120, 3)]}
    raise AssertionError(url)


@pytest.fixture
def owm_on(monkeypatch):
    monkeypatch.setattr(config, "OPENWEATHER_API_KEY", "test-key")
    monkeypatch.setattr(sources, "_get_json", fake_api)


def test_disabled_without_key(monkeypatch):
    monkeypatch.setattr(config, "OPENWEATHER_API_KEY", "")
    assert not owm.enabled()


def test_now_converts_units_and_rates_pollutants(owm_on):
    n = owm.now()
    assert n["wind_kmh"] == 5.4                       # 1.5 m/s
    assert n["visibility_km"] == 1.8
    assert n["description"] == "Haze"
    pm = next(p for p in n["pollutants"] if p["key"] == "pm2_5")
    assert pm["pct"] == 300                           # 180 vs the 60 µg/m³ standard
    assert n["main_pollutant"] == "PM2.5"
    assert n["aqi_estimate"] > 300 and n["aqi_category"]
    assert n["observed_at"].startswith("2025-11-11T05:30")   # UTC -> India time


def test_forecast_rows_are_hourly(owm_on):
    rows = owm.forecast_rows()
    times = [datetime.fromisoformat(r["time"]) for r in rows]
    assert all(b - a == timedelta(hours=1) for a, b in zip(times, times[1:]))
    assert rows[0]["wind"] == 3.6 and rows[0]["blh"] is None and rows[0]["pm25"] == 150.0


def test_second_opinion_agrees_with_itself(owm_on):
    rows = owm.forecast_rows()
    sources._add_rolling_aqi(rows)
    feats = predictor.build_features(rows, now=datetime(2025, 11, 11, 20))
    op = owm.second_opinion(feats, owm.forecast_rows())
    assert op["total"] == 3 and op["agree"] == 3 and op["verdict"] == "Both sources agree"


def test_falls_back_to_openweather_when_open_meteo_down(owm_on, monkeypatch):
    def down(*a, **k):
        raise requests.ConnectionError("open-meteo down")
    monkeypatch.setattr(sources, "_fetch_open_meteo", down)
    rows = sources.fetch_hourly(past_days=2, forecast_days=4)
    assert sources.last_source == "OpenWeather (backup)" and rows[0]["aqi"]


def test_no_key_and_open_meteo_down_raises(monkeypatch):
    monkeypatch.setattr(config, "OPENWEATHER_API_KEY", "")
    monkeypatch.setattr(sources, "_fetch_open_meteo", lambda *a: (_ for _ in ()).throw(requests.ConnectionError()))
    with pytest.raises(requests.ConnectionError):
        sources.fetch_hourly()


def test_engine_survives_openweather_errors(monkeypatch):
    monkeypatch.setattr(config, "OPENWEATHER_API_KEY", "bad")
    monkeypatch.setattr(owm, "now", lambda: (_ for _ in ()).throw(requests.HTTPError("401")))
    monkeypatch.setattr(owm, "second_opinion", lambda f: (_ for _ in ()).throw(requests.HTTPError("401")))
    rows = []
    for i in range(24 * 4):
        t = datetime.now().replace(minute=0, second=0, microsecond=0) - timedelta(hours=40) + timedelta(hours=i)
        rows.append(dict(time=t.strftime("%Y-%m-%dT%H:00"), temperature=12, humidity=90, wind=2, blh=40, pm25=120, pm10=200))
    sources._add_rolling_aqi(rows)
    monkeypatch.setattr(sources, "fetch_hourly", lambda **k: rows)
    fc, _, _ = engine.run_forecast(save=False)
    assert fc["level"] and fc["now"] is None and fc["second_opinion"] is None
