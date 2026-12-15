"""AIRPULSE live intelligence: current conditions, NCR locations, insights, analytics.

Every value carries its kind:
* "model"    CAMS air-quality model / weather model output (Open-Meteo)
* "observed" a real measurement (OpenAQ ground stations, only when OPENAQ_API_KEY is set)
* "forecast" a prediction (CAMS or our ML model)
"""
import threading
import time
from datetime import datetime, timedelta

import numpy as np
import pandas as pd
import requests

from . import aqi, config, dataset

AIR_URL = dataset.AIR_URL
WX_URL = dataset.FORECAST_URL
GEO_URL = "https://geocoding-api.open-meteo.com/v1/search"
OPENAQ = "https://api.openaq.org/v3"

LOCATIONS = [
    {"id": "new-delhi", "name": "New Delhi", "lat": 28.6139, "lon": 77.2090, "area": "Delhi"},
    {"id": "anand-vihar", "name": "Anand Vihar", "lat": 28.6469, "lon": 77.3152, "area": "Delhi"},
    {"id": "dwarka", "name": "Dwarka", "lat": 28.5921, "lon": 77.0460, "area": "Delhi"},
    {"id": "rohini", "name": "Rohini", "lat": 28.7325, "lon": 77.1197, "area": "Delhi"},
    {"id": "punjabi-bagh", "name": "Punjabi Bagh", "lat": 28.6740, "lon": 77.1310, "area": "Delhi"},
    {"id": "ito", "name": "ITO", "lat": 28.6286, "lon": 77.2410, "area": "Delhi"},
    {"id": "rk-puram", "name": "RK Puram", "lat": 28.5651, "lon": 77.1744, "area": "Delhi"},
    {"id": "noida", "name": "Noida", "lat": 28.5355, "lon": 77.3910, "area": "Uttar Pradesh"},
    {"id": "greater-noida", "name": "Greater Noida", "lat": 28.4744, "lon": 77.5040, "area": "Uttar Pradesh"},
    {"id": "ghaziabad", "name": "Ghaziabad", "lat": 28.6692, "lon": 77.4538, "area": "Uttar Pradesh"},
    {"id": "gurugram", "name": "Gurugram", "lat": 28.4595, "lon": 77.0266, "area": "Haryana"},
    {"id": "faridabad", "name": "Faridabad", "lat": 28.4089, "lon": 77.3178, "area": "Haryana"},
]
BY_ID = {loc["id"]: loc for loc in LOCATIONS}
NCR_BBOX = (76.80, 28.30, 77.65, 28.95)      # lon_min, lat_min, lon_max, lat_max

POLL = {"pm2_5": "pm25", "pm10": "pm10", "nitrogen_dioxide": "no2", "sulphur_dioxide": "so2",
        "carbon_monoxide": "co", "ozone": "o3"}
WX_CURRENT = ("temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,"
              "wind_gusts_10m,surface_pressure,pressure_msl,precipitation,cloud_cover,visibility,weather_code,is_day")
POLLUTANT_INFO = {
    "pm25": {"label": "PM2.5", "unit": "µg/m³", "limit": 60, "avg": "24-h"},
    "pm10": {"label": "PM10", "unit": "µg/m³", "limit": 100, "avg": "24-h"},
    "no2": {"label": "NO₂", "unit": "µg/m³", "limit": 80, "avg": "24-h"},
    "so2": {"label": "SO₂", "unit": "µg/m³", "limit": 80, "avg": "24-h"},
    "co": {"label": "CO", "unit": "mg/m³", "limit": 2, "avg": "8-h", "scale": 0.001},
    "o3": {"label": "O₃", "unit": "µg/m³", "limit": 100, "avg": "8-h"},
}
# CPCB AQI health statements (National Air Quality Index, CPCB 2014)
HEALTH = {
    "Good": "Minimal impact.",
    "Satisfactory": "Minor breathing discomfort to sensitive people.",
    "Moderate": "Breathing discomfort to people with lung disease such as asthma, and discomfort to people with heart disease, children and older adults.",
    "Poor": "Breathing discomfort to people on prolonged exposure, and discomfort to people with heart disease.",
    "Very Poor": "Respiratory illness to people on prolonged exposure. Effect may be more pronounced in people with lung and heart diseases.",
    "Severe": "May cause respiratory effects even on healthy people, and serious health impacts on people with lung or heart diseases.",
}
WEATHER_CODES = {0: "Clear", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Rime fog",
                 51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain",
                 71: "Light snow", 80: "Rain showers", 81: "Rain showers", 82: "Violent showers", 95: "Thunderstorm",
                 96: "Thunderstorm, hail", 99: "Thunderstorm, hail"}

