"""Data sources: free weather + air-quality forecasts, and our own sensor node.

* Open-Meteo Weather API  -> temperature, humidity, wind, boundary-layer height
* Open-Meteo Air Quality  -> PM2.5 / PM10 (CAMS model), converted to Indian AQI
* ThingSpeak              -> readings from our ESP32 + MQ-135 + DHT22 node
* Local DB                -> readings the node posted straight to this server

* OpenWeather (optional)  -> live weather + pollutants, second opinion, backup

Both Open-Meteo APIs are free and need no API key.
"""
import math
import random
import time
from datetime import datetime, timedelta

import requests

from . import aqi, config, storage

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
THINGSPEAK_URL = "https://api.thingspeak.com/channels/{cid}/feeds.json"

WEATHER_VARS = "temperature_2m,relative_humidity_2m,wind_speed_10m,boundary_layer_height"
AIR_VARS = "pm2_5,pm10"

_cache = {}
CACHE_SECONDS = 15 * 60


STALE_SECONDS = 6 * 3600   # if a refresh fails, keep serving the last good answer this long


class UpstreamError(requests.HTTPError):
    """An upstream API refused the request; the message carries its stated reason."""


def relay_key(url, params):
    """A stable key for one request: host/path?sorted params."""
    from urllib.parse import urlencode
    base = url.split("://", 1)[-1]
    return base + "?" + urlencode(sorted((k, str(v)) for k, v in params.items()))


RECORD = None   # relay.py sets this to a dict to record every Open-Meteo answer
_relay = {"at": 0.0, "data": None, "generated_at": None, "used": 0, "last_used": None, "error": None}
_relay_lock = __import__("threading").Lock()
RELAY_REFRESH = 10 * 60
RELAY_MAX_AGE = 12 * 3600       # ignore relay data older than this


def _relay_entries():
    """The relay file, fetched at most every 10 minutes (failures retried after 2 minutes)."""
    url = config.RELAY_URL
    if not url or url == "off" or RECORD is not None:
        return None
    with _relay_lock:
        fresh_for = RELAY_REFRESH if _relay["data"] is not None else 120
        if time.time() - _relay["at"] > fresh_for:
            _relay["at"] = time.time()
            try:
                r = requests.get(url, timeout=15)
                r.raise_for_status()
                doc = r.json()
                _relay.update(data=doc.get("entries") or {}, generated_at=doc.get("generated_at"), error=None)
            except (requests.RequestException, ValueError) as exc:
                _relay["error"] = f"{exc.__class__.__name__}"
        if _relay["generated_at"]:
            try:
                age = (datetime.utcnow() - datetime.fromisoformat(_relay["generated_at"].rstrip("Z"))).total_seconds()
                if age > RELAY_MAX_AGE:
                    return None
            except ValueError:
                pass
        return _relay["data"]


def relay_status():
    return {"url": config.RELAY_URL, "generated_at": _relay["generated_at"], "answers_served": _relay["used"],
            "last_used": _relay["last_used"], "error": _relay["error"]}


def _from_relay(url, params):
    if "open-meteo.com" not in url:
        return None
    entries = _relay_entries()
    hit = entries.get(relay_key(url, params)) if entries else None
    if hit is not None:
        _relay["used"] += 1
        _relay["last_used"] = datetime.utcnow().isoformat(timespec="seconds") + "Z"
    return hit


def http_json(url, params, timeout=20):
    """GET JSON. On HTTP errors, raise UpstreamError with the API's own reason (e.g. Open-Meteo's
    "Daily API request limit exceeded"). Retries once on 429 / 5xx unless the daily limit is hit.
    If Open-Meteo refuses or is unreachable, the same answer from the data relay is used instead."""
    try:
        return _http_json(url, params, timeout)
    except requests.RequestException:
        hit = _from_relay(url, params)
        if hit is not None:
            return hit
        raise


def _http_json(url, params, timeout):
    for attempt in range(2):
        resp = requests.get(url, params=params, timeout=timeout)
        if resp.status_code < 400:
            data = resp.json()
            if RECORD is not None and "open-meteo.com" in url:
                RECORD[relay_key(url, params)] = data
            return data
        try:
            reason = resp.json().get("reason") or resp.text[:160]
        except ValueError:
            reason = resp.text[:160]
        if attempt == 0 and (resp.status_code == 429 or resp.status_code >= 500) and "Daily" not in reason:
            time.sleep(1.5)
            continue
        host = url.split("/")[2]
        raise UpstreamError(f"{host} answered {resp.status_code}: {reason}", response=resp)


def _get_json(url, params, timeout=20):
    key = (url, tuple(sorted(params.items())))
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    try:
        data = http_json(url, params, timeout)
    except requests.RequestException:
        if hit and time.time() - hit[0] < STALE_SECONDS:
            return hit[1]
        raise
    _cache[key] = (time.time(), data)
    return data


last_source = "Open-Meteo"


def fetch_hourly(past_days=1, forecast_days=2, lat=None, lon=None):
    """Hourly rows from Open-Meteo; falls back to OpenWeather if Open-Meteo fails."""
    global last_source
    try:
        rows = _fetch_open_meteo(past_days, forecast_days, lat, lon)
        last_source = "Open-Meteo"
        return rows
    except (requests.RequestException, KeyError, ValueError):
        from . import owm
        if not owm.enabled() or lat is not None:
            raise
        rows = owm.forecast_rows()
        _add_rolling_aqi(rows)
        last_source = "OpenWeather (backup)"
        return rows


