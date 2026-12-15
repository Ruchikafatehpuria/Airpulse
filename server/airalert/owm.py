"""OpenWeather (openweathermap.org), free plan. Needs OPENWEATHER_API_KEY.

Free endpoints used (60 calls/min, 1,000,000 calls/month on the free plan):
* /data/2.5/weather                  current weather
* /data/2.5/air_pollution            current pollutants (PM2.5, PM10, NO2, O3, SO2, CO, NH3)
* /data/2.5/air_pollution/forecast   hourly pollutant forecast, about 4 days
* /data/2.5/forecast                 5-day weather forecast in 3-hour steps

What OpenWeather adds to AirAlert:
1. "Right now": live weather and a breakdown of every pollutant.
2. A second opinion on tomorrow night: a separate weather forecast and
   pollution forecast. When both sources agree, the warning is more certain.
3. A backup: if Open-Meteo is down, the forecast runs on OpenWeather alone
   (without mixing height, which OpenWeather does not provide).

The key stays on the server; browsers never see it. Results are cached for
15 minutes, so the site uses about 400 calls a day, far under the free limit.
"""
from datetime import datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None

import requests

from . import aqi, config

BASE = "https://api.openweathermap.org/data/2.5"

# Indian national standards (NAAQS 2009), µg/m³, the yardstick for each bar.
# PM, NO2, SO2, NH3: 24-hour limits; O3 and CO: 8-hour limits.
LIMITS = {
    "pm2_5": ("PM2.5", 60, "Fine particles from vehicles, burning and dust; go deep into the lungs"),
    "pm10": ("PM10", 100, "Coarser dust from roads and construction"),
    "no2": ("NO₂", 80, "Mostly from vehicle exhaust"),
    "o3": ("O₃", 100, "Ozone, formed in sunlight; highest in the afternoon"),
    "so2": ("SO₂", 80, "From coal burning in power plants and industry"),
    "co": ("CO", 2000, "Carbon monoxide from traffic and burning"),
    "nh3": ("NH₃", 400, "Ammonia, mostly from farming and waste"),
}


def enabled():
    return bool(config.OPENWEATHER_API_KEY)


def _get(path, **params):
    from .sources import _get_json  # shared 15-minute cache
    params.update(lat=config.LATITUDE, lon=config.LONGITUDE, appid=config.OPENWEATHER_API_KEY)
    return _get_json(f"{BASE}/{path}", params)


def _local(ts):
    utc = datetime.fromtimestamp(ts, tz=timezone.utc)
    if ZoneInfo:
        try:
            return utc.astimezone(ZoneInfo(config.TIMEZONE)).replace(tzinfo=None)
        except Exception:
            pass
    return utc.replace(tzinfo=None)


def now():
    """Current weather + pollutants, shaped for the 'Right now' panel."""
    w = _get("weather", units="metric")
    a = _get("air_pollution")["list"][0]
    comp = a["components"]
    pollutants = []
    for key, (label, limit, about) in LIMITS.items():
        v = comp.get(key)
        if v is None:
            continue
        pollutants.append({"key": key, "label": label, "value": round(v, 1), "limit": limit,
                           "pct": round(100 * v / limit), "about": about})
    worst = max(pollutants, key=lambda p: p["pct"]) if pollutants else None
    naqi = aqi.aqi_from_pm(comp.get("pm2_5"), comp.get("pm10"))
    cat = aqi.category(naqi) if naqi else None
    wx = (w.get("weather") or [{}])[0]
    return {
        "source": "OpenWeather",
        "observed_at": _local(w["dt"]).isoformat(timespec="minutes"),
        "temp": round(w["main"]["temp"], 1),
        "feels_like": round(w["main"]["feels_like"], 1),
        "humidity": w["main"]["humidity"],
        "wind_kmh": round(w["wind"]["speed"] * 3.6, 1),
        "visibility_km": round(w["visibility"] / 1000, 1) if w.get("visibility") is not None else None,
        "description": (wx.get("description") or "").capitalize(),
        "icon": wx.get("icon"),
        "sunrise": _local(w["sys"]["sunrise"]).strftime("%H:%M") if w.get("sys", {}).get("sunrise") else None,
        "sunset": _local(w["sys"]["sunset"]).strftime("%H:%M") if w.get("sys", {}).get("sunset") else None,
        "aqi_estimate": naqi,
        "aqi_category": cat["name"] if cat else None,
        "aqi_colour": cat["colour"] if cat else None,
        "pollutants": pollutants,
        "main_pollutant": worst["label"] if worst else None,
    }


def forecast_rows():
    """Hourly rows in the same shape as Open-Meteo's (blh is None).
    The 3-hourly weather is interpolated to every hour."""
    weather = _get("forecast", units="metric")["list"]
    air = _get("air_pollution/forecast")["list"]
    pts = [(_local(x["dt"]), x["main"]["temp"], x["main"]["humidity"], x["wind"]["speed"] * 3.6) for x in weather]
    air_by_hour = {_local(x["dt"]).strftime("%Y-%m-%dT%H:00"): x["components"] for x in air}

    rows = []
    for (t0, *v0), (t1, *v1) in zip(pts, pts[1:]):
        steps = int((t1 - t0).total_seconds() // 3600)
        for k in range(steps):
            f = k / steps
            t = t0.replace(minute=0, second=0) + (t1 - t0) * f
            temp, rh, wind = (a + (b - a) * f for a, b in zip(v0, v1))
            key = t.strftime("%Y-%m-%dT%H:00")
            c = air_by_hour.get(key, {})
            rows.append({"time": key, "temperature": round(temp, 1), "humidity": round(rh), "wind": round(wind, 1),
                         "blh": None, "pm25": c.get("pm2_5"), "pm10": c.get("pm10")})
    return rows


def second_opinion(features, rows=None):
    """Compare tomorrow night from OpenWeather with the main features."""
    from . import predictor
    from .sources import _add_rolling_aqi
    rows = rows if rows is not None else forecast_rows()
    _add_rolling_aqi(rows)
    evening_before = datetime.fromisoformat(features["target_date"]).replace(hour=20) - timedelta(days=1)
    f2 = predictor.build_features(rows, now=evening_before)
    checks = []
    for key, label, unit, tol in [("wind_kmh", "Night wind", "km/h", 2.0),
                                   ("night_min_temp", "Coldest", "°C", 2.0),
                                   ("model_aqi", "Model AQI", "", 60)]:
        a, b = features.get(key), f2.get(key)
        if a is None or b is None:
            continue
        checks.append({"label": label, "unit": unit, "main": a, "owm": b, "agree": abs(a - b) <= tol})
    agree = sum(c["agree"] for c in checks)
    return {
        "checks": checks,
        "agree": agree,
        "total": len(checks),
        "verdict": ("Both sources agree" if checks and agree == len(checks) else
                    "Sources mostly agree" if agree >= len(checks) - 1 and checks else
                    "Sources disagree: treat this forecast with care"),
    }
