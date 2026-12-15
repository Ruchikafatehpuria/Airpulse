"""Telegram bot sign-up flow, with a fake Telegram API (no network)."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402

from airalert import config, predictor  # noqa: E402
from airalert.telegram_bot import TelegramBot  # noqa: E402

SMOGGY = dict(target_date="2025-11-12", wind_kmh=2.0, night_min_temp=11.0, morning_rh=93,
              night_blh=30, today_aqi=425, model_aqi=380, node_trend_pct=15, smog_season=True)


class FakeHTTP:
    def __init__(self):
        self.calls = []

    def post(self, url, json=None, timeout=None):
        self.calls.append((url.rsplit("/", 1)[-1], json))

        class R:
            def raise_for_status(self):
                pass

            def json(self):
                return {"result": True}
        return R()

    def sent_texts(self):
        return [p["text"] for m, p in self.calls if m == "sendMessage"]


@pytest.fixture
def bot(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "SUBSCRIBERS_FILE", tmp_path / "subscribers.json")
    http = FakeHTTP()
    fc = predictor.predict(SMOGGY)
    return TelegramBot("TOKEN", lambda: fc, http=http), http, tmp_path / "subscribers.json"


def msg(text, chat=111, name="Arjun"):
    return {"message": {"text": text, "chat": {"id": chat}, "from": {"first_name": name}}}


def tap(group, chat=111, name="Arjun"):
    return {"callback_query": {"id": "cb1", "data": f"group:{group}",
                               "message": {"chat": {"id": chat}}, "from": {"first_name": name}}}


def test_start_shows_group_buttons(bot):
    b, http, _ = bot
    b.handle(msg("/start"))
    method, payload = http.calls[-1]
    assert method == "sendMessage"
    keys = [row[0]["callback_data"] for row in payload["reply_markup"]["inline_keyboard"]]
    assert keys == ["group:rider", "group:police", "group:teacher", "group:general"]


def test_choosing_group_subscribes_and_sends_forecast(bot):
    b, http, subs_file = bot
    b.handle(tap("rider"))
    subs = json.loads(subs_file.read_text())
    want = {"name": "Arjun", "group": "rider", "channel": "telegram", "to": "111"}
    assert any(want.items() <= s.items() for s in subs)
    texts = http.sent_texts()
    assert "Subscribed" in texts[0]
    assert "N95 mask on the bike" in texts[1]       # rider-specific advice


def test_changing_group_does_not_duplicate(bot):
    b, _, subs_file = bot
    b.handle(tap("rider"))
    b.handle(tap("police"))
    tg = [s for s in json.loads(subs_file.read_text()) if s["channel"] == "telegram"]
    assert len(tg) == 1 and tg[0]["group"] == "police"


def test_tomorrow_uses_saved_group(bot):
    b, http, _ = bot
    b.handle(tap("teacher", chat=222, name="Priya"))
    b.handle(msg("/tomorrow", chat=222, name="Priya"))
    assert "closed cab" in http.sent_texts()[-1]


def test_stop_unsubscribes(bot):
    b, http, subs_file = bot
    b.handle(tap("police", chat=333))
    b.handle(msg("/stop", chat=333))
    assert not any(s["to"] == "333" for s in json.loads(subs_file.read_text()))
    assert "won't get alerts" in http.sent_texts()[-1]


def test_unknown_text_gets_help(bot):
    b, http, _ = bot
    b.handle(msg("hello"))
    assert "/tomorrow" in http.sent_texts()[-1]
