"""AirAlert website: public pages, live dashboard, sign-up, admin, API, 8 PM alerts.

Run:  python app.py      then open http://localhost:5050
Host: gunicorn wsgi:app  (see DEPLOY.md)
"""
import json
import secrets
import socket
import threading
import time
from collections import defaultdict, deque
from datetime import datetime
from functools import wraps
from pathlib import Path

from flask import (Flask, jsonify, redirect, render_template, request, send_from_directory,
                   session, url_for)

from airalert import alerts, backtest, config, engine, intel, ml, owm, predictor, sources, storage
from airalert.telegram_bot import GROUPS, TelegramBot

app = Flask(__name__)


def _secret_key():
    if config.SECRET_KEY:
        return config.SECRET_KEY
    f = config.DATA_DIR / "secret_key"
    if not f.exists():
        f.write_text(secrets.token_hex(32))
    return f.read_text().strip()


app.secret_key = _secret_key()

_state = {"forecast": None, "hourly": None, "node": None, "at": 0, "error": None}
_lock = threading.Lock()
CACHE_SECONDS = 10 * 60
bot = None
_bg_started = False


# --------------------------------------------------------------------------- data
def current(refresh=False):
    with _lock:
        if refresh or not _state["forecast"] or time.time() - _state["at"] > CACHE_SECONDS:
            try:
                fc, hourly, node = engine.run_forecast(save=True)
            except Exception as exc:
                # Keep serving the last good forecast for a few hours rather than failing.
                if _state["forecast"] and time.time() - _state["at"] < 6 * 3600:
                    _state["error"] = str(exc)
                    return _state["forecast"], _state["hourly"], _state["node"]
                raise
            _state.update(forecast=fc, hourly=hourly, node=node, at=time.time(), error=None)
        return _state["forecast"], _state["hourly"], _state["node"]


def safe_forecast():
    """For page rendering: never crash a page because an API is down."""
    try:
        return current()[0]
    except Exception as exc:
        _state["error"] = str(exc)
        return _state["forecast"]  # may be None


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))   # no packet is sent
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


def load_team():
    default = {"team_name": "", "college": "", "members": [{"name": "", "usn": "", "role": ""} for _ in range(6)]}
    if config.TEAM_FILE.exists():
        try:
            data = json.loads(config.TEAM_FILE.read_text(encoding="utf-8"))
            members = [m for m in data.get("members", []) if any(m.values())]
            members += [{"name": "", "usn": "", "role": ""} for _ in range(max(0, 6 - len(members)))]
            return dict(default, **{k: v for k, v in data.items() if k != "members"}, members=members)
        except ValueError:
            pass
    return default


@app.context_processor
def inject_globals():
    return {
        "location": config.LOCATION_NAME,
        "alert_time": f"{config.ALERT_HOUR:02d}:{config.ALERT_MINUTE:02d}",
        "is_admin": bool(session.get("admin")),
        "nav": [("/", "Home"), ("/dashboard", "Dashboard"), ("/map", "Map"), ("/forecast", "AI Forecast"),
                ("/analytics", "Analytics"), ("/health", "Health")],
        "year": datetime.now().year,
    }


# --------------------------------------------------------------------------- pages
# The AIRPULSE web app (React, built into web_dist/) serves these paths.
WEB_DIST = Path(__file__).resolve().parent / "web_dist"
SPA_ROUTES = ["/", "/dashboard", "/map", "/forecast", "/analytics", "/model", "/health", "/about", "/alerts"]


def spa():
    index = WEB_DIST / "index.html"
    if not index.exists():
        return ("<h1>AIRPULSE web app is not built yet</h1><p>Run <code>cd web && npm install && npm run build</code>, "
                "then reload. The API is running: try <a href='/api/live'>/api/live</a>.</p>"), 503
    resp = send_from_directory(WEB_DIST, "index.html")
    resp.headers["Cache-Control"] = "no-cache"
    return resp


