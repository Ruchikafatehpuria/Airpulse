"""Back-test the rule on the last N days (up to 92) of real Delhi data.

For every day D we pretend it is 8 PM on D, run the rule, and check whether
D+1 really turned out 'Poor' or worse (24 h AQI > 200).

Honest caveats (also printed):
  * Past weather here is the *observed/analysed* weather, not the forecast we
    would have had at 8 PM, so real-world skill will be a bit lower.
  * The model-forecast term is switched off, because past 'forecast' values
    are really analyses and would leak the answer.
"""
from datetime import datetime, timedelta

from . import aqi, predictor, sources


def daily_aqi(hourly, day):
    rows = [r for r in hourly if r["time"].startswith(day)]
    pm25 = [r["pm25"] for r in rows if r["pm25"] is not None]
    pm10 = [r["pm10"] for r in rows if r["pm10"] is not None]
    if len(pm25) < 18:
        return None
    return aqi.aqi_from_pm(sum(pm25) / len(pm25), sum(pm10) / len(pm10) if pm10 else None)


def run(days=60):
    days = max(7, min(days, 90))
    hourly = sources.fetch_hourly(past_days=days + 2, forecast_days=1)
    today = datetime.now().date()
    tp = fp = tn = fn = 0
    persist_ok = 0
    rows = []
    for k in range(days, 0, -1):
        d = today - timedelta(days=k + 1)
        target = d + timedelta(days=1)
        actual = daily_aqi(hourly, target.isoformat())
        if actual is None:
            continue
        feats = predictor.build_features(hourly, now=datetime.combine(d, datetime.min.time()) + timedelta(hours=20))
        feats["model_aqi"] = None
        fc = predictor.predict(feats)
        warned = predictor.is_at_least(fc["level"], "POOR")
        bad = actual > 200
        tp += warned and bad
        fp += warned and not bad
        fn += (not warned) and bad
        tn += (not warned) and (not bad)
        persist_ok += ((feats["today_aqi"] or 0) > 200) == bad
        rows.append({"date": target.isoformat(), "level": fc["level"], "score": fc["score"],
                     "actual_aqi": actual, "actual": aqi.category(actual)["name"],
                     "correct": warned == bad})
    n = tp + fp + tn + fn
    bad_days = tp + fn
    return {
        "days": n,
        "bad_days": bad_days,
        "accuracy": round((tp + tn) / n, 3) if n else None,
        "hit_rate": round(tp / bad_days, 3) if bad_days else None,          # of bad days, how many we warned
        "false_alarm_ratio": round(fp / (tp + fp), 3) if (tp + fp) else None,
        "baseline_always_warn_accuracy": round(bad_days / n, 3) if n else None,
        "baseline_persistence_accuracy": round(persist_ok / n, 3) if n else None,
        "confusion": {"warned_and_bad": tp, "warned_not_bad": fp, "missed_bad": fn, "quiet_and_ok": tn},
        "rows": rows,
    }


def print_report(res):
    print(f"\nBack-test over {res['days']} days ({res['bad_days']} were Poor or worse)")
    print("-" * 64)
    print(f"{'Date':<12}{'Our level':<11}{'Score':>6}  {'Actual AQI':>10}  {'Actual':<13}OK")
    for r in res["rows"]:
        print(f"{r['date']:<12}{r['level']:<11}{r['score']:>6}  {r['actual_aqi']:>10}  {r['actual']:<13}"
              f"{'✓' if r['correct'] else '✗'}")
    print("-" * 64)
    c = res["confusion"]
    print(f"Accuracy           : {res['accuracy']}")
    print(f"Hit rate (POD)     : {res['hit_rate']}   <- share of bad days we warned about")
    print(f"False-alarm ratio  : {res['false_alarm_ratio']}")
    print(f"Baseline 'always warn'        : {res['baseline_always_warn_accuracy']}")
    print(f"Baseline 'tomorrow = today'   : {res['baseline_persistence_accuracy']}")
    print(f"Confusion: {c}")
    print("\nNote: uses observed past weather, model term off. See airalert/backtest.py.")
