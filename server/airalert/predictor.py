"""The next-day 'poor air likely' rule.

The idea from the deck, made precise:

    low wind + cold night + high humidity + shallow mixing layer
    + high AQI today  ->  'poor air likely tomorrow'

and the reverse: a windy, well-mixed night cleans the air, so it takes points away.

Every condition adds points. The total maps to a level, and every point is
explained in plain words, so anyone can see *why* we warned them. No black box.
Thresholds come from the Delhi winter studies cited in the deck (Vaishali et al.
2023; Balyan et al. 2026; CAQM statements, Nov 2025) and can be tuned in RULES.
"""
from datetime import date, datetime, timedelta

from . import aqi

# Tune the rule here. Each factor is a list of (test, threshold, points),
# checked in order; the first match wins. Negative points = weather that CLEANS
# the air (wind and a deep mixing layer flush smog out). Thresholds were
# calibrated on 90 days of Delhi data (Sep-Dec 2026) with `cli.py backtest`.
RULES = {
    # Mean 10 m wind speed tonight 22:00-09:00 (km/h)
    "wind_kmh": [("<=", 3.0, 3), ("<=", 4.5, 2), ("<=", 5.5, 1), (">=", 8.0, -3), (">=", 6.0, -2)],
    # Lowest temperature tonight (°C): colder night = stronger inversion
    "night_min_temp": [("<=", 12.0, 2), ("<=", 16.0, 1)],
    # Highest humidity tomorrow morning (%): fog + smog
    "morning_rh": [(">", 90.0, 1)],
    # Mean boundary-layer (mixing) height tonight (m): the 'lid' over the city
    "night_blh": [("<", 50.0, 2), ("<", 100.0, 1), (">", 200.0, -1)],
    # Today's 24-hour AQI (Indian scale): bad air tends to persist
    "today_aqi": [(">", 300, 4), (">", 200, 3), (">", 150, 2), (">", 100, 1)],
    # CAMS model AQI forecast for tomorrow
    "model_aqi": [(">", 300, 3), (">", 200, 2), (">", 150, 1)],
}

_OPS = {
    "<": lambda v, t: v < t, "<=": lambda v, t: v <= t,
    ">": lambda v, t: v > t, ">=": lambda v, t: v >= t,
}


def score_factor(key, value):
    if value is None:
        return 0
    for op, threshold, pts in RULES[key]:
        if _OPS[op](value, threshold):
            return pts
    return 0


def max_points(key):
    return max(0, max(pts for *_, pts in RULES[key]))


LEVELS = [
    # (min score, level, colour, headline)
    (10, "SEVERE", "#7e1f4f", "Very poor or severe air likely tomorrow"),
    (7, "POOR", "#d93636", "Poor air likely tomorrow"),
    (4, "MODERATE", "#f2a52e", "Air may be moderate tomorrow"),
    (0, "GOOD", "#2e9d4f", "Air should be okay tomorrow"),
]
LEVEL_ORDER = {"GOOD": 0, "MODERATE": 1, "POOR": 2, "SEVERE": 3}

SMOG_SEASON_MONTHS = {10, 11, 12, 1}


def _mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


def _rows_between(hourly, start, end):
    s, e = start.strftime("%Y-%m-%dT%H:%M"), end.strftime("%Y-%m-%dT%H:%M")
    return [r for r in hourly if s <= r["time"] <= e]


