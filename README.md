# AIRPULSE: Air Pollution–Weather Coupled Forecasting System · Delhi NCR

> **See the air. Predict the future.**
> Live air quality and weather for 12 NCR locations, a machine-learning forecast of PM2.5 and PM10
> 6 to 72 hours ahead with honest uncertainty, a four-year weather–pollution analytics lab, and an
> 8 PM *"poor air likely tomorrow"* alert by WhatsApp, SMS, email or Telegram.

*Rapid Prototyping for Engineering · P46 · Disaster Management*

---

## The problem (from our research)

* **0 hours** of advance warning: AQI apps show *today's* pollution, weather apps show temperature, and
  nobody links the two into a warning for *tomorrow*.
* Delhi's annual PM2.5 is **82.2 µg/m³**, 16× the WHO guideline. **1 in 9 deaths** in Delhi is linked to PM2.5.
* **Weather traps the smog**: cold nights, calm wind and a shallow mixing layer (temperature inversion)
  hold smoke near the ground, worst on Nov–Dec mornings.
* Our users: **Arjun** (delivery rider, 8–10 h on a bike), **Suresh** (traffic police at a junction),
  **Priya** (pregnant school teacher with outdoor assembly duty).

## What we built

| Part | What it does | Where |
|------|--------------|-------|
| **1 SENSE**: Campus Air Node | ESP32 + MQ-135 + DHT22 sends temperature, humidity and gas level to ThingSpeak every minute; an RGB LED shows *tomorrow's* air | `firmware/`, `hardware/` |
| **2 COMBINE**: data engine | Adds free Open-Meteo weather (wind, temperature, humidity, **mixing height**) and CAMS air-quality forecasts, converted to the **Indian CPCB AQI** | `server/airalert/sources.py`, `aqi.py` |
| **3 PREDICT**: warning rule | A transparent points system: calm + cold + humid + low mixing layer + high AQI today = *"poor air likely tomorrow"*; a windy night takes points away | `server/airalert/predictor.py` |
| **4 ALERT**: 8 PM message | Plain English + Hindi, with advice tailored to each user group, sent by WhatsApp, SMS, Telegram or console | `server/airalert/alerts.py` |
| **Dashboard** | Live risk card, "why" breakdown, weather and pollution charts, node data, alert preview, back-test | `server/templates/`, `server/static/` |
| **Proof** | Back-tests the rule against real past Delhi data | `server/airalert/backtest.py` |
| **Telegram bot** | Free real phone alerts: users tap Start, pick their group, and get the 8 PM alert. `/tomorrow`, `/stop` | `server/airalert/telegram_bot.py` |
| **Phone page + QR** | Scan the QR on the dashboard to see tomorrow's alert on any phone | `server/templates/mobile.html` |
| **Plan ahead** | A 3-day outlook with a confidence label, and the cleanest and dirtiest 3 hours tomorrow (also in the alert text) | `server/airalert/planner.py` |
| **My alerts** | Each subscriber gets a private settings link (`/me/<token>`) to change their group, pick Moderate, Poor or Severe as the alert level, pause, or delete their details | `server/templates/me.html` |
| **Installable app** | Install the site on a phone home screen; the last forecast still opens offline. Dark mode follows the phone setting. Share on WhatsApp and Copy buttons | `server/static/sw.js`, `manifest.webmanifest` |
| **Virtual node** | The whole ESP32 circuit (DHT22, sensor, OLED, RGB LED) running in the browser on Wokwi | `firmware/wokwi/` |