for _path in SPA_ROUTES:
    app.add_url_rule(_path, f"spa_{_path.strip('/') or 'home'}", spa)


@app.route("/favicon.ico")
def favicon():
    return send_from_directory(app.static_folder, "icon.svg", mimetype="image/svg+xml")


@app.errorhandler(Exception)
def api_crash(exc):
    """An unexpected failure in an API route answers with JSON, not Flask's HTML 500 page."""
    from werkzeug.exceptions import HTTPException
    if isinstance(exc, HTTPException):
        return exc
    app.logger.exception("Unhandled error on %s", request.path)
    if request.path.startswith("/api/"):
        return jsonify({"error": f"Data is unavailable right now ({exc}). Try again in a minute."}), 503
    return "Something went wrong. Try again in a minute.", 500


@app.errorhandler(404)
def not_found(_e):
    """Unknown pages get the app's own 404 page; unknown API paths get JSON."""
    if request.path.startswith(("/api/", "/static/", "/assets/", "/media/", "/videos/")):
        return jsonify({"error": "Not found."}), 404
    resp = spa()
    return (resp[0], 404) if isinstance(resp, tuple) else (resp, 404)


@app.route("/videos/<path:name>")
def spa_videos(name):
    """Hero video and posters. send_from_directory supports Range requests (needed by Safari for video)."""
    resp = send_from_directory(WEB_DIST / "videos", name, conditional=True)
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp


@app.route("/assets/<path:name>")
def spa_assets(name):
    resp = send_from_directory(WEB_DIST / "assets", name)
    resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    return resp


# Old page addresses keep working
for _old, _new in {"/how-it-works": "/about#method", "/research": "/about#research", "/hardware": "/about#hardware",
                   "/team": "/about#team", "/subscribe": "/alerts"}.items():
    app.add_url_rule(_old, f"old_{_old.strip('/')}", (lambda n: lambda: redirect(n, 301))(_new))

@app.route("/m")
def mobile():
    return render_template("mobile.html")


@app.route("/me/<token>")
def my_settings(token):
    sub = alerts.find_by_token(token)
    if not sub:
        return render_template("me.html", page="me", sub=None, groups=GROUPS), 404
    return render_template("me.html", page="me", sub=sub, groups=GROUPS,
                           channel_ready=config.channels_ready().get(sub.get("channel")))


@app.route("/api/me/<token>", methods=["POST"])
def api_my_settings(token):
    d = request.get_json(silent=True) or {}
    if d.get("group") and d["group"] not in dict(GROUPS):
        return jsonify({"error": "Unknown group."}), 400
    if d.get("min_level") and d["min_level"] not in alerts.MIN_LEVELS:
        return jsonify({"error": "Unknown level."}), 400
    sub = alerts.update_by_token(token, d.get("group"), d.get("min_level"), d.get("paused"))
    if not sub:
        return jsonify({"error": "This settings link is no longer valid."}), 404
    return jsonify({"ok": True, "group": sub["group"], "min_level": sub["min_level"], "paused": sub["paused"]})


@app.route("/api/me/<token>/delete", methods=["POST"])
def api_my_delete(token):
    return jsonify({"ok": alerts.remove_by_token(token)})


@app.route("/sw.js")
def service_worker():
    resp = send_from_directory(app.static_folder, "sw.js")
    resp.headers["Service-Worker-Allowed"] = "/"
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.route("/manifest.webmanifest")
def manifest():
    resp = send_from_directory(app.static_folder, "manifest.webmanifest")
    resp.headers["Content-Type"] = "application/manifest+json"
    return resp


@app.route("/offline")
def offline():
    return render_template("offline.html", page="offline")


@app.route("/healthz")
def healthz():
    return {"ok": True}