def build_features(hourly, now=None, node=None):
    """Turn hourly data (+ node readings) into the numbers the rule needs."""
    now = now or datetime.now()
    today = now.date()
    tomorrow = today + timedelta(days=1)
    night_start = datetime.combine(today, datetime.min.time()) + timedelta(hours=22)
    night_end = datetime.combine(tomorrow, datetime.min.time()) + timedelta(hours=9)
    morning_start = datetime.combine(tomorrow, datetime.min.time())

    night = _rows_between(hourly, night_start, night_end)
    morning = _rows_between(hourly, morning_start, night_end)
    tmrw = [r for r in hourly if r["time"].startswith(tomorrow.isoformat())]

    # Latest observed hour (today) for "today's AQI"
    now_key = now.strftime("%Y-%m-%dT%H:00")
    past = [r for r in hourly if r["time"] <= now_key and r["aqi"] is not None]
    today_aqi = past[-1]["aqi"] if past else None

    model_aqi = aqi.aqi_from_pm(_mean([r["pm25"] for r in tmrw]),
                                _mean([r["pm10"] for r in tmrw]))

    temps = [r["temperature"] for r in night if r["temperature"] is not None]
    rhs = [r["humidity"] for r in morning if r["humidity"] is not None]
    blhs = [r["blh"] for r in night if r.get("blh") is not None]

    features = {
        "target_date": tomorrow.isoformat(),
        "wind_kmh": _round(_mean([r["wind"] for r in night])),
        "night_min_temp": _round(min(temps)) if temps else None,
        "morning_rh": _round(max(rhs)) if rhs else None,
        "night_blh": _round(sum(blhs) / len(blhs), 0) if blhs else None,
        "today_aqi": today_aqi,
        "model_aqi": model_aqi,
        "node_trend_pct": node_trend(node) if node else None,
        "smog_season": tomorrow.month in SMOG_SEASON_MONTHS,
    }
    return features


def node_trend(node):
    """% change of the MQ-135 gas reading: last 3 h vs the 3 h before."""
    vals = [(r["ts"], r.get("gas_ppm")) for r in node if r.get("gas_ppm") is not None]
    if len(vals) < 8:
        return None
    last_ts = datetime.fromisoformat(vals[-1][0][:19])
    recent = [v for ts, v in vals if datetime.fromisoformat(ts[:19]) > last_ts - timedelta(hours=3)]
    before = [v for ts, v in vals
              if last_ts - timedelta(hours=6) < datetime.fromisoformat(ts[:19]) <= last_ts - timedelta(hours=3)]
    if not recent or not before:
        return None
    b = sum(before) / len(before)
    return _round(100 * (sum(recent) / len(recent) - b) / b) if b else None


def _round(x, nd=1):
    return None if x is None else round(x, nd)


def predict(features):
    """Score the features. Returns a dict with level, score and reasons."""
    f = features
    texts = [
        ("Wind tonight", "wind_kmh", "km/h",
         "Calm air cannot carry smoke away; a breeze (6+ km/h) flushes it out."),
        ("Cold night", "night_min_temp", "°C",
         "Cold nights create a temperature inversion that traps smog near the ground."),
        ("Foggy morning", "morning_rh", "%",
         "Very humid air makes particles grow and mixes fog with smog."),
        ("Mixing layer", "night_blh", "m",
         "A low 'lid' of air keeps pollution where we breathe; a deep one dilutes it."),
        ("AQI today", "today_aqi", "AQI",
         "Polluted air today usually carries over into tomorrow."),
        ("Model forecast", "model_aqi", "AQI",
         "The CAMS air-quality model's forecast for tomorrow."),
    ]
    factors = [(name, key, unit, score_factor(key, f.get(key)), max_points(key), why)
               for name, key, unit, why in texts]
    trend = f.get("node_trend_pct")
    factors.append(("Our sensor rising", "node_trend_pct", "%",
                    1 if trend is not None and trend > 10 else 0, 1,
                    "Gas levels at our campus node rose over the last 3 hours."))
    factors.append(("Smog season", "smog_season", "",
                    1 if f.get("smog_season") else 0, 1,
                    "Oct to Jan is Delhi's smog season (stubble burning + winter weather)."))

    score = max(0, sum(pts for _, _, _, pts, _, _ in factors))
    level, colour, headline = next(
        (lv, c, h) for min_s, lv, c, h in LEVELS if score >= min_s
    )
    reasons = [
        {"factor": name, "key": key, "value": f.get(key), "unit": unit,
         "points": pts, "max": mx, "why": why}
        for name, key, unit, pts, mx, why in factors
    ]
    max_score = sum(mx for *_, mx, _ in factors)
    expected = f.get("model_aqi") or f.get("today_aqi")
    return {
        "target_date": f.get("target_date"),
        "level": level,
        "colour": colour,
        "headline": headline,
        "score": score,
        "max_score": max_score,
        "expected_aqi": expected,
        "expected_category": aqi.category(expected)["name"],
        "reasons": reasons,
        "features": f,
    }


def is_at_least(level, min_level):
    return LEVEL_ORDER.get(level, 0) >= LEVEL_ORDER.get(min_level, 2)
