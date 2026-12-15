"""Historical dataset for the ML forecaster and the analytics lab.

Sources (both free, no key):
* Open-Meteo Air Quality API: CAMS global atmospheric composition, hourly,
  from Aug 2022. PM2.5, PM10, NO2, SO2, CO, O3 in µg/m³.
  IMPORTANT: these are model (reanalysis/analysis) values on a ~45 km grid,
  not measurements from CPCB ground stations.
* Open-Meteo Historical Weather API: ERA5 reanalysis, hourly.

Saved to data/ml/history.csv so training is reproducible offline.
"""
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
import requests

from . import config

ML_DIR = config.DATA_DIR / "ml"
HISTORY_CSV = ML_DIR / "history.csv"

AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"

POLLUTANTS = {"pm2_5": "pm25", "pm10": "pm10", "nitrogen_dioxide": "no2",
              "sulphur_dioxide": "so2", "carbon_monoxide": "co", "ozone": "o3"}
WEATHER = {"temperature_2m": "temp", "relative_humidity_2m": "rh", "wind_speed_10m": "wind",
           "wind_direction_10m": "wind_dir", "surface_pressure": "pressure", "precipitation": "precip",
           "cloud_cover": "cloud", "boundary_layer_height": "blh"}
START = date(2022, 8, 5)


def _frame(hourly, rename):
    df = pd.DataFrame({"time": pd.to_datetime(hourly["time"])})
    for src, dst in rename.items():
        df[dst] = pd.to_numeric(pd.Series(hourly.get(src, [None] * len(df))), errors="coerce")
    return df.set_index("time")


def download(lat=None, lon=None, start=START, end=None):
    lat = config.LATITUDE if lat is None else lat
    lon = config.LONGITUDE if lon is None else lon
    end = end or date.today() - timedelta(days=6)        # ERA5 lags about 5 days
    common = {"latitude": lat, "longitude": lon, "timezone": config.TIMEZONE,
              "start_date": start.isoformat(), "end_date": end.isoformat()}
    air = requests.get(AIR_URL, params=dict(common, hourly=",".join(POLLUTANTS)), timeout=120)
    air.raise_for_status()
    wx = requests.get(ARCHIVE_URL, params=dict(common, hourly=",".join(WEATHER)), timeout=120)
    wx.raise_for_status()
    df = _frame(air.json()["hourly"], POLLUTANTS).join(_frame(wx.json()["hourly"], WEATHER), how="inner")
    return df


def build(force=False):
    if HISTORY_CSV.exists() and not force:
        return load()
    ML_DIR.mkdir(parents=True, exist_ok=True)
    df = download()
    df.to_csv(HISTORY_CSV)
    return df


def load():
    return pd.read_csv(HISTORY_CSV, parse_dates=["time"], index_col="time")


def recent_and_forecast(past_days=4, forecast_days=4):
    """Live inputs for the ML model: the last few days and the weather forecast,
    in the same columns as the history. Also returns the CAMS PM forecast so
    the site can show it next to our model."""
    common = {"latitude": config.LATITUDE, "longitude": config.LONGITUDE, "timezone": config.TIMEZONE,
              "past_days": past_days, "forecast_days": forecast_days}
    from .sources import _get_json  # 15-minute cache
    air = _get_json(AIR_URL, dict(common, hourly=",".join(POLLUTANTS)))["hourly"]
    wx = _get_json(FORECAST_URL, dict(common, hourly=",".join(WEATHER)))["hourly"]
    return _frame(air, POLLUTANTS).join(_frame(wx, WEATHER), how="outer")