_cache = {}


def _cached(key, seconds, fn):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < seconds:
        return hit[1]
    val = fn()
    _cache[key] = (time.time(), val)
    return val


_refreshing = set()


def _cached_swr(key, seconds, fn, max_stale=6 * 3600):
    """Like _cached, but once a value exists it is returned at once; when it is older than
    `seconds` a background thread fetches a fresh one (stale-while-revalidate).
    Values older than `max_stale` are not served (the caller gets a fresh fetch)."""
    hit = _cache.get(key)
    now = time.time()
    if hit and now - hit[0] < seconds:
        return hit[1]
    if hit and now - hit[0] < max_stale:
        if key not in _refreshing:
            _refreshing.add(key)

            def work():
                try:
                    _cache[key] = (time.time(), fn())
                except Exception:
                    pass                                     # keep serving the last good value
                finally:
                    _refreshing.discard(key)
            threading.Thread(target=work, daemon=True).start()
        return hit[1]
    return _cached(key, seconds, fn)


def _get(url, params, timeout=25):
    from .sources import http_json
    return http_json(url, params, timeout)


def _num(v, nd=1):
    return None if v is None or (isinstance(v, float) and np.isnan(v)) else round(float(v), nd)


def _cat(a):
    if a is None:
        return None
    c = aqi.category(a)
    return {"name": c["name"], "colour": c["colour"], "health": HEALTH.get(c["name"], "")}


def _rows(hourly, cols):
    t = hourly["time"]
    return [{"time": t[i], **{dst: hourly.get(src, [None] * len(t))[i] for src, dst in cols.items()}} for i in range(len(t))]


# ---------------------------------------------------------------- locations --
def _fetch_locations(locs):
    lat = ",".join(str(l["lat"]) for l in locs)
    lon = ",".join(str(l["lon"]) for l in locs)
    common = {"latitude": lat, "longitude": lon, "timezone": config.TIMEZONE}
    air = _get(AIR_URL, dict(common, current=",".join(POLL), hourly=",".join(POLL), past_days=2, forecast_days=3))
    wx = _get(WX_URL, dict(common, current=WX_CURRENT,
                           hourly="temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation,boundary_layer_height",
                           past_days=2, forecast_days=3))
    if isinstance(air, dict):
        air, wx = [air], [wx]
    return air, wx


