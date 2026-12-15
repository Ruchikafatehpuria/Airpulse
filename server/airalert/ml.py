"""AIRPULSE ML forecaster: PM2.5 and PM10 for the next 6, 12, 24, 48 and 72 hours.

Design (honest by construction):
* One direct model per horizon h: inputs known at time t -> PM at t + h.
* Inputs: recent pollutant history (lags, rolling means), weather now, weather
  at the target hour (from the weather forecast when live; from ERA5 when
  training, which flatters the scores a little: see LIMITATIONS), time features.
* Chronological split: train before TEST_START, test after; a 72-hour gap
  between them so no target leaks across.
* Compared with two baselines: persistence (PM stays as now) and
  same-hour-yesterday (daily cycle). Models: Ridge, Random Forest,
  Histogram Gradient Boosting. The best by test MAE is used live.
* 80% prediction interval from quantile gradient boosting (10th and 90th percentile).

Target data: CAMS PM2.5/PM10 from Open-Meteo, a model estimate on a ~45 km grid,
not CPCB ground-station measurements.
"""
import json
import math
import time
from datetime import datetime

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.inspection import permutation_importance
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from . import aqi, dataset

HORIZONS = [6, 12, 24, 48, 72]
TARGETS = ["pm25", "pm10"]
TEST_START = "2025-10-01"
GAP_HOURS = 72
CALIB_DAYS = 365              # interval calibration window at the end of the training period
STRIDE = 2                      # use every 2nd hour as a forecast origin when training
MODEL_FILE = dataset.ML_DIR / "models.joblib"
METRICS_FILE = dataset.ML_DIR / "metrics.json"

LIMITATIONS = [
    "The target is CAMS model PM2.5/PM10 (about 45 km grid), not CPCB station measurements, so the model learns the regional pattern, not street-level pollution.",
    "During training the weather at the target hour comes from ERA5 reanalysis (what actually happened). Live, it comes from a weather forecast, which has its own errors, so live accuracy will be somewhat lower than the test scores, especially at 48 and 72 hours.",
    "Events the inputs cannot see, such as a sudden spike in stubble burning or Diwali fireworks, are only learned as seasonal patterns.",
    "The 80% interval comes from quantile gradient boosting, widened by split-conformal calibration on the last year of the training period. Its real coverage on the test period is reported next to it.",
]


def _clean(df):
    df = df.copy()
    for c in ["pm25", "pm10", "no2", "so2", "co", "o3"]:
        if c in df:
            df[c] = df[c].clip(lower=0)
    df = df.asfreq("h")
    df = df.interpolate(limit=3)
    return df


def make_features(df, h):
    """Features at origin time t for target time t + h. Returns X (DataFrame)."""
    X = pd.DataFrame(index=df.index)
    for lag in [0, 1, 2, 3, 6, 12, 24]:
        X[f"pm25_lag{lag}"] = df["pm25"].shift(lag)
    X["pm25_mean6"] = df["pm25"].rolling(6).mean()
    X["pm25_mean24"] = df["pm25"].rolling(24).mean()
    X["pm25_change24"] = df["pm25"] - df["pm25"].shift(24)
    X["pm10_lag0"] = df["pm10"]
    X["pm10_mean24"] = df["pm10"].rolling(24).mean()
    X["no2_lag0"] = df["no2"]
    X["co_lag0"] = df["co"]
    # same hour as the target, one day earlier than the target (always in the past for h <= 24)
    back = 24 * math.ceil(h / 24)
    X["pm25_same_hour_prev"] = df["pm25"].shift(back - h)
    for c in ["temp", "rh", "wind", "pressure", "cloud"]:
        X[f"{c}_now"] = df[c]
    rad = np.deg2rad(df["wind_dir"])
    X["wind_u_now"] = -df["wind"] * np.sin(rad)
    X["wind_v_now"] = -df["wind"] * np.cos(rad)
    # weather at / up to the target hour (forecast when live)
    fut = df.shift(-h)
    for c in ["temp", "rh", "wind", "pressure", "cloud", "blh"]:
        X[f"{c}_target"] = fut[c]
    X["wind_mean_to_target"] = df["wind"].rolling(h).mean().shift(-h)
    X["rain_to_target"] = df["precip"].rolling(h).sum().shift(-h)
    X["temp_drop_to_target"] = fut["temp"] - df["temp"]
    target_time = df.index + pd.Timedelta(hours=h)
    X["hour_sin"] = np.sin(2 * np.pi * target_time.hour / 24)
    X["hour_cos"] = np.cos(2 * np.pi * target_time.hour / 24)
    X["doy_sin"] = np.sin(2 * np.pi * target_time.dayofyear / 365.25)
    X["doy_cos"] = np.cos(2 * np.pi * target_time.dayofyear / 365.25)
    X["weekend"] = (target_time.dayofweek >= 5).astype(int)
    return X


