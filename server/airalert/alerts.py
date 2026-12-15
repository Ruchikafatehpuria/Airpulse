"""8 PM alerts: plain-language messages, tailored to each user group.

Channels (use whichever you have; all are optional):
  * console   - prints the message (default, always works, good for demos)
  * sms       - Twilio SMS
  * whatsapp  - Twilio WhatsApp (sandbox is free for testing)
  * telegram  - Telegram bot (free, easiest for a student project)
"""
import json
import re
import secrets
import smtplib
import threading
from email.message import EmailMessage

import requests

from . import config, predictor, storage

# Advice for the three clusters from our research (deck slide 6 / 13)
GROUP_ADVICE = {
    "rider": [
        "Wear an N95 mask on the bike, not a cloth mask.",
        "Avoid 6-10 AM if you can; air is usually worst in the early morning.",
        "Take short breaks indoors and drink water.",
    ],
    "police": [
        "Ask for N95 masks before your shift.",
        "Ask the department for shorter or rotated duty at busy junctions.",
        "Use a booth or vehicle with the windows closed during breaks.",
    ],
    "teacher": [
        "Book a closed cab instead of an open auto.",
        "Ask for indoor duty; request that assembly and sports move indoors.",
        "If you are pregnant, consider asking for leave and keep your doctor informed.",
    ],
    "general": [
        "Keep windows closed in the morning.",
        "Wear an N95 mask outdoors.",
        "Postpone morning walks and outdoor exercise.",
    ],
}

HINDI_HEADLINE = {
    "SEVERE": "कल हवा बहुत खराब रहने की संभावना है।",
    "POOR": "कल हवा खराब रहने की संभावना है।",
    "MODERATE": "कल हवा मध्यम रह सकती है।",
    "GOOD": "कल हवा ठीक रहने की संभावना है।",
}


_sub_lock = threading.Lock()
DEMO_SUBSCRIBER = {"name": "Demo user", "group": "general", "channel": "console", "to": "console"}


def load_subscribers():
    if not config.SUBSCRIBERS_FILE.exists():
        return [DEMO_SUBSCRIBER]
    return json.loads(config.SUBSCRIBERS_FILE.read_text(encoding="utf-8"))


def _save_subscribers(subs):
    tmp = config.SUBSCRIBERS_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(subs, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(config.SUBSCRIBERS_FILE)


MIN_LEVELS = ("MODERATE", "POOR", "SEVERE")


def upsert_subscriber(channel, to, name, group, min_level=None):
    """Add a subscriber, or update them if already subscribed. Returns True if new.
    Every subscriber gets a private token for their settings page (/me/<token>)."""
    with _sub_lock:
        subs = load_subscribers() if config.SUBSCRIBERS_FILE.exists() else [DEMO_SUBSCRIBER]
        for s in subs:
            if s.get("channel") == channel and str(s.get("to")) == str(to):
                s.update(group=group, name=name, paused=False)
                if min_level in MIN_LEVELS:
                    s["min_level"] = min_level
                new = False
                break
        else:
            subs.append({"name": name, "group": group, "channel": channel, "to": str(to),
                         "min_level": min_level if min_level in MIN_LEVELS else config.ALERT_MIN_LEVEL,
                         "paused": False, "joined": storage.now_iso()})
            new = True
        for s in subs:
            if s.get("channel") != "console" and not s.get("token"):
                s["token"] = secrets.token_urlsafe(12)
        _save_subscribers(subs)
        return new


def find_by_token(token):
    if not token or not config.SUBSCRIBERS_FILE.exists():
        return None
    return next((s for s in load_subscribers() if secrets.compare_digest(str(s.get("token", "")), str(token))), None)


def update_by_token(token, group=None, min_level=None, paused=None):
    with _sub_lock:
        subs = load_subscribers()
        for s in subs:
            if s.get("token") and secrets.compare_digest(str(s["token"]), str(token)):
                if group:
                    s["group"] = group
                if min_level in MIN_LEVELS:
                    s["min_level"] = min_level
                if paused is not None:
                    s["paused"] = bool(paused)
                _save_subscribers(subs)
                return s
        return None


def remove_by_token(token):
    with _sub_lock:
        subs = load_subscribers()
        kept = [s for s in subs if not (s.get("token") and secrets.compare_digest(str(s["token"]), str(token)))]
        _save_subscribers(kept)
        return len(kept) < len(subs)


def wants_alert(sub, level):
    """Does this subscriber want an alert at this level?"""
    if sub.get("paused"):
        return False
    return predictor.is_at_least(level, sub.get("min_level") or config.ALERT_MIN_LEVEL)


def settings_link(sub):
    if config.PUBLIC_URL and sub.get("token"):
        return f"{config.PUBLIC_URL.rstrip('/')}/me/{sub['token']}"
    return None


def remove_subscriber_any(to):
    """Unsubscribe a contact from every channel (used by the website form)."""
    with _sub_lock:
        if not config.SUBSCRIBERS_FILE.exists():
            return 0
        subs = load_subscribers()
        kept = [s for s in subs if str(s.get("to")) != str(to)]
        _save_subscribers(kept)
        return len(subs) - len(kept)


def remove_subscriber(channel, to):
    with _sub_lock:
        if not config.SUBSCRIBERS_FILE.exists():
            return False
        subs = load_subscribers()
        kept = [s for s in subs if not (s.get("channel") == channel and str(s.get("to")) == str(to))]
        _save_subscribers(kept)
        return len(kept) < len(subs)


def find_subscriber(channel, to):
    return next((s for s in load_subscribers()
                 if s.get("channel") == channel and str(s.get("to")) == str(to)), None)


def compose(forecast, group="general", name=None, link=None):
    lv = forecast["level"]
    icon = {"SEVERE": "🟣", "POOR": "🔴", "MODERATE": "🟠", "GOOD": "🟢"}[lv]
    top = sorted([r for r in forecast["reasons"] if r["points"]],
                 key=lambda r: -r["points"])[:3]
    why = ", ".join(r["factor"].lower() for r in top) or "normal conditions"
    lines = [
        f"{icon} AIRPULSE {config.LOCATION_NAME}: {forecast['headline']} ({forecast['target_date']}).",
        HINDI_HEADLINE[lv],
    ]
    if forecast.get("expected_aqi"):
        lines.append(f"Expected AQI about {forecast['expected_aqi']} ({forecast['expected_category']}).")
    lines.append(f"Why: {why}.")
    if predictor.is_at_least(lv, "MODERATE"):
        lines.append("What to do:")
        lines += [f"• {tip}" for tip in GROUP_ADVICE.get(group, GROUP_ADVICE["general"])]
    bh = forecast.get("best_hours")
    if bh and predictor.is_at_least(lv, "MODERATE"):
        lines.append(f"Best time outside: {bh['best']['from']}–{bh['best']['to']}. Avoid {bh['worst']['from']}–{bh['worst']['to']}.")
    greeting = f"Hi {name}, " if name else ""
    tail = "\n— Know tomorrow's air, tonight."
    if link:
        tail += f"\nSettings / stop: {link}"
    return greeting + "\n".join(lines) + tail


def _twilio(to, body, whatsapp=False):
    if not (config.TWILIO_ACCOUNT_SID and config.TWILIO_AUTH_TOKEN):
        raise RuntimeError("Twilio not configured")
    sender = config.TWILIO_WHATSAPP_FROM if whatsapp else config.TWILIO_SMS_FROM
    if whatsapp and not to.startswith("whatsapp:"):
        to = "whatsapp:" + to
    url = f"https://api.twilio.com/2010-04-01/Accounts/{config.TWILIO_ACCOUNT_SID}/Messages.json"
    r = requests.post(url, data={"From": sender, "To": to, "Body": body},
                      auth=(config.TWILIO_ACCOUNT_SID, config.TWILIO_AUTH_TOKEN), timeout=20)
    r.raise_for_status()


def _telegram(chat_id, body):
    if not config.TELEGRAM_BOT_TOKEN:
        raise RuntimeError("Telegram not configured")
    url = f"https://api.telegram.org/bot{config.TELEGRAM_BOT_TOKEN}/sendMessage"
    r = requests.post(url, data={"chat_id": chat_id, "text": body}, timeout=20)
    r.raise_for_status()


def _email(to, body):
    if not (config.SMTP_USER and config.SMTP_PASSWORD):
        raise RuntimeError("Email not configured")
    msg = EmailMessage()
    msg["Subject"] = body.splitlines()[0].lstrip("🟢🟠🔴🟣 ").strip()
    msg["From"] = config.SMTP_FROM
    msg["To"] = to
    msg.set_content(body + "\n\nTo stop these alerts, use the 'Stop alerts' form on the AIRPULSE website.")
    with smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=20) as smtp:
        smtp.starttls()
        smtp.login(config.SMTP_USER, config.SMTP_PASSWORD)
        smtp.send_message(msg)