def _summarise(loc, a, w):
    cur = a.get("current", {})
    hourly = _rows(a["hourly"], POLL)
    now_key = cur.get("time", "")[:13]
    past = [r for r in hourly if r["time"][:13] <= now_key]
    last24 = past[-24:]

    def mean(k):
        v = [r[k] for r in last24 if r[k] is not None]
        return sum(v) / len(v) if v else None

    aqi24 = aqi.aqi_from_pm(mean("pm25"), mean("pm10"))
    trend = None
    if len(past) >= 4 and past[-4]["pm25"] and past[-1]["pm25"] is not None:
        trend = _num(100 * (past[-1]["pm25"] - past[-4]["pm25"]) / past[-4]["pm25"], 0)
    pollutants = []
    for src, key in POLL.items():
        info = POLLUTANT_INFO[key]
        v = cur.get(src)
        val = None if v is None else v * info.get("scale", 1)
        prev = past[-4][key] if len(past) >= 4 else None
        prev = None if prev is None else prev * info.get("scale", 1)
        pollutants.append({"key": key, **info, "value": _num(val, 2 if key == "co" else 1),
                           "prev_3h": _num(prev, 2 if key == "co" else 1),
                           "trend_3h_pct": _num(100 * (val - prev) / prev, 0) if val is not None and prev else None,
                           "pct_of_limit": None if val is None else round(100 * val / info["limit"])})
    wc = w.get("current", {})
    blh_now = next((r["blh"] for r in reversed(_rows(w["hourly"], {"boundary_layer_height": "blh"}))
                    if r["time"][:13] <= (wc.get("time") or "")[:13] and r["blh"] is not None), None)
    return {
        **loc,
        "grid": {"lat": round(a["latitude"], 2), "lon": round(a["longitude"], 2)},
        "kind": "model",
        "source": "CAMS global model via Open-Meteo",
        "updated": cur.get("time"),
        "aqi": aqi24, "aqi_basis": "24-hour average of model PM2.5 and PM10 (CPCB NAQI method)",
        "category": _cat(aqi24),
        "pm25": _num(cur.get("pm2_5")), "pm10": _num(cur.get("pm10")),
        "pm25_trend_3h_pct": trend,
        "pollutants": pollutants,
        "weather": {
            "kind": "model", "source": "Open-Meteo weather model", "updated": wc.get("time"),
            "temp": _num(wc.get("temperature_2m")), "feels_like": _num(wc.get("apparent_temperature")),
            "rh": wc.get("relative_humidity_2m"), "wind": _num(wc.get("wind_speed_10m")),
            "gusts": _num(wc.get("wind_gusts_10m")), "wind_dir": wc.get("wind_direction_10m"),
            "pressure": _num(wc.get("pressure_msl")), "surface_pressure": _num(wc.get("surface_pressure")),
            "precip": _num(wc.get("precipitation")), "cloud": wc.get("cloud_cover"),
            "visibility_km": _num((wc.get("visibility") or 0) / 1000) if wc.get("visibility") is not None else None,
            "condition": WEATHER_CODES.get(wc.get("weather_code"), "—"), "is_day": wc.get("is_day"),
            "mixing_height_m": _num(blh_now, 0),
        },
        "_hourly_air": hourly,
        "_hourly_wx": _rows(w["hourly"], {"temperature_2m": "temp", "relative_humidity_2m": "rh", "wind_speed_10m": "wind",
                                          "wind_direction_10m": "wind_dir", "precipitation": "precip",
                                          "boundary_layer_height": "blh"}),
    }


def locations():
    def build():
        air, wx = _fetch_locations(LOCATIONS)
        out = [_summarise(loc, a, w) for loc, a, w in zip(LOCATIONS, air, wx)]
        cells = {}
        for o in out:
            cells.setdefault((o["grid"]["lat"], o["grid"]["lon"]), []).append(o["name"])
        for o in out:
            o["shares_cell_with"] = [n for n in cells[(o["grid"]["lat"], o["grid"]["lon"])] if n != o["name"]]
        return out
    return _cached("locations", 15 * 60, build)


def public(o):
    return {k: v for k, v in o.items() if not k.startswith("_")}