FEATURE_GROUPS = {
    "Recent pollution": ("pm25_", "pm10_", "no2_", "co_"),
    "Weather now": ("_now",),
    "Weather forecast to target": ("_target", "rain_to", "temp_drop"),
    "Time of day / season": ("hour_", "doy_", "weekend"),
}


def _group(name):
    for g, keys in FEATURE_GROUPS.items():
        if any(k in name for k in keys):
            return g
    return "Other"


def _metrics(y, p):
    return {"mae": round(float(mean_absolute_error(y, p)), 2),
            "rmse": round(float(math.sqrt(mean_squared_error(y, p))), 2),
            "r2": round(float(r2_score(y, p)), 3)}


def _inv(pred):
    """Back from log space, capped so a wild linear prediction can't overflow."""
    return np.expm1(np.clip(pred, 0, 8))


def _hgb(**kw):
    return HistGradientBoostingRegressor(max_iter=400, learning_rate=0.05, max_leaf_nodes=31,
                                         min_samples_leaf=40, l2_regularization=1.0, random_state=0, **kw)


def train(df=None, log=print):
    t0 = time.time()
    df = _clean(df if df is not None else dataset.build())
    test_start = pd.Timestamp(TEST_START)
    train_end = test_start - pd.Timedelta(hours=GAP_HOURS)
    bundle = {"models": {}, "features": {}, "trained_at": datetime.now().isoformat(timespec="seconds")}
    report = {"trained_at": bundle["trained_at"], "data": {}, "horizons": {}, "limitations": LIMITATIONS,
              "split": {"train": [str(df.index.min().date()), str(train_end.date())],
                        "gap_hours": GAP_HOURS, "test": [str(test_start.date()), str(df.index.max().date())]}}
    for target in TARGETS:
        bundle["models"][target] = {}
        for h in HORIZONS:
            X = make_features(df, h)
            y = df[target].shift(-h)
            ok = X.drop(columns=["blh_target"]).notna().all(axis=1) & y.notna()
            X, y = X[ok], y[ok]
            # stride the origins; "target_time < train_end" keeps targets out of the test period
            tr = (X.index + pd.Timedelta(hours=h) < train_end) & (np.arange(len(X)) % STRIDE == 0)
            te = X.index >= test_start
            Xtr, ytr, Xte, yte = X[tr], y[tr], X[te], y[te]
            log(f"{target} +{h}h: train {len(Xtr)}, test {len(Xte)}")

            res = {"persistence": _metrics(yte, Xte["pm25_lag0"] if target == "pm25" else Xte["pm10_lag0"])}
            if target == "pm25":
                res["same_hour_yesterday"] = _metrics(yte, Xte["pm25_same_hour_prev"])
            nb = [c for c in X.columns if c != "blh_target"]          # Ridge/RF need complete inputs
            ridge = make_pipeline(StandardScaler(), Ridge(alpha=1.0)).fit(Xtr[nb], np.log1p(ytr))
            res["ridge"] = _metrics(yte, _inv(ridge.predict(Xte[nb])))
            rf = RandomForestRegressor(n_estimators=150, max_depth=18, min_samples_leaf=5, max_features=0.5,
                                       n_jobs=-1, random_state=0).fit(Xtr[nb], np.log1p(ytr))
            res["random_forest"] = _metrics(yte, _inv(rf.predict(Xte[nb])))
            hgb = _hgb().fit(Xtr, np.log1p(ytr))
            p_hgb = _inv(hgb.predict(Xte))
            res["gradient_boosting"] = _metrics(yte, p_hgb)

            models = {"ridge": (ridge, nb), "random_forest": (rf, nb), "gradient_boosting": (hgb, list(X.columns))}
            best = min(models, key=lambda m: res[m]["mae"])
            entry = {"best": best, "model": models[best][0], "cols": models[best][1]}

            out = {"n_train": int(len(Xtr)), "n_test": int(len(Xte)), "scores": res, "best": best}
            if target == "pm25":
                # Quantile models in log space, then a split-conformal widening learned on
                # the last CALIB_DAYS of the training period (never on the test period).
                cal = Xtr.index + pd.Timedelta(hours=h) >= train_end - pd.Timedelta(days=CALIB_DAYS)
                lo = _hgb(loss="quantile", quantile=0.1).fit(Xtr[~cal], np.log1p(ytr[~cal]))
                hi = _hgb(loss="quantile", quantile=0.9).fit(Xtr[~cal], np.log1p(ytr[~cal]))
                ylc = np.log1p(ytr[cal])
                score = np.maximum(lo.predict(Xtr[cal]) - ylc, ylc - hi.predict(Xtr[cal]))
                n = len(score)
                margin = float(np.quantile(score, min(1.0, math.ceil((n + 1) * 0.8) / n)))
                entry["margin"] = margin
                plo, phi = _inv(lo.predict(Xte) - margin), _inv(hi.predict(Xte) + margin)
                out["interval_coverage"] = round(float(((yte >= plo) & (yte <= phi)).mean()), 3)
                out["interval_width"] = round(float(np.mean(phi - plo)), 1)
                entry["lo"], entry["hi"] = lo, hi
                # feature importance (permutation, on a test sample, for the best model)
                m, cols = models[best]
                samp = Xte.sample(min(2000, len(Xte)), random_state=0)
                pi = permutation_importance(m, samp[cols], np.log1p(yte.loc[samp.index]), n_repeats=3,
                                            random_state=0, scoring="neg_mean_absolute_error")
                imp = sorted(zip(cols, pi.importances_mean), key=lambda t: -t[1])
                out["importance"] = [{"feature": f, "group": _group(f), "importance": round(float(v), 4)}
                                     for f, v in imp[:15]]
                groups = {}
                for f, v in zip(cols, pi.importances_mean):
                    groups[_group(f)] = groups.get(_group(f), 0) + max(0.0, float(v))
                tot = sum(groups.values()) or 1
                out["importance_groups"] = {g: round(v / tot, 3) for g, v in sorted(groups.items(), key=lambda t: -t[1])}
                # a sample of actual vs predicted for the chart (last 45 days of the test period)
                last = Xte.index >= Xte.index.max() - pd.Timedelta(days=45)
                pick = Xte.index[last][::3]
                pbest = _inv(m.predict(Xte.loc[pick, cols]))
                out["sample"] = [{"t": (ts + pd.Timedelta(hours=h)).isoformat(timespec="minutes"),
                                  "actual": round(float(yte.loc[ts]), 1), "pred": round(float(pv), 1),
                                  "persist": round(float(Xte.loc[ts, "pm25_lag0"]), 1)}
                                 for ts, pv in zip(pick, pbest)]
            bundle["models"][target][h] = entry
            bundle["features"][h] = list(X.columns)
            report["horizons"].setdefault(target, {})[str(h)] = out
    report["data"] = {"rows": int(len(df)), "start": str(df.index.min()), "end": str(df.index.max()),
                      "source": "Open-Meteo: CAMS air quality + ERA5 weather, New Delhi grid cell"}
    report["train_seconds"] = round(time.time() - t0, 1)
    dataset.ML_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, MODEL_FILE, compress=3)
    METRICS_FILE.write_text(json.dumps(report, indent=1))
    return report


