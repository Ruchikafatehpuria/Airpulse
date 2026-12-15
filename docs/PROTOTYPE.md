# Full prototype guide

The prototype is built in four levels. Each level works on its own, so you always have something to demo.

| Level | What works | Needs | Time |
|-------|------------|-------|------|
| **0 · Software demo** | Dashboard, real Delhi forecast, alert preview, back-test | A laptop | 5 min |
| **1 · Virtual hardware** | The ESP32 node running in the browser (Wokwi), sending to ThingSpeak | A browser | 15 min |
| **2 · Real phone alerts** | People subscribe on Telegram and get the 8 PM alert; examiners scan a QR code | A Telegram account | 10 min |
| **3 · Physical node** | The real ESP32 + MQ-135 + DHT22 (+ OLED + LED) in an enclosure, live on the dashboard | Parts (≈ ₹1,200-1,400) | 1-2 days (+ 24 h sensor burn-in) |
| **4 · Field test** | Comparison with a CPCB station, plus a pilot with riders, police and teachers | 1 week | Week 4 |

---

## Level 0: software demo

```bash
cd server && ./run.sh
```

Open http://localhost:5050. If you see "403" or "address in use", another app is using the port: set `PORT=5060`
in `server/.env`.

## Level 1: virtual hardware (Wokwi)

1. Go to **https://wokwi.com**, choose *New Project → ESP32*.
2. Replace `sketch.ino` with [`firmware/wokwi/sketch.ino`](../firmware/wokwi/sketch.ino).
3. Open the `diagram.json` tab and replace it with [`firmware/wokwi/diagram.json`](../firmware/wokwi/diagram.json).
4. *Library Manager* (the books icon) → add **DHT sensor library**, **Adafruit SSD1306**, **Adafruit GFX Library**.
5. Press ▶. The OLED shows temperature, humidity, gas level and the level.
6. **Demo moves:**
   * Turn the potentiometer (it stands in for the MQ-135): low = clean (green), high = smog (red / purple).
   * Click the DHT22 to set a cold, humid night, e.g. 10 °C and 95 %.
7. Optional: paste your ThingSpeak *Write API key* into the sketch. Readings then appear on your channel and,
   with the channel ID in `server/.env`, on the dashboard.

*Why a potentiometer?* Wokwi has no MQ-135 model. A potentiometer produces the same kind of 0-3.3 V analog
signal, so the firmware maths is identical.

## Level 2: real phone alerts (Telegram, free)

1. In Telegram, open **@BotFather** → `/newbot` → pick a name (e.g. *AirAlert Delhi*) and a username
   (e.g. `airalert_rnsit_bot`) → copy the token.
2. Add it to `server/.env`: `TELEGRAM_BOT_TOKEN=123456:ABC...`
3. Restart `./run.sh`. The terminal prints `Telegram bot running: https://t.me/<your bot>`.
4. On any phone: open the bot → **Start** → choose *Rider / Traffic police / Teacher / General*. The phone
   immediately gets tomorrow's forecast, and gets the 8 PM alert from then on.
5. Commands: `/tomorrow` (forecast now), `/group` (change group), `/stop` (unsubscribe).
6. On the dashboard, **Send test alert** sends a real message to every subscriber.

**Phone page with QR code:** the dashboard's *Try it on your phone* card shows a QR code. Any phone on the
same Wi-Fi can scan it to open a mobile page with tomorrow's alert and advice for their group. Hand it to the
examiners during the demo.

*College Wi-Fi often blocks phone-to-laptop connections.* If the QR page won't open, turn on your phone's
hotspot and connect the laptop to it.

WhatsApp / SMS: fill in the `TWILIO_*` values in `.env` and add people with `"channel": "whatsapp"` or `"sms"` to
`server/subscribers.json` (the WhatsApp sandbox is free for testing).

## Level 3: physical node

Follow [hardware/WIRING.md](../hardware/WIRING.md). Checklist:

- [ ] Voltage divider on the MQ-135 AO pin (10 k + 20 k). **Never** connect 5 V straight to GPIO34.
- [ ] MQ-135 burn-in: 24-48 h powered before calibrating.
- [ ] R0 calibrated outdoors (`CALIBRATE_MODE 1`), value copied to `config.h`.
- [ ] Wi-Fi (2.4 GHz) and ThingSpeak key set in `config.h`.
- [ ] `SERVER_BASE_URL` set to the laptop's address (shown under the dashboard QR code, without `/m`) so the
      LED/OLED shows **tomorrow's** level.
- [ ] Enclosure: shaded and ventilated, 1.5-3 m high, away from exhausts.
- [ ] The dashboard badge says `node: ThingSpeak (live)` or `node: direct upload (live)`.

## Level 4: field test (Week 4 of the roadmap)

### A. Sensor check against CPCB

1. Find the nearest CPCB station on https://airquality.cpcb.gov.in/ccr/ (for RNSIT Bengaluru, e.g. *BTM Layout* or
   *Jayanagar*. For Delhi, any of the 39 stations).
2. For 7 days, at 08:00, 14:00 and 20:00, record:

| Date | Time | Node temp | CPCB temp | Node RH | CPCB RH | Node gas ppm | CPCB AQI | CPCB PM2.5 |
|------|------|-----------|-----------|---------|---------|--------------|----------|------------|
| | | | | | | | | |

3. Report: the mean temperature and humidity error, and the correlation between the node's gas ppm and CPCB AQI
   (we expect it to move in the same direction, not to give equal numbers).

*Testing outside Delhi?* Set `LATITUDE`, `LONGITUDE` and `LOCATION_NAME` in `.env` for your city, and run
`cli.py backtest`. The rule was tuned on Delhi winter data.

### B. Forecast check

Each evening, write down the 8 PM level. The next day, write down the actual CPCB 24 h AQI. After 2 weeks,
count hits, misses and false alarms, and compare with the dashboard back-test.

### C. User pilot (3 groups × 3-5 people)

Subscribe each person on Telegram for one week, then ask:

1. Did you receive the alert every evening? (yes / sometimes / no)
2. Was the message easy to understand? (1-5)
3. Did you **change anything** because of it? (mask / route / time / cab / leave / nothing)
4. Was the warning right the next morning? (yes / partly / no)
5. English, Hindi or both?
6. What would make you trust it more?

**Success targets (from the pitch):** a 24 h warning (vs 0 today) · 3 user groups · 1 dashboard ·
at least 1 in 2 users reporting an action they took.

---

## Demo-day checklist

- [ ] Laptop charged; `./run.sh` running; dashboard open
- [ ] Phone hotspot ready (in case the college Wi-Fi blocks the QR page)
- [ ] Telegram bot subscribed on 2-3 phones; press *Send test alert* live
- [ ] Physical node powered for 10+ minutes (sensor warm), OR Wokwi tab open
- [ ] Back-test already run (the dashboard runs it automatically on load)
- [ ] Read [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for the 5-minute flow and viva answers