def location_detail(loc_id=None, loc=None):
    """Hourly series (past + CAMS forecast) for one of the 12 locations, or for a raw point (loc=)."""
    if loc is None:
        loc = next((o for o in locations() if o["id"] == loc_id), None)
    if not loc:
        return None
    wx = {r["time"]: r for r in loc["_hourly_wx"]}
    now_key = (loc["updated"] or "")[:13]
    series = []
    for r in loc["_hourly_air"]:
        w = wx.get(r["time"], {})
        a = aqi.aqi_from_pm(r["pm25"], r["pm10"])
        co = r.get("co")
        series.append({"time": r["time"], "pm25": r["pm25"], "pm10": r["pm10"], "no2": r.get("no2"), "o3": r.get("o3"),
                       "so2": r.get("so2"), "co": None if co is None else round(co * POLLUTANT_INFO["co"].get("scale", 1), 2), "aqi_hourly": a,
                       "temp": w.get("temp"), "rh": w.get("rh"), "wind": w.get("wind"), "wind_dir": w.get("wind_dir"),
                       "precip": w.get("precip"), "blh": w.get("blh"),
                       "kind": "model" if r["time"][:13] <= now_key else "forecast"})
    return {**public(loc), "series": series,
            "series_note": "Past hours: CAMS model analysis. Future hours: CAMS model forecast. Hourly AQI is indicative; the official AQI uses 24-hour averages."}


NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
# Nominatim usage policy: identify the app, max 1 request per second, cache results,
# and no search-as-you-type (so the full search runs only when the user presses Enter).
NOMINATIM_UA = "AIRPULSE-air-quality-student-project/1.0"
_nom_last = [0.0]
ALIASES = {"gurgaon": "Gurugram", "cp": "Connaught Place", "ncr": "New Delhi", "igi airport": "Indira Gandhi International Airport",
           "delhi airport": "Indira Gandhi International Airport", "noida": "Noida", "faridabad": "Faridabad"}


def _in_ncr(lat, lon):
    lon0, lat0, lon1, lat1 = NCR_BBOX
    return lat0 <= lat <= lat1 and lon0 <= lon <= lon1


def _quick(q):
    """Fast suggestions: the 12 tracked places plus Open-Meteo place names (fine for type-ahead)."""
    ql = q.lower()
    out = [{"name": o["name"], "admin": o["area"], "lat": o["lat"], "lon": o["lon"], "tracked": o["id"]}
           for o in LOCATIONS if ql in o["name"].lower() or ql in o["area"].lower()]
    try:
        res = _cached(("geo", ql), 3600, lambda: _get(GEO_URL, {"name": q, "count": 10, "country": "IN", "language": "en"}, timeout=8))
        out += [{"name": r["name"], "admin": r.get("admin2") or r.get("admin1"), "lat": r["latitude"], "lon": r["longitude"]}
                for r in res.get("results", []) if _in_ncr(r["latitude"], r["longitude"])]
    except Exception:
        pass
    return out


def _nominatim(q):
    """Full search with OpenStreetMap Nominatim, bounded to Delhi NCR: sectors, localities, landmarks."""
    def fetch():
        wait = 1.05 - (time.time() - _nom_last[0])
        if wait > 0:
            time.sleep(wait)
        _nom_last[0] = time.time()
        lon0, lat0, lon1, lat1 = NCR_BBOX
        r = requests.get(NOMINATIM_URL, timeout=10, headers={"User-Agent": NOMINATIM_UA, "Accept-Language": "en"},
                         params={"q": q, "format": "jsonv2", "limit": 10, "countrycodes": "in", "addressdetails": 1,
                                 "viewbox": f"{lon0},{lat1},{lon1},{lat0}", "bounded": 1})
        r.raise_for_status()
        return r.json()
    out = []
    for r in _cached(("nom", q.lower()), 24 * 3600, fetch):
        lat, lon = float(r["lat"]), float(r["lon"])
        a = r.get("address", {})
        area = next((a[k] for k in ("suburb", "neighbourhood", "city_district", "city", "town", "county", "state_district") if a.get(k) and a[k] != r.get("name")), None)
        city = a.get("city") or a.get("town") or a.get("state_district") or a.get("state")
        admin = ", ".join(dict.fromkeys(x for x in (area, city) if x))
        out.append({"name": r.get("name") or r["display_name"].split(",")[0], "admin": admin, "lat": lat, "lon": lon})
    return out