# --------------------------------------------------------------------------- admin
def admin_required(f):
    @wraps(f)
    def wrapper(*a, **kw):
        if not session.get("admin"):
            if request.path.startswith("/api/"):
                return jsonify({"error": "Admin login required"}), 401
            return redirect(url_for("admin_login", next=request.path))
        return f(*a, **kw)
    return wrapper


@app.route("/admin/login", methods=["GET", "POST"])
def admin_login():
    error = None
    if request.method == "POST":
        if secrets.compare_digest(request.form.get("password", ""), config.ADMIN_PASSWORD):
            session["admin"] = True
            nxt = request.args.get("next", "")
            return redirect(nxt if nxt.startswith("/") and not nxt.startswith("//") else url_for("admin"))
        error = "Wrong password."
    return render_template("admin_login.html", page="admin", error=error)


@app.route("/admin/logout")
def admin_logout():
    session.pop("admin", None)
    return redirect(url_for("home"))


@app.route("/admin")
@admin_required
def admin():
    subs = [s for s in alerts.load_subscribers() if s.get("channel") != "console"]
    fc = safe_forecast()
    data = {"open_meteo": (fc or {}).get("data_source", "unknown"), "openweather": owm.enabled(),
            "openweather_ok": bool(fc and fc.get("now")), "thingspeak": bool(config.THINGSPEAK_CHANNEL_ID),
            "node": (fc or {}).get("node_source")}
    return render_template("admin.html", page="admin", subs=subs, channels=config.channels_ready(), data=data,
                           log=storage.alert_history(30), team=load_team(),
                           default_pw=config.ADMIN_PASSWORD == "airalert-admin")


@app.route("/api/admin/unsubscribe", methods=["POST"])
@admin_required
def api_admin_unsubscribe():
    d = request.get_json(silent=True) or {}
    ok = alerts.remove_subscriber(d.get("channel"), d.get("to"))
    return jsonify({"ok": ok})


@app.route("/api/admin/team", methods=["POST"])
@admin_required
def api_admin_team():
    d = request.get_json(silent=True) or {}
    members = [{"name": str(m.get("name", ""))[:80], "usn": str(m.get("usn", ""))[:20],
                "role": str(m.get("role", ""))[:60]} for m in d.get("members", [])][:10]
    data = {"team_name": str(d.get("team_name", ""))[:80], "college": str(d.get("college", ""))[:120],
            "members": members}
    config.TEAM_FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    return jsonify({"ok": True})


@app.route("/api/alerts/test", methods=["POST"])
@admin_required
def api_alert_test():
    fc, _, _ = current(refresh=True)
    return jsonify(alerts.send_alerts(fc, force=True))


@app.route("/api/alerts", methods=["GET"])
@admin_required
def api_alerts():
    return jsonify({"alerts": storage.alert_history(), "forecasts": storage.forecast_history()})


# --------------------------------------------------------------------------- public API
_hits = defaultdict(deque)


def rate_limited(key, limit=6, window=3600):
    q = _hits[key]
    now = time.time()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        return True
    q.append(now)
    return False


@app.route("/api/subscribe", methods=["POST"])
def api_subscribe():
    d = request.get_json(silent=True) or {}
    name = (d.get("name") or "").strip()[:60]
    group = d.get("group")
    channel = d.get("channel")
    if not name:
        return jsonify({"error": "Please enter your name."}), 400
    if group not in dict(GROUPS):
        return jsonify({"error": "Please choose who you are."}), 400
    if channel not in ("email", "sms", "whatsapp"):
        return jsonify({"error": "Please choose how to get alerts."}), 400
    to, err = alerts.normalise_contact(channel, d.get("to"))
    if err:
        return jsonify({"error": err}), 400
    if rate_limited("sub:" + (request.remote_addr or "?")):
        return jsonify({"error": "Too many sign-ups from this device. Please try again in an hour."}), 429
    min_level = d.get("min_level") if d.get("min_level") in alerts.MIN_LEVELS else None
    new = alerts.upsert_subscriber(channel, to, name, group, min_level)
    sub = alerts.find_subscriber(channel, to)
    manage_url = url_for("my_settings", token=sub["token"], _external=True)
    ready = config.channels_ready().get(channel)
    welcome = None
    if ready:
        try:
            fc = current()[0]
            alerts.send(sub, "✅ You're subscribed to AIRPULSE.\n\n" + alerts.compose(fc, group, name, manage_url))
            welcome = "sent"
        except Exception as exc:
            welcome = f"failed: {exc}"
    return jsonify({"ok": True, "new": new, "contact": to, "channel_ready": ready, "welcome": welcome,
                    "manage_url": manage_url, "min_level": sub["min_level"]})


