"""AIRPULSE: ML pipeline integrity, analytics, intelligence APIs (offline)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import pytest  # noqa: E402

import app as webapp  # noqa: E402
from airalert import aqi, dataset, intel, ml  # noqa: E402
from test_website import client  # noqa: E402,F401


def synthetic(hours=24 * 20, seed=0):
    rng = np.random.default_rng(seed)
    idx = pd.date_range("2025-01-01", periods=hours, freq="h")
    df = pd.DataFrame(index=idx)
    df["pm25"] = 80 + 40 * np.sin(np.arange(hours) / 12) + rng.normal(0, 5, hours)
    df["pm10"] = df["pm25"] * 1.6
    for c, v in [("no2", 40), ("so2", 20), ("co", 900), ("o3", 50), ("temp", 15), ("rh", 70), ("wind", 6),
                 ("wind_dir", 270), ("pressure", 990), ("precip", 0), ("cloud", 20), ("blh", 300)]:
        df[c] = v + rng.normal(0, 1, hours)
    return df


@pytest.mark.parametrize("h", ml.HORIZONS)
def test_features_never_see_future_pollution(h):
    """Changing pollution after time t must not change the features at t (no leakage)."""
    df = synthetic()
    t = df.index[300]
    a = ml.make_features(df, h).loc[t]
    df2 = df.copy()
    df2.loc[df2.index > t, ["pm25", "pm10", "no2", "co", "so2", "o3"]] *= 3
    b = ml.make_features(df2, h).loc[t]
    pd.testing.assert_series_equal(a, b)


def test_target_weather_features_use_target_hour():
    df = synthetic()
    t = df.index[100]
    X = ml.make_features(df, 24)
    assert X.loc[t, "temp_target"] == df.loc[t + pd.Timedelta(hours=24), "temp"]
    assert X.loc[t, "temp_now"] == df.loc[t, "temp"]


def test_saved_metrics_are_honest():
    m = ml.metrics()
    if m is None:
        pytest.skip("model not trained")
    assert pd.Timestamp(m["split"]["train"][1]) < pd.Timestamp(m["split"]["test"][0])
    for h, o in m["horizons"]["pm25"].items():
        assert o["best"] in o["scores"] and "persistence" in o["scores"]
        assert 0 <= o["interval_coverage"] <= 1
        assert o["n_test"] > 1000


def test_live_forecast_shape_and_physics():
    if ml.load_bundle() is None:
        pytest.skip("model not trained")
    df = dataset.load().iloc[-24 * 8:].copy()   # last 8 days as "live" input
    df.iloc[-24 * 4:, df.columns.get_indexer(["pm25", "pm10", "no2", "so2", "co", "o3"])] = np.nan  # future pollution unknown
    fc = ml.forecast(live=df)
    assert fc and len(fc["points"]) == len(ml.HORIZONS)
    for p in fc["points"]:
        assert p["pm25"] is not None and p["pm10"] is not None
        assert p["pm10"] >= p["pm25"]                       # PM10 includes PM2.5
        assert p["pm25_lo"] <= p["pm25"] <= p["pm25_hi"]


def test_pm25_aqi_breakpoints():
    assert aqi.pm25_to_aqi(30) == 50 and aqi.pm25_to_aqi(60) == 100 and aqi.pm25_to_aqi(90) == 200


# ---------------- APIs (network replaced by fixtures) ----------------
FAKE_LOC = {
    "id": "new-delhi", "name": "New Delhi", "lat": 28.61, "lon": 77.21, "area": "Delhi", "grid": {"lat": 28.6, "lon": 77.2},
    "kind": "model", "source": "CAMS", "updated": "2025-11-11T20:00", "aqi": 380, "aqi_basis": "24-h",
    "category": {"name": "Very Poor", "colour": "#d93636", "health": "x"}, "pm25": 200.0, "pm10": 300.0, "pm25_trend_3h_pct": 20,
    "pollutants": [], "shares_cell_with": [],
    "weather": {"temp": 11, "rh": 92, "wind": 2.0, "precip": 0, "wind_dir": 300, "mixing_height_m": 40},
    "_hourly_air": [], "_hourly_wx": [{"time": "2025-11-11T23:00", "blh": 40}],
}


@pytest.fixture
def offline(monkeypatch):
    monkeypatch.setattr(intel, "locations", lambda: [FAKE_LOC])
    monkeypatch.setattr(webapp, "ml_forecast", lambda: None)


def test_live_api_strips_private_fields_and_has_insights(client, offline):  # noqa: F811
    d = client.get("/api/live").get_json()
    assert d["aqi"] == 380 and not any(k.startswith("_") for k in d)
    titles = [i["title"] for i in d["insights"]]
    assert "High PM2.5 with light wind" in titles and "Shallow mixing layer expected tonight" in titles
    assert d["tomorrow"]["level"]


def test_live_api_upstream_failure_is_503(client, monkeypatch):  # noqa: F811
    def boom():
        raise ConnectionError("down")
    monkeypatch.setattr(intel, "locations", boom)
    r = client.get("/api/live")
    assert r.status_code == 503 and "unavailable" in r.get_json()["error"]


def test_point_validation(client):  # noqa: F811
    assert client.get("/api/point").status_code == 400
    assert client.get("/api/point?lat=19.07&lon=72.87").status_code == 400      # Mumbai: outside NCR


def test_search_short_query_is_empty(client):  # noqa: F811
    assert client.get("/api/search?q=a").get_json() == {"results": []}


def test_stations_without_key_explain_instead_of_inventing(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(webapp.config, "OPENAQ_API_KEY", "")
    d = client.get("/api/stations").get_json()
    assert d["available"] is False and d["stations"] == [] and "OPENAQ_API_KEY" in d["reason"]


def test_analytics_api(client):  # noqa: F811
    if not dataset.HISTORY_CSV.exists():
        pytest.skip("no history downloaded")
    d = client.get("/api/analytics?season=winter").get_json()
    assert d["season"] == "winter" and len(d["corr"]) == len(d["vars"])
    assert all(r["month"][5:7] in ("12", "01", "02") for r in d["monthly"])
    assert client.get("/api/analytics?start=bad").status_code == 400


def test_ml_forecast_api_without_model(client, offline):  # noqa: F811
    r = client.get("/api/ml/forecast")
    assert r.status_code == 503 and "cli.py train" in r.get_json()["error"]


def test_exports(client, offline):  # noqa: F811
    r = client.get("/api/export/locations.csv")
    assert r.status_code == 200 and r.mimetype == "text/csv" and "New Delhi" in r.get_data(as_text=True)
    assert client.get("/api/export/nope.csv").status_code == 404


def test_report_page(client, offline):  # noqa: F811
    r = client.get("/report")
    assert r.status_code == 200 and "AIRPULSE" in r.get_data(as_text=True)


def test_search_full_uses_openstreetmap_and_stays_in_ncr(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(intel, "_quick", lambda q: [])
    monkeypatch.setattr(intel, "_nominatim", lambda q: [
        {"name": "Noida Sector 62", "admin": "Sector 62, Noida", "lat": 28.617, "lon": 77.3736},
        {"name": "Noida Sector 62", "admin": "Sector 62, Noida", "lat": 28.6223, "lon": 77.3742},   # duplicate
        {"name": "Far away", "admin": "", "lat": 19.07, "lon": 72.87}])                          # outside NCR
    r = client.get("/api/search?q=Noida%20Sector%2062&full=1").get_json()["results"]
    assert [h["name"] for h in r] == ["Noida Sector 62"]


def test_search_alias_finds_tracked_place(client):  # noqa: F811
    r = intel._quick("Gurugram")
    assert r and r[0].get("tracked") == "gurugram"


def test_live_and_place_for_searched_point(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(intel, "point_raw", lambda lat, lon, name: {**FAKE_LOC, "id": "pt-x", "name": name})
    monkeypatch.setattr(webapp, "ml_forecast", lambda: None)
    d = client.get("/api/live?lat=28.617&lon=77.37&name=Noida%20Sector%2062").get_json()
    assert d["name"] == "Noida Sector 62" and d["aqi"] == 380 and not any(k.startswith("_") for k in d)
    assert client.get("/api/place?lat=28.617&lon=77.37&name=X").get_json()["name"] == "X"
    assert client.get("/api/live?lat=abc&lon=1").status_code == 400
    assert client.get("/api/place").status_code == 400


def test_searched_point_outside_ncr_is_refused(client):  # noqa: F811
    assert client.get("/api/live?lat=19.07&lon=72.87&name=Mumbai").status_code == 400
