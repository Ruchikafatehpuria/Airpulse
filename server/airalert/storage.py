"""SQLite storage for node readings, forecasts and sent alerts."""
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,              -- local ISO time
    node_id TEXT,
    temperature REAL,
    humidity REAL,
    gas_raw INTEGER,
    gas_ppm REAL
);
CREATE TABLE IF NOT EXISTS forecasts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    target_date TEXT NOT NULL,
    level TEXT NOT NULL,
    score INTEGER NOT NULL,
    payload TEXT NOT NULL          -- full JSON forecast
);
CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sent_at TEXT NOT NULL,
    target_date TEXT NOT NULL,
    recipient TEXT NOT NULL,
    channel TEXT NOT NULL,
    status TEXT NOT NULL,
    message TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_readings_ts ON readings(ts);
"""


@contextmanager
def connect():
    conn = sqlite3.connect(config.DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        conn.executescript(SCHEMA)
        yield conn
        conn.commit()
    finally:
        conn.close()


def now_iso():
    return datetime.now().replace(microsecond=0).isoformat()


def add_reading(node_id, temperature, humidity, gas_raw, gas_ppm, ts=None):
    with connect() as c:
        c.execute(
            "INSERT INTO readings (ts, node_id, temperature, humidity, gas_raw, gas_ppm) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (ts or now_iso(), node_id, temperature, humidity, gas_raw, gas_ppm),
        )


def recent_readings(limit=288):
    with connect() as c:
        rows = c.execute(
            "SELECT * FROM readings ORDER BY ts DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in reversed(rows)]


def save_forecast(forecast):
    with connect() as c:
        c.execute(
            "INSERT INTO forecasts (created_at, target_date, level, score, payload) "
            "VALUES (?, ?, ?, ?, ?)",
            (now_iso(), forecast["target_date"], forecast["level"],
             forecast["score"], json.dumps(forecast)),
        )


def forecast_history(limit=30):
    with connect() as c:
        rows = c.execute(
            "SELECT created_at, target_date, level, score FROM forecasts "
            "ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in rows]


def log_alert(target_date, recipient, channel, status, message):
    with connect() as c:
        c.execute(
            "INSERT INTO alerts (sent_at, target_date, recipient, channel, status, message) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (now_iso(), target_date, recipient, channel, status, message),
        )


def alerts_sent_for(target_date):
    with connect() as c:
        row = c.execute(
            "SELECT COUNT(*) AS n FROM alerts WHERE target_date = ? AND status LIKE 'sent%'",
            (target_date,),
        ).fetchone()
    return row["n"]


def alert_history(limit=50):
    with connect() as c:
        rows = c.execute(
            "SELECT sent_at, target_date, recipient, channel, status, message FROM alerts "
            "ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in rows]