@app.route("/api/unsubscribe", methods=["POST"])
def api_unsubscribe():
    d = request.get_json(silent=True) or {}
    if rate_limited("unsub:" + (request.remote_addr or "?"), limit=20):
        return jsonify({"error": "Too many requests. Please try again later."}), 429
    raw = (d.get("to") or "").strip()
    channel = "email" if "@" in raw else "sms"
    to, err = alerts.normalise_contact(channel, raw)
    if err:
        return jsonify({"error": err}), 400
    n = alerts.remove_subscriber_any(to)
    return jsonify({"ok": True, "removed": n})


@app.route("/api/forecast")
def api_forecast():
    try:
        fc, _, _ = current(refresh=request.args.get("refresh") == "1")
    except Exception as exc:
        return jsonify({"error": f"Forecast data unavailable: {exc}"}), 503
    return jsonify(fc)


@app.route("/api/hourly")
def api_hourly():
    _, hourly, _ = current()
    now_key = datetime.now().strftime("%Y-%m-%dT%H:00")
    past = [r for r in hourly if r["time"] <= now_key][-24:]
    future = [r for r in hourly if r["time"] > now_key][:48]
    return jsonify({"now": now_key, "rows": past + future})


@app.route("/api/node")
def api_node():
    fc, _, node = current()
    return jsonify({"source": fc.get("node_source"), "readings": node[-96:]})


@app.route("/api/ingest", methods=["POST"])
def api_ingest():
    """The ESP32 can post here directly (in addition to / instead of ThingSpeak)."""
    data = request.get_json(silent=True) or request.form
    if data.get("token") != config.NODE_API_TOKEN:
        return jsonify({"error": "bad token"}), 403
    try:
        storage.add_reading(
            data.get("node_id", "node-1"),
            float(data["temperature"]), float(data["humidity"]),
            int(float(data.get("gas_raw", 0))), float(data.get("gas_ppm", 0)),
        )
    except (KeyError, ValueError) as exc:
        return jsonify({"error": f"bad data: {exc}"}), 400
    return jsonify({"ok": True})


@app.route("/api/light")
def api_light():
    """Tiny response for the node's 'Tomorrow's Air' RGB LED (idea 2 in the deck)."""
    fc, _, _ = current()
    rgb = {"GOOD": "0,255,0", "MODERATE": "255,140,0", "POOR": "255,0,0", "SEVERE": "160,0,255"}
    return f"{fc['level']},{rgb[fc['level']]}", 200, {"Content-Type": "text/plain"}


@app.route("/api/alerts/preview")
def api_alert_preview():
    fc, _, _ = current()
    group = request.args.get("group", "general")
    if group not in dict(GROUPS):
        group = "general"
    return jsonify({"group": group, "message": alerts.compose(fc, group)})


@app.route("/api/info")
def api_info():
    host = request.host.split(":")[0]
    local = host in ("localhost", "127.0.0.1")
    base = f"http://{lan_ip()}:{config.PORT}" if local else request.host_url.rstrip("/")
    return jsonify({
        "phone_url": base + "/m",
        "telegram_bot": f"https://t.me/{bot.username}" if bot and bot.username else None,
        "subscribers": len([s for s in alerts.load_subscribers() if s.get("channel") != "console"]),
        "channels": config.channels_ready(),
        "demo_mode": config.demo_mode(),
        "openweather": owm.enabled(),
        "relay": sources.relay_status(),
    })


