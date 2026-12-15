"""Offline tests: AQI maths, the warning rule and alert text. Run: pytest -q"""
import sys
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from airalert import aqi, alerts, predictor  # noqa: E402


# ---------- AQI (CPCB NAQI) ----------
def test_pm25_breakpoints():
    assert aqi.pm25_to_aqi(0) == 0
    assert aqi.pm25_to_aqi(30) == 50
    assert aqi.pm25_to_aqi(60) == 100
    assert aqi.pm25_to_aqi(90) == 200
    assert aqi.pm25_to_aqi(120) == 300
    assert aqi.pm25_to_aqi(250) == 400
    assert aqi.pm25_to_aqi(900) == 500


def test_aqi_takes_worst_pollutant():
    assert aqi.aqi_from_pm(pm25=40, pm10=300) == aqi.pm10_to_aqi(300)
    assert aqi.aqi_from_pm(None, None) is None


def test_categories():
    assert aqi.category(45)["name"] == "Good"
    assert aqi.category(250)["name"] == "Poor"
    assert aqi.category(425)["name"] == "Severe"   # Delhi, 11 Nov 2025


# ---------- Rule ----------
SMOGGY = dict(target_date="2025-11-12", wind_kmh=2.0, night_min_temp=11.0, morning_rh=93,
              night_blh=30, today_aqi=425, model_aqi=380, node_trend_pct=15, smog_season=True)
WINDY = dict(target_date="2025-08-12", wind_kmh=12.0, night_min_temp=27.0, morning_rh=60,
             night_blh=600, today_aqi=60, model_aqi=55, node_trend_pct=-5, smog_season=False)


def test_smoggy_night_is_severe():
    fc = predictor.predict(SMOGGY)
    assert fc["level"] == "SEVERE"
    assert fc["score"] == fc["max_score"]


def test_windy_clean_night_is_good():
    fc = predictor.predict(WINDY)
    assert fc["level"] == "GOOD"
    assert fc["score"] == 0          # never negative


def test_wind_cleans_bad_air():
    """Same bad AQI today, but a strong wind tonight should lower the warning."""
    calm = predictor.predict(dict(SMOGGY, model_aqi=None))
    windy = predictor.predict(dict(SMOGGY, model_aqi=None, wind_kmh=9.0, night_blh=300))
    assert windy["score"] < calm["score"]
    assert predictor.LEVEL_ORDER[windy["level"]] < predictor.LEVEL_ORDER[calm["level"]]


def test_missing_data_scores_zero():
    fc = predictor.predict({"target_date": "2025-11-12"})
    assert fc["score"] == 0 and fc["level"] == "GOOD"


def test_every_point_is_explained():
    fc = predictor.predict(SMOGGY)
    assert sum(r["points"] for r in fc["reasons"]) == fc["score"]
    assert all(r["why"] for r in fc["reasons"])


def _fake_hourly(start, hours, **vals):
    rows = []
    for h in range(hours):
        t = start + timedelta(hours=h)
        rows.append(dict(time=t.strftime("%Y-%m-%dT%H:00"), temperature=vals.get("temp", 12.0),
                         humidity=vals.get("rh", 90), wind=vals.get("wind", 2.0), blh=vals.get("blh", 40),
                         pm25=vals.get("pm25", 200), pm10=vals.get("pm10", 300), aqi=vals.get("aqi", 380)))
    return rows


def test_build_features_windows():
    start = datetime(2025, 11, 10, 0)
    hourly = _fake_hourly(start, 72)
    f = predictor.build_features(hourly, now=datetime(2025, 11, 11, 20, 5))
    assert f["target_date"] == "2025-11-12"
    assert f["wind_kmh"] == 2.0 and f["night_min_temp"] == 12.0
    assert f["today_aqi"] == 380 and f["smog_season"] is True
    assert predictor.predict(f)["level"] == "SEVERE"


def test_node_trend():
    t0 = datetime(2025, 11, 11, 12)
    node = [{"ts": (t0 + timedelta(minutes=15 * i)).isoformat(), "gas_ppm": 500 if i < 12 else 650}
            for i in range(24)]
    assert predictor.node_trend(node) == 30.0


# ---------- Alerts ----------
def test_alert_message_has_hindi_and_group_advice():
    fc = predictor.predict(SMOGGY)
    msg = alerts.compose(fc, "police", "Suresh")
    assert msg.startswith("Hi Suresh")
    assert "N95" in msg and "कल हवा" in msg
    assert "Very poor or severe air likely tomorrow" in msg


def test_good_day_message_has_no_tips():
    msg = alerts.compose(predictor.predict(WINDY), "rider")
    assert "What to do" not in msg