```
 ESP32 node ──► ThingSpeak ──┐
 (MQ-135, DHT22)             │
                             ▼
 Open-Meteo weather ──► AIRPULSE server ──► rule ──► 8 PM WhatsApp / SMS / Telegram
 CAMS air quality  ──►  (Flask, Python)        └───► Dashboard + LED "Tomorrow's Air" light
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). **Step-by-step prototype build (virtual → phone → physical → field test): [docs/PROTOTYPE.md](docs/PROTOTYPE.md).**

---

## Quick start (5 minutes, no hardware needed)

```bash
cd server
./run.sh                 # Windows: run.bat
```

The first run installs Python packages, builds the website (needs **Node.js 20+**) and trains the
forecast models on about 38,000 hourly records (about 2 minutes, needs internet). Then open **http://localhost:5050**:

| Page | What it does |
|------|--------------|
| `/` Home | Live AQI and weather, NCR mini-map, the weather–pollution story, the 72-hour forecast, live insights |
| `/dashboard` Live Dashboard | AQI + PM2.5, PM10, NO₂, SO₂, CO, O₃ and 8 weather variables for any of 12 locations; 5-day charts; relationship plots; insight engine |
| `/map` NCR Map | Leaflet map: 12 locations, intensity and wind layers, search any locality, click anywhere for a point estimate, compare, CSV |
| `/forecast` AI Forecast | ML forecast at 6/12/24/48/72 h for PM2.5 and PM10 with 80% ranges, next to the CAMS forecast |
| `/analytics` Analytics Lab | 10+ charts on four years of data: correlation matrix, trends, scatter plots, rain, mixing height, hourly and weekly patterns, model comparison, feature importance; season and date filters |
| `/model` Model | Test-period MAE/RMSE/R² for every model and baseline, actual-vs-predicted, interval coverage, limitations |
| `/health` Health | CPCB AQI categories, health statements and group-specific precautions |
| `/about` About | Method, data sources, research from the pitch deck, hardware, team |
| `/alerts` | Sign up for the 8 PM alert, preview tomorrow's message, stop alerts |
| `/report` | Printable report (Save as PDF) |
| `/m`, `/admin` | Phone view; password-protected admin |

**Data honesty.** Air-quality values are **model estimates** from the Copernicus CAMS global model (about 40 km
resolution), labelled as such everywhere; nearby places often share a value. Real CPCB station readings appear
only if you add a free `OPENAQ_API_KEY`; nothing is invented. The ML model is trained with a chronological
train/test split (test from 2025-10-01, 72-hour gap) and compared with persistence baselines; see `/model`.

**Frontend development:** `cd web && npm install && npm run dev` (http://localhost:5173, proxies the API to
port 5050). `npm run build` writes the production site to `server/web_dist`, which Flask serves.

**Hero video:** `web/public/videos/hero-1080.mp4` (desktop), `hero-720.mp4` (slow connections) and
`hero-portrait.mp4` (phones) are a 24 s graded edit of six real, freely licensed clips from Wikimedia Commons
(credits: `web/public/videos/CREDITS.md` and the About page). Originals are kept in `web/footage/originals/`
(not deployed); rebuild with `web/scripts/build-hero-real.sh`.

**Retrain the models:** `cd server && .venv/bin/python cli.py train --refresh` (downloads fresh history first).

With no ThingSpeak channel set, it runs in **DEMO mode**: real Delhi weather and pollution, plus a simulated
sensor node. Default admin password: `airalert-admin` (change `ADMIN_PASSWORD` in `.env`).

**Put it online:** see [DEPLOY.md](DEPLOY.md) (free on Render, or a 2-minute tunnel from your laptop).

Command-line tools:

```bash
cd server
.venv/bin/python cli.py forecast            # tomorrow's forecast with every reason
.venv/bin/python cli.py preview teacher     # the 8 PM message Priya would get
.venv/bin/python cli.py alert --force       # send a test alert to everyone subscribed
.venv/bin/python cli.py backtest --days 60  # how well does the rule work?
.venv/bin/python cli.py train               # (re)train the ML forecast models
.venv/bin/python -m pytest -q tests         # 83 offline tests
```

## Going live

1. **Build the node**: see [hardware/WIRING.md](hardware/WIRING.md) (parts cost ≈ ₹1,200).
2. **Configure**: `cp server/.env.example server/.env`, then fill in the ThingSpeak channel ID and read key.
3. **Subscribers**: people sign up themselves on the website's **Get alerts** page (or on Telegram).
   You can also copy `server/subscribers.example.json` to `server/subscribers.json` and add people by hand.
   Each person has a `group` (`rider` / `police` / `teacher` / `general`) and a `channel`:
   * `telegram`: free and easiest. Create a bot with @BotFather and put `TELEGRAM_BOT_TOKEN` in `.env`. People then
     **subscribe themselves**: they open the bot, tap Start and pick a group, with no manual editing.
   * `email`: free with a Gmail address and an [App Password](https://myaccount.google.com/apppasswords):
     set `SMTP_USER` and `SMTP_PASSWORD`.
   * `whatsapp` / `sms`: [Twilio](https://www.twilio.com) (the WhatsApp sandbox is free for testing).
   * `console`: just prints the message (for demos).
4. Keep `./run.sh` running. Every day at **20:00** it makes a fresh forecast and sends alerts if the level is at
   least `ALERT_MIN_LEVEL` (default `POOR`). Each date is sent only once.
5. Optional: set `SERVER_BASE_URL` in the firmware so the node also posts straight to the server, and its LED
   shows tomorrow's level.

No hardware yet? `python simulate_node.py --thingspeak` (or `--server`) acts as the node.

---

## The warning rule

Every night the rule looks at **tonight 22:00 to tomorrow 09:00**, when smog gets trapped:

| Factor | Condition → points | Why |
|--------|--------------------|-----|
| Wind tonight (mean) | ≤ 3 km/h **+3** · ≤ 4.5 **+2** · ≤ 5.5 **+1** · ≥ 6 **−2** · ≥ 8 **−3** | Calm air can't carry smoke away; a breeze flushes it |
| Cold night (min temp) | ≤ 12 °C **+2** · ≤ 16 °C **+1** | Cold nights create inversions |
| Foggy morning (max RH) | > 90 % **+1** | Fog + smog; particles absorb water and grow |
| Mixing layer (mean height) | < 50 m **+2** · < 100 m **+1** · > 200 m **−1** | The "lid" over the city |
| AQI today | > 300 **+4** · > 200 **+3** · > 150 **+2** · > 100 **+1** | Bad air persists |
| CAMS model forecast for tomorrow | > 300 **+3** · > 200 **+2** · > 150 **+1** | A second opinion from a physics model |
| Our sensor rising | gas level up > 10 % in 3 h **+1** | Local early signal |
| Smog season | Oct–Jan **+1** | Stubble burning + winter |

**Score → level:** 0–3 🟢 GOOD · 4–6 🟠 MODERATE · 7–9 🔴 **POOR (alert)** · 10+ 🟣 SEVERE (alert)

Every point is shown on the dashboard and summarised in the message, so users can see *why* they were
warned. There is no black box.

### Does it work? (back-test on real Delhi data)

We replayed the rule for **75 days (late Sep to early Dec 2026)**, then checked whether the next day really was Poor
or worse (24 h AQI > 200):

| | Our rule | "Tomorrow = today" | "Always warn" |
|---|---|---|---|
| **Correct days** | **82.7 %** | 70.7 % | 52.0 % |
| Poor days we warned about | 76.9 % (30 of 39) | – | 100 % |
| False alarms | 11.8 % | – | 48 % |

The weather terms are what beat the simple "tomorrow = today" guess: they catch the days when **wind
cleans the air**, e.g. 7 Dec 2026, when AQI fell from 345 to 129 on a 9 km/h night, and the days when smog
**builds up** on still nights. Run it yourself: `cli.py backtest --days 75`.

*Caveat:* the back-test uses observed past weather (not the forecast available at 8 PM) and turns off the model
term, so live skill will be somewhat lower. In comparison, official systems caught **5 of 14** severe episodes
in 2024–25 (CEEW, Oct 2025).

---

## Project structure

```
AirAlert-P46/
├── README.md
├── firmware/
│   ├── air_node/
│   │   ├── air_node.ino    ESP32: sensors → ThingSpeak, LED + optional OLED
│   │   └── config.h        Wi-Fi, keys, calibration
│   └── wokwi/              same node as a browser simulation (sketch + diagram)
├── hardware/WIRING.md      BOM (≈ ₹1,200-1,400), pin table, wiring diagram, calibration
├── docs/
│   ├── PROTOTYPE.md        levels 0-4: demo → Wokwi → phone alerts → hardware → field test
│   ├── ARCHITECTURE.md     data flow, APIs, design choices
│   └── DEMO_SCRIPT.md      5-minute demo plan + viva Q&A
└── server/
    ├── app.py              Flask dashboard + API + 8 PM scheduler
    ├── cli.py              forecast / alert / preview / backtest
    ├── simulate_node.py    fake node for testing
    ├── airalert/
    │   ├── config.py       settings from .env
    │   ├── sources.py      Open-Meteo, CAMS, ThingSpeak, simulator
    │   ├── aqi.py          Indian CPCB AQI
    │   ├── predictor.py    the warning rule
    │   ├── alerts.py       messages + WhatsApp / SMS / Telegram
    │   ├── telegram_bot.py self sign-up bot (/start, /tomorrow, /stop)
    │   ├── backtest.py     validation on past data
    │   ├── engine.py       glue
    │   └── storage.py      SQLite log
    ├── templates/, static/ dashboard UI
    └── tests/              pytest
```

## Roadmap (from the pitch)

- [x] **Week 1 · Build**: node firmware, ThingSpeak upload
- [x] **Week 2 · Combine**: weather + AQI APIs, dashboard charts
- [x] **Week 3 · Predict & alert**: warning rule, 8 PM WhatsApp / SMS / Telegram
- [ ] **Week 4 · Test**: assemble the hardware, compare the node with the nearest CPCB station, pilot with riders, police and teachers

**Next:** a PMS5003 laser PM sensor, a school-assembly mode (idea 6), traffic-police duty rosters (idea 8),
and a balcony sensor network (idea 7).

## Data sources and references

* Open-Meteo Weather & Air Quality APIs (CAMS global model): free, no key
* CPCB National AQI breakpoints
* Full research references: see the pitch deck (IQAir 2025, Lancet Planetary Health 2024, AQLI 2025,
  CEEW 2025, LocalCircles 2025, Vaishali et al. 2023, Balyan et al. 2026, and others)

## Team

| Name | USN | Role |
|------|-----|------|
| | | |