@app.route("/api/now")
def api_now():
    """Live weather and pollutants from OpenWeather (the key stays on the server)."""
    if not owm.enabled():
        return jsonify({"error": "OpenWeather is not connected. Set OPENWEATHER_API_KEY."}), 404
    try:
        return jsonify(owm.now())
    except Exception as exc:
        return jsonify({"error": f"OpenWeather unavailable: {exc.__class__.__name__}"}), 503


@app.route("/api/backtest")
def api_backtest():
    days = int(request.args.get("days", 30))
    return jsonify(backtest.run(days))


# --------------------------------------------------------------- AIRPULSE API
def _api_error(exc, what):
    app.logger.warning("%s failed: %s", what, exc)
    return jsonify({"error": f"{what} is unavailable right now ({exc}). Try again in a minute."}), 503


_ml_cache = {}


def ml_forecast():
    hit = _ml_cache.get("fc")
    if hit and time.time() - hit[0] < 15 * 60:
        return hit[1]
    fc = ml.forecast()
    _ml_cache["fc"] = (time.time(), fc)
    return fc


def _place_args():
    """(lat, lon, name) from ?lat=&lon=&name= for a searched place, or None. Raises ValueError if malformed."""
    a = request.args
    if "lat" not in a and "lon" not in a:
        return None
    return float(a["lat"]), float(a["lon"]), (a.get("name") or "Selected place").strip()[:80]


def api_live_place(lat, lon, name):
    try:
        loc = intel.point_raw(lat, lon, name)
    except Exception as exc:
        return _api_error(exc, "Air-quality data for this place")
    if loc is None:
        return jsonify({"error": "That place is outside Delhi NCR."}), 400
    fc = safe_forecast()
    return jsonify({**intel.public(loc), "insights": intel.insights(loc, None), "openweather": None,
                    "tomorrow": None if not fc else {k: fc.get(k) for k in ("target_date", "level", "colour", "headline", "score", "max_score", "expected_aqi", "expected_category")}})


@app.route("/api/place")
def api_place():
    """Hourly detail (past + forecast) for any searched place inside NCR."""
    try:
        args = _place_args()
    except (KeyError, ValueError):
        args = None
    if not args:
        return jsonify({"error": "lat and lon are required."}), 400
    try:
        loc = intel.point_raw(*args)
    except Exception as exc:
        return _api_error(exc, "Air-quality data for this place")
    if loc is None:
        return jsonify({"error": "That place is outside Delhi NCR."}), 400
    return jsonify(intel.location_detail(loc=loc))


@app.route("/api/live")
def api_live():
    try:
        place = _place_args()
    except (KeyError, ValueError):
        return jsonify({"error": "lat and lon must be numbers."}), 400
    if place:
        return api_live_place(*place)
    loc_id = request.args.get("loc", "new-delhi")
    try:
        locs = intel.locations()
        loc = next((o for o in locs if o["id"] == loc_id), None) or locs[0]
    except Exception as exc:
        return _api_error(exc, "Live air-quality data")
    try:
        mlfc = ml_forecast() if loc["id"] == "new-delhi" else None
    except Exception:
        mlfc = None
    fc = safe_forecast()
    return jsonify({**intel.public(loc), "insights": intel.insights(loc, mlfc),
                    "openweather": (fc or {}).get("now") if loc["id"] == "new-delhi" else None,
                    "tomorrow": None if not fc else {k: fc.get(k) for k in ("target_date", "level", "colour", "headline", "score", "max_score", "expected_aqi", "expected_category")}})


@app.route("/api/locations")
def api_locations():
    try:
        return jsonify({"locations": [intel.public(o) for o in intel.locations()],
                        "note": "Model estimates from the CAMS global air-quality model (about 40 km resolution, served on a 0.1° grid). Nearby places often share the same value. Not station measurements."})
    except Exception as exc:
        return _api_error(exc, "Location data")


