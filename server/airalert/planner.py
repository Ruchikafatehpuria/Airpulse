"""Planning helpers: a 3-day outlook and the best / worst hours to be outside.

These answer what our users actually ask: "When should I ride?" (Arjun),
"Which days will be bad this week?" (Suresh's duty roster), and
"Can I take the auto tomorrow morning?" (Priya).
"""
from datetime import datetime, timedelta

from . import aqi, predictor

CONFIDENCE = ["High", "Medium", "Low"]


def outlook(hourly, now=None, days=3, first=None):
    """Run the rule for the next `days` nights. Further days are less certain:
    for them, 'AQI today' is the model's forecast for the day before.
    `first` is tomorrow's full forecast, so day 1 always matches the main warning."""
    now = now or datetime.now()
    out = []
    prev_model = None
    for k in range(days):
        evening = datetime.combine(now.date() + timedelta(days=k), datetime.min.time()) + timedelta(hours=20)
        f = predictor.build_features(hourly, now=evening if k else now)
        if k:
            f["today_aqi"] = prev_model
            f["node_trend_pct"] = None
        # past the end of the weather forecast (a partial night is not enough)
        if f["wind_kmh"] is None or not any(r["time"].startswith(f["target_date"] + "T08") for r in hourly):
            break
        fc = first if (k == 0 and first) else predictor.predict(f)
        prev_model = f["model_aqi"]
        out.append({
            "date": f["target_date"],
            "level": fc["level"],
            "colour": fc["colour"],
            "score": fc["score"],
            "model_aqi": f["model_aqi"],
            "category": aqi.category(f["model_aqi"])["name"] if f["model_aqi"] else None,
            "wind_kmh": f["wind_kmh"],
            "night_min_temp": f["night_min_temp"],
            "confidence": CONFIDENCE[min(k, 2)],
        })
    return out


def best_hours(hourly, day, start=6, end=22, window=3):
    """Find the cleanest and dirtiest `window`-hour stretch between start and end."""
    rows = [r for r in hourly if r["time"].startswith(day) and r["pm25"] is not None
            and start <= int(r["time"][11:13]) < end]
    if len(rows) < window:
        return None
    spans = []
    for i in range(len(rows) - window + 1):
        chunk = rows[i:i + window]
        mean = sum(r["pm25"] for r in chunk) / window
        spans.append((mean, chunk[0]["time"][11:16], f"{int(chunk[-1]['time'][11:13]) + 1:02d}:00"))
    best = min(spans)
    worst = max(spans)
    hours = [{"hour": r["time"][11:13], "pm25": round(r["pm25"], 1),
              "colour": aqi.category(aqi.pm25_to_aqi(r["pm25"]))["colour"]} for r in rows]
    return {
        "day": day,
        "best": {"from": best[1], "to": best[2], "pm25": round(best[0], 1)},
        "worst": {"from": worst[1], "to": worst[2], "pm25": round(worst[0], 1)},
        "ratio": round(worst[0] / best[0], 1) if best[0] else None,
        "hours": hours,
    }
