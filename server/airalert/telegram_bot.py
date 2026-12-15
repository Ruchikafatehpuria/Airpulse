"""Telegram bot: free, real phone alerts with self sign-up.

Users open the bot and tap Start, then choose their group (rider / traffic police /
teacher / general). They are added to subscribers.json and get the 8 PM alert.

Commands:
  /start     subscribe and choose a group
  /tomorrow  tomorrow's forecast right now
  /group     change group
  /stop      unsubscribe
  /help

Setup: talk to @BotFather on Telegram -> /newbot -> copy the token into
server/.env as TELEGRAM_BOT_TOKEN. The bot runs inside app.py (long polling,
no public URL needed).
"""
import time

import requests

from . import alerts, config

GROUPS = [
    ("rider", "🛵 Delivery rider / commuter"),
    ("police", "👮 Traffic police"),
    ("teacher", "🤰 Teacher / pregnant"),
    ("general", "🏠 General public"),
]
GROUP_NAMES = dict(GROUPS)

WELCOME = (
    "🌫️ *AIRPULSE, Delhi NCR*\n"
    "_Know tomorrow's air, tonight._\n\n"
    "Every evening at {time} I check tomorrow's weather and pollution. If poor air is likely, "
    "I'll send you a warning with advice for your work.\n\n"
    "Which group are you in?"
)
HELP = (
    "/tomorrow - tomorrow's air forecast now\n"
    "/group - change your group\n"
    "/stop - stop alerts\n"
    "/start - subscribe again"
)


def group_keyboard():
    return {"inline_keyboard": [[{"text": label, "callback_data": f"group:{key}"}] for key, label in GROUPS]}


class TelegramBot:
    def __init__(self, token, get_forecast, http=None):
        self.token = token
        self.get_forecast = get_forecast      # callable -> forecast dict
        self.http = http or requests
        self.offset = None
        self.username = None

    # --- Telegram API ---
    def api(self, method, **params):
        r = self.http.post(f"https://api.telegram.org/bot{self.token}/{method}", json=params, timeout=40)
        r.raise_for_status()
        return r.json().get("result")

    def send(self, chat_id, text, keyboard=None, markdown=False):
        params = {"chat_id": chat_id, "text": text}
        if keyboard:
            params["reply_markup"] = keyboard
        if markdown:
            params["parse_mode"] = "Markdown"
        self.api("sendMessage", **params)

    # --- Logic (kept separate from the network so it can be tested) ---
    def handle(self, update):
        if "callback_query" in update:
            cq = update["callback_query"]
            chat_id = cq["message"]["chat"]["id"]
            name = cq["from"].get("first_name", "friend")
            data = cq.get("data", "")
            try:
                self.api("answerCallbackQuery", callback_query_id=cq["id"])
            except Exception:
                pass
            if data.startswith("group:") and data[6:] in GROUP_NAMES:
                group = data[6:]
                alerts.upsert_subscriber("telegram", chat_id, name, group)
                self.send(chat_id, f"✅ Subscribed as *{GROUP_NAMES[group]}*.\n"
                                   f"You'll get alerts at {config.ALERT_HOUR:02d}:{config.ALERT_MINUTE:02d} "
                                   f"when poor air is likely.\n\nHere is tomorrow's forecast:", markdown=True)
                self.send_forecast(chat_id, group, name)
            return

        msg = update.get("message") or {}
        text = (msg.get("text") or "").strip().lower()
        if not text:
            return
        chat_id = msg["chat"]["id"]
        name = msg.get("from", {}).get("first_name", "friend")
        cmd = text.split()[0].split("@")[0]

        if cmd in ("/start", "/group"):
            self.send(chat_id, WELCOME.format(time=f"{config.ALERT_HOUR:02d}:{config.ALERT_MINUTE:02d}"),
                      keyboard=group_keyboard(), markdown=True)
        elif cmd in ("/tomorrow", "/forecast", "kal", "tomorrow"):
            sub = alerts.find_subscriber("telegram", chat_id)
            self.send_forecast(chat_id, sub["group"] if sub else "general", name)
        elif cmd == "/stop":
            removed = alerts.remove_subscriber("telegram", chat_id)
            self.send(chat_id, "🔕 You won't get alerts any more. Send /start to subscribe again."
                      if removed else "You were not subscribed. Send /start to subscribe.")
        else:
            self.send(chat_id, HELP)

    def send_forecast(self, chat_id, group, name=None):
        try:
            fc = self.get_forecast()
        except Exception as exc:
            self.send(chat_id, f"Sorry, I couldn't get the forecast right now ({exc}).")
            return
        self.send(chat_id, alerts.compose(fc, group, name))

    # --- Long-polling loop ---
    def run(self):
        try:
            me = self.api("getMe")
            self.username = me.get("username")
            print(f"Telegram bot running: https://t.me/{self.username}")
        except Exception as exc:
            print(f"Telegram bot disabled: {exc}")
            return
        while True:
            try:
                params = {"timeout": 30}
                if self.offset:
                    params["offset"] = self.offset
                for upd in self.api("getUpdates", **params) or []:
                    self.offset = upd["update_id"] + 1
                    try:
                        self.handle(upd)
                    except Exception as exc:
                        print(f"Telegram: error handling update: {exc}")
            except Exception as exc:
                print(f"Telegram: polling error ({exc}), retrying in 10 s")
                time.sleep(10)