@app.route("/api/location/<loc_id>")
def api_location(loc_id):
    try:
        d = intel.location_detail(loc_id)
    except Exception as exc:
        return _api_error(exc, "Location data")
    return (jsonify(d), 200) if d else (jsonify({"error": "Unknown location."}), 404)


@app.route("/api/search")
def api_search():
    try:
        return jsonify({"results": intel.search(request.args.get("q", "").strip()[:80], full=request.args.get("full") == "1")})
    except Exception as exc:
        return _api_error(exc, "Place search")


@app.route("/api/point")
def api_point():
    try:
        lat, lon = float(request.args["lat"]), float(request.args["lon"])
    except (KeyError, ValueError):
        return jsonify({"error": "lat and lon are required."}), 400
    try:
        d = intel.point(lat, lon, request.args.get("name", "Selected place")[:60])
    except Exception as exc:
        return _api_error(exc, "Point estimate")
    return (jsonify(d), 200) if d else (jsonify({"error": "Pick a place inside Delhi NCR."}), 400)


@app.route("/api/stations")
def api_stations():
    return jsonify(intel.stations())


@app.route("/api/ml/forecast")
def api_ml_forecast():
    try:
        fc = ml_forecast()
    except Exception as exc:
        return _api_error(exc, "The ML forecast")
    if fc is None:
        return jsonify({"error": "No trained model yet. Run: python cli.py train"}), 503
    return jsonify(fc)


@app.route("/api/ml/metrics")
def api_ml_metrics():
    m = ml.metrics()
    return (jsonify(m), 200) if m else (jsonify({"error": "No trained model yet. Run: python cli.py train"}), 404)


@app.route("/api/analytics")
def api_analytics():
    a = request.args
    try:
        start = a.get("start") and datetime.strptime(a["start"], "%Y-%m-%d").date().isoformat()
        end = a.get("end") and datetime.strptime(a["end"], "%Y-%m-%d").date().isoformat()
    except ValueError:
        return jsonify({"error": "Dates must look like 2025-01-31."}), 400
    try:
        return jsonify(intel.analytics(a.get("season", "all"), start or None, end or None))
    except Exception as exc:
        return _api_error(exc, "Analytics")


@app.route("/report")
def report():
    """Printable daily report (Save as PDF from the browser)."""
    errors, live, locs, mlfc, ins, raw = [], None, [], None, [], None
    try:
        all_locs = intel.locations()
        locs = [intel.public(o) for o in all_locs]
        raw = next((o for o in all_locs if o["id"] == "new-delhi"), all_locs[0])
        live = intel.public(raw)
    except Exception:
        errors.append("live air-quality data")
    try:
        mlfc = ml_forecast()
    except Exception:
        errors.append("ML forecast")
    if raw:
        ins = intel.insights(raw, mlfc)
    fc = safe_forecast()
    tomorrow = None if not fc else {k: fc.get(k) for k in ("target_date", "level", "colour", "headline", "score", "max_score", "expected_aqi", "expected_category")}
    return render_template("report.html", generated=datetime.now().isoformat(timespec="minutes"), live=live, locs=locs,
                           ml=mlfc, metrics=ml.metrics(), insights=ins, tomorrow=tomorrow, errors=errors)


@app.route("/api/team")
def api_team():
    return jsonify(load_team())


def _csv(rows, name):
    import csv
    import io
    buf = io.StringIO()
    if rows:
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()), extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    resp = app.response_class(buf.getvalue(), mimetype="text/csv")
    resp.headers["Content-Disposition"] = f'attachment; filename="airpulse-{name}.csv"'
    return resp