PHONE_RE = re.compile(r"^\+[1-9]\d{9,14}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def normalise_contact(channel, to):
    """Clean and validate a contact. Returns (value, error)."""
    to = (to or "").strip()
    if channel == "email":
        to = to.lower()
        return (to, None) if EMAIL_RE.match(to) else (None, "Please enter a valid email address.")
    if channel in ("sms", "whatsapp"):
        digits = re.sub(r"[\s\-()]", "", to)
        if re.fullmatch(r"\d{10}", digits):          # Indian mobile without code
            digits = "+91" + digits
        elif re.fullmatch(r"0\d{10}", digits):
            digits = "+91" + digits[1:]
        elif re.fullmatch(r"91\d{10}", digits):
            digits = "+" + digits
        return (digits, None) if PHONE_RE.match(digits) else (None, "Please enter a 10-digit mobile number (or +country code).")
    return (None, "Unknown channel.")


def send(sub, body):
    channel = sub.get("channel", "console")
    if channel == "email":
        _email(sub["to"], body)
    elif channel == "sms":
        _twilio(sub["to"], body)
    elif channel == "whatsapp":
        _twilio(sub["to"], body, whatsapp=True)
    elif channel == "telegram":
        _telegram(sub["to"], body)
    else:
        print("\n" + "=" * 60 + f"\nTO: {sub.get('name')} ({sub.get('group')})\n{body}\n" + "=" * 60)


def send_alerts(forecast, force=False):
    """Send to every subscriber whose chosen level is reached (each picks Moderate,
    Poor or Severe; paused people are skipped). force=True sends a test to everyone.
    Each date is sent only once."""
    if not force and storage.alerts_sent_for(forecast["target_date"]):
        return {"sent": 0, "skipped": "already sent for this date"}
    results = []
    for sub in load_subscribers():
        if not force and not wants_alert(sub, forecast["level"]):
            continue
        body = compose(forecast, sub.get("group", "general"), sub.get("name"), settings_link(sub))
        try:
            send(sub, body)
            status = "sent" if not force else "sent (test)"
        except Exception as exc:  # keep going for other subscribers
            status = f"failed: {exc}"
        storage.log_alert(forecast["target_date"], sub.get("name", sub.get("to")),
                          sub.get("channel", "console"), status, body)
        results.append({"to": sub.get("name"), "channel": sub.get("channel"), "status": status})
    if not results:
        return {"sent": 0, "skipped": f"level {forecast['level']}: nobody asked for alerts at this level"}
    return {"sent": sum(r["status"].startswith("sent") for r in results), "results": results}