def _dedupe(rows, limit=8):
    out = []
    for h in rows:
        if not _in_ncr(h["lat"], h["lon"]):
            continue
        if any(h["name"].lower() == o["name"].lower() and abs(h["lat"] - o["lat"]) < .12 and abs(h["lon"] - o["lon"]) < .12 for o in out):
            continue
        out.append({**h, "lat": round(h["lat"], 5), "lon": round(h["lon"], 5)})
    return out[:limit]


def search(q, full=False):
    """Search a place inside Delhi NCR. full=False: quick suggestions; full=True: also OpenStreetMap."""
    q = (q or "").strip()
    if len(q) < 2:
        return []
    q2 = ALIASES.get(q.lower(), q)
    rows = _quick(q2)
    if full:
        try:
            rows = rows[:1] + _nominatim(q) + rows[1:] if rows and rows[0].get("tracked") else _nominatim(q) + rows
        except Exception:
            pass
    return _dedupe(rows)


def point_raw(lat, lon, name="Selected place"):
    """Model estimate at any point inside NCR, with private hourly fields (for the dashboard)."""
    if not _in_ncr(lat, lon):
        return None
    tracked = next((o for o in LOCATIONS if abs(o["lat"] - lat) < 1e-3 and abs(o["lon"] - lon) < 1e-3), None)
    if tracked:
        return next((o for o in locations() if o["id"] == tracked["id"]), None)

    def build():
        loc = {"id": f"pt-{lat:.3f},{lon:.3f}", "name": name, "lat": lat, "lon": lon, "area": "Delhi NCR"}
        try:
            air, wx = _fetch_locations([loc])
        except requests.RequestException:
            # Open-Meteo refused this server and the relay only holds the tracked places:
            # use the nearest tracked place (CAMS grid cells are about 40 km wide anyway).
            near = min(locations(), key=lambda t: (t["lat"] - lat) ** 2 + (t["lon"] - lon) ** 2)
            return {**near, **loc, "nearest_tracked": near["name"],
                    "source": f"{near['source']} (nearest tracked place: {near['name']})"}
        o = _summarise(loc, air[0], wx[0])
        # which tracked places share the same CAMS grid cell
        try:
            o["shares_cell_with"] = [t["name"] for t in locations() if t.get("grid") == o.get("grid")]
        except Exception:
            o["shares_cell_with"] = []
        return o
    o = _cached(("pt", round(lat, 3), round(lon, 3)), 15 * 60, build)
    return {**o, "name": name}


def point(lat, lon, name="Selected place"):
    """Public model estimate at any point inside NCR (used by map search and clicks)."""
    o = point_raw(lat, lon, name)
    return None if o is None else public(o)


# ------------------------------------------------------- OpenAQ stations ------
def stations():
    """Real ground-station observations from OpenAQ (includes CPCB stations).
    Needs a free OPENAQ_API_KEY; without it, returns an explanation, never invented numbers."""
    if not config.OPENAQ_API_KEY:
        return {"available": False, "reason": "Add a free OPENAQ_API_KEY (explore.openaq.org) to show real CPCB station readings.", "stations": []}

    def build():
        h = {"X-API-Key": config.OPENAQ_API_KEY}
        bbox = ",".join(str(x) for x in NCR_BBOX)
        locs = requests.get(f"{OPENAQ}/locations", params={"bbox": bbox, "parameters_id": 2, "limit": 100},
                            headers=h, timeout=25)
        locs.raise_for_status()
        out = []
        cutoff = datetime.utcnow() - timedelta(hours=6)
        for L in locs.json().get("results", [])[:60]:
            last = ((L.get("datetimeLast") or {}).get("utc") or "")[:19]
            if not last or datetime.fromisoformat(last) < cutoff:
                continue                                    # skip stations that stopped reporting
            pm_sensor = next((s for s in L.get("sensors", []) if (s.get("parameter") or {}).get("name") == "pm25"), None)
            if not pm_sensor:
                continue
            lat_r = requests.get(f"{OPENAQ}/locations/{L['id']}/latest", headers=h, timeout=25)
            if not lat_r.ok:
                continue
            val = next((x for x in lat_r.json().get("results", []) if x.get("sensorsId") == pm_sensor["id"]), None)
            if not val or val.get("value") is None or val["value"] < 0:
                continue
            out.append({"id": L["id"], "name": L.get("name"), "lat": L["coordinates"]["latitude"],
                        "lon": L["coordinates"]["longitude"], "provider": (L.get("provider") or {}).get("name"),
                        "pm25": round(val["value"], 1), "time": (val.get("datetime") or {}).get("local"),
                        "kind": "observed", "note": "Latest hourly reading; AQI needs a 24-hour average, so none is shown."})
        return {"available": True, "source": "OpenAQ (ground stations incl. CPCB)", "stations": out}
    try:
        return _cached_swr("openaq", 20 * 60, build, max_stale=3 * 3600)
    except requests.RequestException as exc:
        return {"available": False, "reason": f"OpenAQ did not answer ({exc.__class__.__name__}).", "stations": []}