_loaded = {}


def load_bundle():
    if not MODEL_FILE.exists():
        return None
    mtime = MODEL_FILE.stat().st_mtime
    if _loaded.get("mtime") != mtime:
        _loaded.update(mtime=mtime, bundle=joblib.load(MODEL_FILE))
    return _loaded["bundle"]


def metrics():
    return json.loads(METRICS_FILE.read_text()) if METRICS_FILE.exists() else None


def forecast(live=None, horizons=HORIZONS):
    """Live forecast. Returns origin, observed history, ML points (with interval),
    hourly CAMS forecast for comparison, and weather at each horizon."""
    bundle = load_bundle()
    if bundle is None:
        return None
    raw = live if live is not None else dataset.recent_and_forecast()
    df = _clean(raw)
    now = pd.Timestamp(datetime.now()).floor("h")
    origin = min(now, df["pm25"].last_valid_index())
    points = []
    for h in horizons:
        X = make_features(df, h)
        if origin not in X.index:
            continue
        x = X.loc[[origin]]
        target_time = origin + pd.Timedelta(hours=h)
        row = {"h": h, "time": target_time.isoformat(timespec="minutes")}
        for target in TARGETS:
            e = bundle["models"][target][h]
            cols = e["cols"]
            if x[cols].isna().any(axis=1).iloc[0]:
                row[target] = None
                continue
            row[target] = round(float(_inv(e["model"].predict(x[cols]))[0]), 1)
            if "lo" in e:
                lo = float(_inv(e["lo"].predict(x) - e["margin"])[0])
                hi = float(_inv(e["hi"].predict(x) + e["margin"])[0])
                row["pm25_lo"], row["pm25_hi"] = round(max(0.0, min(lo, row[target])), 1), round(max(hi, row[target]), 1)
        if row.get("pm25") is not None and row.get("pm10") is not None:
            row["pm10"] = max(row["pm10"], row["pm25"])          # PM10 includes PM2.5
        row["aqi"] = aqi.aqi_from_pm(row.get("pm25"), row.get("pm10"))
        row["category"] = aqi.category(row["aqi"])["name"] if row["aqi"] else None
        wx = df.loc[target_time] if target_time in df.index else None
        if wx is not None:
            row["weather"] = {k: (None if pd.isna(wx[k]) else round(float(wx[k]), 1))
                              for k in ["temp", "rh", "wind", "wind_dir", "precip", "cloud", "pressure"]}
        row["cams_pm25"] = None if target_time not in df.index or pd.isna(df.loc[target_time, "pm25"]) else round(float(df.loc[target_time, "pm25"]), 1)
        points.append(row)
    hist = df.loc[origin - pd.Timedelta(hours=72): origin]
    future = df.loc[origin + pd.Timedelta(hours=1): origin + pd.Timedelta(hours=max(horizons))]
    rnd = lambda v: None if pd.isna(v) else round(float(v), 1)  # noqa: E731
    return {
        "origin": origin.isoformat(timespec="minutes"),
        "trained_at": bundle["trained_at"],
        "history": [{"time": t.isoformat(timespec="minutes"), "pm25": rnd(r.pm25), "pm10": rnd(r.pm10),
                     "wind": rnd(r.wind), "rh": rnd(r.rh), "temp": rnd(r.temp)} for t, r in hist.iterrows()],
        "cams": [{"time": t.isoformat(timespec="minutes"), "pm25": rnd(r.pm25), "pm10": rnd(r.pm10),
                  "wind": rnd(r.wind), "rh": rnd(r.rh), "temp": rnd(r.temp), "precip": rnd(r.precip)}
                 for t, r in future.iterrows()],
        "points": points,
        "labels": {"history": "CAMS analysis (model estimate, not a station measurement)",
                   "points": "AIRPULSE ML forecast (gradient boosting / random forest)",
                   "cams": "CAMS model forecast (for comparison)"},
    }