def _fetch_open_meteo(past_days, forecast_days, lat, lon):
    """Return merged hourly rows: weather + PM + Indian AQI, oldest first."""
    lat = config.LATITUDE if lat is None else lat
    lon = config.LONGITUDE if lon is None else lon
    common = {
        "latitude": lat,
        "longitude": lon,
        "timezone": config.TIMEZONE,
        "past_days": past_days,
        "forecast_days": forecast_days,
    }
    weather = _get_json(WEATHER_URL, dict(common, hourly=WEATHER_VARS))["hourly"]
    air = _get_json(AIR_URL, dict(common, hourly=AIR_VARS))["hourly"]

    air_by_time = {
        t: (air["pm2_5"][i], air["pm10"][i]) for i, t in enumerate(air["time"])
    }
    rows = []
    for i, t in enumerate(weather["time"]):
        pm25, pm10 = air_by_time.get(t, (None, None))
        rows.append({
            "time": t,
            "temperature": weather["temperature_2m"][i],
            "humidity": weather["relative_humidity_2m"][i],
            "wind": weather["wind_speed_10m"][i],
            "blh": weather.get("boundary_layer_height", [None] * len(weather["time"]))[i],
            "pm25": pm25,
            "pm10": pm10,
        })
    _add_rolling_aqi(rows)
    return rows


def _add_rolling_aqi(rows):
    """NAQI uses 24-hour averages: compute a trailing 24 h AQI for each hour."""
    for i, row in enumerate(rows):
        window = rows[max(0, i - 23): i + 1]
        pm25 = [r["pm25"] for r in window if r["pm25"] is not None]
        pm10 = [r["pm10"] for r in window if r["pm10"] is not None]
        row["aqi"] = aqi.aqi_from_pm(
            sum(pm25) / len(pm25) if pm25 else None,
            sum(pm10) / len(pm10) if pm10 else None,
        )


# --- Sensor node ------------------------------------------------------------

def fetch_thingspeak(results=288):
    """Read the node's channel. Fields: 1=temp, 2=humidity, 3=gas raw, 4=gas ppm."""
    params = {"results": results}
    if config.THINGSPEAK_READ_KEY:
        params["api_key"] = config.THINGSPEAK_READ_KEY
    url = THINGSPEAK_URL.format(cid=config.THINGSPEAK_CHANNEL_ID)
    resp = requests.get(url, params=params, timeout=20)
    resp.raise_for_status()
    feeds = resp.json().get("feeds", [])

    def num(v):
        try:
            return float(v)
        except (TypeError, ValueError):
            return None

    out = []
    for f in feeds:
        # ThingSpeak returns UTC "2025-11-21T14:30:00Z" -> local time string
        utc = datetime.strptime(f["created_at"], "%Y-%m-%dT%H:%M:%SZ")
        local = utc + timedelta(hours=5, minutes=30) if config.TIMEZONE == "Asia/Kolkata" else utc
        out.append({
            "ts": local.isoformat(),
            "temperature": num(f.get("field1")),
            "humidity": num(f.get("field2")),
            "gas_raw": num(f.get("field3")),
            "gas_ppm": num(f.get("field4")),
        })
    return out


def simulated_node(hourly):
    """DEMO mode: fake node readings that follow the real weather + pollution.

    A real MQ-135 tracks PM loosely (it senses gases, not particles), so we add
    noise on purpose. Readings every 15 minutes for the last 24 hours.
    """
    now = datetime.now()
    by_hour = {r["time"][:13]: r for r in hourly}
    rng = random.Random(now.strftime("%Y%m%d%H"))
    out = []
    for k in range(96, 0, -1):
        ts = now - timedelta(minutes=15 * k)
        base = by_hour.get(ts.strftime("%Y-%m-%dT%H"))
        if not base:
            continue
        pm = base["pm25"] or 60
        temp = base["temperature"] + rng.gauss(0.8, 0.4)  # sensor sits slightly warm
        rh = min(100, max(5, base["humidity"] + rng.gauss(0, 2.5)))
        ppm = 410 + pm * 2.4 + 40 * math.sin(k / 7) + rng.gauss(0, 25)
        raw = int(min(4095, 600 + ppm * 1.1))
        out.append({
            "ts": ts.replace(second=0, microsecond=0).isoformat(),
            "temperature": round(temp, 1),
            "humidity": round(rh, 1),
            "gas_raw": raw,
            "gas_ppm": round(ppm, 1),
        })
    return out


def node_readings(hourly=None):
    """Best available node data: ThingSpeak > direct uploads > simulation."""
    if config.THINGSPEAK_CHANNEL_ID:
        try:
            data = fetch_thingspeak()
            if data:
                return data, "thingspeak"
        except requests.RequestException:
            pass
    local = storage.recent_readings()
    if local:
        return local, "direct"
    if config.demo_mode() and hourly:
        return simulated_node(hourly), "simulated"
    return [], "none"