# ----------------------------------------------------------- insights ---------
def insights(loc, ml_fc=None):
    """Plain-language observations from real numbers. Careful wording: these
    describe conditions that are associated with pollution, not proven causes."""
    out = []
    w = loc["weather"]
    pm = loc["pm25"]
    cat = (loc["category"] or {}).get("name")
    if loc["aqi"] is not None:
        sev = "alert" if loc["aqi"] > 200 else "watch" if loc["aqi"] > 100 else "ok"
        out.append({"level": sev, "title": f"AQI {loc['aqi']} ({cat}) at {loc['name']}",
                    "text": f"24-hour model estimate. CPCB health note: {loc['category']['health']}"})
    if pm is not None and w.get("wind") is not None and pm > 60 and w["wind"] < 6:
        out.append({"level": "watch", "title": "High PM2.5 with light wind",
                    "text": f"PM2.5 is about {pm:.0f} µg/m³ while wind is only {w['wind']:.0f} km/h. Light wind usually means pollution disperses slowly. Check the forecast before planning time outdoors."})
    if w.get("rh") is not None and w["rh"] >= 80 and pm and pm > 60:
        out.append({"level": "watch", "title": "Humid air and high particles",
                    "text": f"Relative humidity is {w['rh']}%. In Delhi winters, high humidity often comes with haze and fog, when particles can grow and stay near the ground."})
    if w.get("precip") and w["precip"] > 0.5:
        text = "Rain can wash particles out of the air."
        try:
            month = datetime.fromisoformat(loc["updated"]).month
            season = next(k for k, v in SEASONS.items() if v and month in v)
            heavy = next((r for r in analytics(season)["rain"] if r["group"].startswith("Rain")), None)
            if heavy and heavy["days"] >= 10:
                text += (f" In past {season} data, the day after 5 mm or more of rain had PM2.5 about "
                         f"{abs(heavy['change_pct']):.0f}% {'lower' if heavy['change_pct'] < 0 else 'higher'} than the rainy day ({heavy['days']} cases).")
        except Exception:
            pass
        out.append({"level": "ok", "title": "Rain now", "text": text})
    blh = [r["blh"] for r in loc.get("_hourly_wx", []) if r.get("blh") is not None and r["time"][:13] > (loc["updated"] or "")[:13]][:12]
    if blh and min(blh) < 150:
        out.append({"level": "watch", "title": "Shallow mixing layer expected tonight",
                    "text": f"The forecast mixing height falls to about {min(blh):.0f} m in the next 12 hours. A shallow layer leaves less air for pollution to mix into."})
    if loc.get("pm25_trend_3h_pct") is not None and abs(loc["pm25_trend_3h_pct"]) >= 15:
        up = loc["pm25_trend_3h_pct"] > 0
        out.append({"level": "watch" if up else "ok", "title": f"PM2.5 {'rising' if up else 'falling'}",
                    "text": f"PM2.5 changed {loc['pm25_trend_3h_pct']:+.0f}% over the last 3 hours (model)."})
    if ml_fc and ml_fc.get("points"):
        pts = [p for p in ml_fc["points"] if p.get("pm25") is not None]
        if pts:
            worst = max(pts, key=lambda p: p["pm25"])
            best = min(pts, key=lambda p: p["pm25"])
            t = datetime.fromisoformat(worst["time"])
            out.append({"level": "alert" if worst["aqi"] and worst["aqi"] > 200 else "watch",
                        "title": f"Highest predicted PM2.5: {t.strftime('%a %H:%M')}",
                        "text": f"Our ML model expects about {worst['pm25']:.0f} µg/m³ (80% range {worst.get('pm25_lo', '?')}–{worst.get('pm25_hi', '?')}). Lowest in the next 3 days: about {best['pm25']:.0f} µg/m³ on {datetime.fromisoformat(best['time']).strftime('%a %H:%M')}. New Delhi grid cell."})
            first = pts[0]
            if pm and first["pm25"] > pm * 1.25:
                out.append({"level": "watch", "title": "Forecast: pollution building",
                            "text": f"PM2.5 is expected to rise from about {pm:.0f} to {first['pm25']:.0f} µg/m³ within {first['h']} hours."})
    if not out:
        out.append({"level": "ok", "title": "No unusual conditions", "text": "Current readings and weather do not point to a pollution build-up."})
    return out


