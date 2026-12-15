"""Central configuration, read from environment variables / a .env file.

Every value has a safe default so the project runs in DEMO mode with zero setup.
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)


def _load_dotenv(path):
    """Tiny .env loader (avoids an extra dependency)."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv(BASE_DIR / ".env")


def _get(name, default=""):
    return os.environ.get(name, default)


def _float(name, default):
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return float(default)


def _int(name, default):
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return int(default)


# --- Location (default: Delhi, near ITO / central Delhi) -------------------
LOCATION_NAME = _get("LOCATION_NAME", "New Delhi")
LATITUDE = _float("LATITUDE", 28.6139)
LONGITUDE = _float("LONGITUDE", 77.2090)
TIMEZONE = _get("TIMEZONE", "Asia/Kolkata")

# --- ThingSpeak (sensor node cloud) -----------------------------------------
# OpenWeather (free key from openweathermap.org): live weather, all pollutants,
# a second forecast to cross-check, and a backup if Open-Meteo is down.
OPENWEATHER_API_KEY = _get("OPENWEATHER_API_KEY")
# OpenAQ (free key from explore.openaq.org): real ground-station readings, incl. CPCB, for the map.
OPENAQ_API_KEY = _get("OPENAQ_API_KEY")

THINGSPEAK_CHANNEL_ID = _get("THINGSPEAK_CHANNEL_ID")
THINGSPEAK_READ_KEY = _get("THINGSPEAK_READ_KEY")
THINGSPEAK_WRITE_KEY = _get("THINGSPEAK_WRITE_KEY")  # used by simulate_node.py

# --- Node -> server direct upload (optional, works without ThingSpeak) -------
NODE_API_TOKEN = _get("NODE_API_TOKEN", "change-me")

# --- Alerts ------------------------------------------------------------------
ALERT_HOUR = _int("ALERT_HOUR", 20)          # 8 PM local time
ALERT_MINUTE = _int("ALERT_MINUTE", 0)
ALERT_MIN_LEVEL = _get("ALERT_MIN_LEVEL", "POOR")  # send only if level >= this
ENABLE_SCHEDULER = _get("ENABLE_SCHEDULER", "1") == "1"

TWILIO_ACCOUNT_SID = _get("TWILIO_ACCOUNT_SID")
TWILIO_AUTH_TOKEN = _get("TWILIO_AUTH_TOKEN")
TWILIO_SMS_FROM = _get("TWILIO_SMS_FROM")              # e.g. +15551234567
TWILIO_WHATSAPP_FROM = _get("TWILIO_WHATSAPP_FROM")    # e.g. whatsapp:+14155238886

TELEGRAM_BOT_TOKEN = _get("TELEGRAM_BOT_TOKEN")

# Email (free with a Gmail "app password": myaccount.google.com/apppasswords)
SMTP_HOST = _get("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = _int("SMTP_PORT", 587)
SMTP_USER = _get("SMTP_USER")
SMTP_PASSWORD = _get("SMTP_PASSWORD")
SMTP_FROM = _get("SMTP_FROM") or SMTP_USER

# Website admin page (/admin)
ADMIN_PASSWORD = _get("ADMIN_PASSWORD", "airalert-admin")
SECRET_KEY = _get("SECRET_KEY")

# Public address of the website (e.g. https://airalert-p46.onrender.com), used for
# the "settings / stop" link inside alerts. Leave empty when running only on a laptop.
PUBLIC_URL = _get("PUBLIC_URL")

# Data relay: a GitHub Actions job (.github/workflows/data-relay.yml) saves fresh Open-Meteo answers
# every 30 minutes. When Open-Meteo refuses this server (shared hosting addresses hit its daily
# limit), the same answer is read from here instead. Set RELAY_URL to "off" to disable.
RELAY_URL = _get("RELAY_URL", "https://raw.githubusercontent.com/Ruchikafatehpuria/Airpulse/relay/openmeteo.json")

# --- Dashboard ---------------------------------------------------------------
PORT = _int("PORT", 5050)
DEMO_MODE = _get("DEMO_MODE", "auto")  # auto | 1 | 0

# Where data is kept. On a host with a persistent disk, point STORAGE_DIR at it.
STORAGE_DIR = Path(_get("STORAGE_DIR")) if _get("STORAGE_DIR") else None
if STORAGE_DIR:
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR = STORAGE_DIR
SUBSCRIBERS_FILE = (STORAGE_DIR or BASE_DIR) / "subscribers.json"
TEAM_FILE = (STORAGE_DIR or BASE_DIR) / "team.json"
DB_PATH = DATA_DIR / "airalert.db"


def demo_mode():
    """DEMO mode simulates the sensor node when no ThingSpeak channel is set."""
    if DEMO_MODE == "1":
        return True
    if DEMO_MODE == "0":
        return False
    return not THINGSPEAK_CHANNEL_ID


def channels_ready():
    """Which alert channels are configured on this server."""
    twilio = bool(TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN)
    return {
        "email": bool(SMTP_USER and SMTP_PASSWORD),
        "whatsapp": twilio and bool(TWILIO_WHATSAPP_FROM),
        "sms": twilio and bool(TWILIO_SMS_FROM),
        "telegram": bool(TELEGRAM_BOT_TOKEN),
    }