@app.route("/api/export/<kind>.csv")
def api_export(kind):
    try:
        if kind == "locations":
            return _csv([{"location": o["name"], "lat": o["lat"], "lon": o["lon"], "aqi_24h": o["aqi"],
                          "category": (o["category"] or {}).get("name"), "pm25": o["pm25"], "pm10": o["pm10"],
                          "temp_c": o["weather"].get("temp"), "rh_pct": o["weather"].get("rh"), "wind_kmh": o["weather"].get("wind"),
                          "updated": o["updated"], "kind": "model estimate (CAMS)"} for o in intel.locations()], "locations")
        if kind == "forecast":
            fc = ml_forecast() or {"points": []}
            return _csv([{"time": p["time"], "horizon_h": p["h"], "pm25_ml": p.get("pm25"), "pm25_low_80": p.get("pm25_lo"),
                          "pm25_high_80": p.get("pm25_hi"), "pm10_ml": p.get("pm10"), "aqi_indicative": p.get("aqi"),
                          "category": p.get("category"), "pm25_cams": p.get("cams_pm25")} for p in fc["points"]], "ml-forecast")
        if kind == "location":
            d = intel.location_detail(request.args.get("loc", "new-delhi"))
            if not d:
                return jsonify({"error": "Unknown location."}), 404
            return _csv(d["series"], f"{d['id']}-hourly")
        if kind == "metrics":
            m = ml.metrics() or {"horizons": {}}
            rows = [{"target": t, "horizon_h": h, "model": name, **sc, "n_test": o["n_test"], "best": o["best"] == name}
                    for t, hs in m["horizons"].items() for h, o in hs.items() for name, sc in o["scores"].items()]
            return _csv(rows, "model-metrics")
        if kind == "analytics":
            return _csv(intel.analytics(request.args.get("season", "all"))["monthly"], "monthly")
    except Exception as exc:
        return _api_error(exc, "Export")
    return jsonify({"error": "Unknown export."}), 404


# --------------------------------------------------------------------------- background
def scheduler_loop():
    """At ALERT_HOUR:ALERT_MINUTE every day: fresh forecast, then send alerts."""
    last_run = None
    while True:
        now = datetime.now()
        if (now.hour, now.minute) == (config.ALERT_HOUR, config.ALERT_MINUTE) and last_run != now.date():
            last_run = now.date()
            try:
                fc, _, _ = current(refresh=True)
                result = alerts.send_alerts(fc)
                print(f"[{now:%H:%M}] 8 PM run: level={fc['level']} score={fc['score']} -> {result}")
            except Exception as exc:
                print(f"[{now:%H:%M}] scheduled run failed: {exc}")
        time.sleep(20)


def start_background():
    global bot, _bg_started
    if _bg_started:
        return
    _bg_started = True
    if config.ENABLE_SCHEDULER:
        threading.Thread(target=scheduler_loop, daemon=True).start()
    # warm the slow OpenAQ station cache so the first visitor doesn't wait
    threading.Thread(target=intel.stations, daemon=True).start()
    if config.TELEGRAM_BOT_TOKEN:
        bot = TelegramBot(config.TELEGRAM_BOT_TOKEN, lambda: current()[0])
        threading.Thread(target=bot.run, daemon=True).start()


if __name__ == "__main__":
    start_background()
    mode = "DEMO (simulated sensor node)" if config.demo_mode() else "LIVE (ThingSpeak)"
    print(f"AirAlert P46 | {config.LOCATION_NAME} | {mode} | alerts at "
          f"{config.ALERT_HOUR:02d}:{config.ALERT_MINUTE:02d}")
    print(f"Website:  http://localhost:{config.PORT}")
    print(f"On phone: http://{lan_ip()}:{config.PORT}   (same Wi-Fi)")
    if config.ADMIN_PASSWORD == "airalert-admin":
        print("Admin:    /admin  (password 'airalert-admin'; set ADMIN_PASSWORD in .env before going online)")
    app.run(host="0.0.0.0", port=config.PORT, debug=False, threaded=True)