# ----------------------------------------------------------- analytics --------
SEASONS = {"all": None, "winter": [12, 1, 2], "pre-monsoon": [3, 4, 5], "monsoon": [6, 7, 8, 9], "post-monsoon": [10, 11]}
VARS = [("pm25", "PM2.5"), ("pm10", "PM10"), ("no2", "NO₂"), ("so2", "SO₂"), ("co", "CO"), ("o3", "O₃"),
        ("temp", "Temperature"), ("rh", "Humidity"), ("wind", "Wind speed"), ("pressure", "Pressure"),
        ("precip", "Rain"), ("cloud", "Cloud cover"), ("blh", "Mixing height")]


def _history():
    def load():
        df = dataset.load() if dataset.HISTORY_CSV.exists() else dataset.build()
        for c in ["pm25", "pm10", "no2", "so2", "co", "o3"]:
            df[c] = df[c].clip(lower=0)
        return df
    return _cached("history", 6 * 3600, load)


def _binned(df, x, edges, labels):
    b = pd.cut(df[x], edges, labels=labels)
    g = df.groupby(b, observed=False)["pm25"]
    return [{"bin": str(k), "median": _num(v.median()), "p25": _num(v.quantile(.25)), "p75": _num(v.quantile(.75)), "n": int(v.count())}
            for k, v in g]


def analytics(season="all", start=None, end=None):
    season = season if season in SEASONS else "all"

    def build():
        df = _history()
        if start:
            df = df[df.index >= pd.Timestamp(start)]
        if end:
            df = df[df.index < pd.Timestamp(end) + pd.Timedelta(days=1)]
        if SEASONS[season]:
            df = df[df.index.month.isin(SEASONS[season])]
        if len(df) < 48:
            return {"empty": True, "season": season}
        keys = [k for k, _ in VARS]
        corr = df[keys].corr(method="spearman").round(2)
        daily = df.resample("D").agg({"pm25": "mean", "pm10": "mean", "temp": "mean", "rh": "mean", "wind": "mean",
                                      "precip": "sum", "pressure": "mean", "blh": "mean"}).dropna(subset=["pm25"])
        daily["next_pm25"] = daily["pm25"].shift(-1)
        daily["month"] = daily.index.month
        samp = daily.dropna(subset=["temp", "rh", "wind"])
        samp = samp.sample(min(700, len(samp)), random_state=1).sort_index()
        scatter = [{"date": str(t.date()), "pm25": _num(r.pm25), "rh": _num(r.rh), "wind": _num(r.wind), "temp": _num(r.temp),
                    "pressure": _num(r.pressure), "precip": _num(r.precip), "month": int(r.month)} for t, r in samp.iterrows()]
        rain = daily.dropna(subset=["next_pm25"])
        rain_cmp = []
        for lab, mask in [("Dry day (0 mm)", rain["precip"] < 0.1), ("Light rain (0.1–5 mm)", (rain["precip"] >= 0.1) & (rain["precip"] < 5)),
                          ("Rain ≥ 5 mm", rain["precip"] >= 5)]:
            sub = rain[mask]
            if len(sub):
                rain_cmp.append({"group": lab, "days": int(len(sub)), "pm25_same_day": _num(sub["pm25"].mean()),
                                 "pm25_next_day": _num(sub["next_pm25"].mean()),
                                 "change_pct": _num(100 * (sub["next_pm25"] / sub["pm25"] - 1).median())})
        hourly = df.groupby(df.index.hour).agg({"pm25": "median", "wind": "median", "blh": "median", "temp": "median", "rh": "median"})
        diurnal = [{"hour": int(h), **{k: _num(v) for k, v in r.items()}} for h, r in hourly.iterrows()]
        monthly = df["pm25"].resample("MS").mean()
        monthly_wx = df[["wind", "temp", "rh", "precip"]].resample("MS").agg({"wind": "mean", "temp": "mean", "rh": "mean", "precip": "sum"})
        months = [{"month": t.strftime("%Y-%m"), "pm25": _num(v), "wind": _num(monthly_wx.loc[t, "wind"]),
                   "temp": _num(monthly_wx.loc[t, "temp"]), "rh": _num(monthly_wx.loc[t, "rh"]), "precip": _num(monthly_wx.loc[t, "precip"])}
                  for t, v in monthly.items() if not pd.isna(v)]
        weekday = df.groupby(df.index.dayofweek)["pm25"].mean()
        lagcorr = [{"lag_h": L, "r": _num(df["wind"].corr(df["pm25"].shift(-L), method="spearman"), 3)} for L in [0, 3, 6, 12, 24]]
        return {
            "season": season, "rows": int(len(df)), "start": str(df.index.min().date()), "end": str(df.index.max().date()),
            "source": "Open-Meteo: CAMS air-quality model + ERA5 weather reanalysis, New Delhi grid cell, hourly",
            "kind": "model reanalysis (not station measurements)",
            "vars": [{"key": k, "label": l} for k, l in VARS],
            "corr": corr.where(pd.notna(corr), None).values.tolist(),
            "corr_method": "Spearman rank correlation on hourly values",
            "scatter": scatter,
            "wind_bins": _binned(df, "wind", [0, 3, 6, 9, 12, 15, 40], ["0–3", "3–6", "6–9", "9–12", "12–15", "15+"]),
            "rh_bins": _binned(df, "rh", [0, 30, 45, 60, 75, 90, 101], ["<30", "30–45", "45–60", "60–75", "75–90", "90+"]),
            "blh_bins": _binned(df.dropna(subset=["blh"]), "blh", [0, 100, 200, 400, 800, 1500, 6000], ["<100", "100–200", "200–400", "400–800", "800–1500", "1500+"]),
            "temp_bins": _binned(df, "temp", [-5, 10, 15, 20, 25, 30, 35, 50], ["<10", "10–15", "15–20", "20–25", "25–30", "30–35", "35+"]),
            "pressure_bins": _binned(df, "pressure", [960, 975, 980, 985, 990, 1010], ["<975", "975–980", "980–985", "985–990", "990+"]),
            "rain": rain_cmp,
            "diurnal": diurnal,
            "monthly": months,
            "weekday": [{"day": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][int(d)], "pm25": _num(v)} for d, v in weekday.items()],
            "wind_lag_corr": lagcorr,
        }
    return _cached(("analytics", season, start, end), 6 * 3600, build)
