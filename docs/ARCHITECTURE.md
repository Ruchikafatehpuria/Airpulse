# Architecture

```mermaid
flowchart LR
  subgraph Node["Campus Air Node (ESP32)"]
    MQ[MQ-135 gases] --> ESP
    DHT[DHT22 temp + RH] --> ESP
    ESP --> LED[RGB LED<br/>Tomorrow's Air]
  end
  ESP -- every 60 s --> TS[(ThingSpeak)]
  ESP -. optional POST /api/ingest .-> SRV
  OM[Open-Meteo Weather<br/>wind, temp, RH, mixing height] --> SRV
  CAMS[Open-Meteo Air Quality<br/>CAMS PM2.5 / PM10] --> SRV
  TS --> SRV[AirAlert server<br/>Flask + Python]
  SRV --> RULE{Warning rule<br/>points system}
  RULE --> DB[(SQLite log)]
  RULE --> DASH[Web dashboard]
  RULE -- 20:00 daily --> MSG[WhatsApp / SMS / Telegram]
  USERS[Phones] -- /start, choose group --> BOT[Telegram bot] --> SUBS[(subscribers.json)]
  SUBS --> MSG
  USERS -- scan QR --> MOB[Phone page /m]
  SRV -- GET /api/light --> LED
```

## Data flow, every night

1. **20:00**: the scheduler in `app.py` wakes up.
2. `engine.run_forecast()` fetches:
   * hourly weather for the past 2 days and next 3 days (Open-Meteo, no key)
   * hourly PM2.5 / PM10 over the same window (CAMS via Open-Meteo), turned into a 24 h rolling **CPCB AQI**
   * node readings: ThingSpeak, then direct uploads, then simulation (DEMO mode), whichever is available first
3. `predictor.build_features()` reduces this to a few numbers for **tonight 22:00 to tomorrow 09:00**:
   mean wind, minimum temperature, maximum morning humidity, mean mixing height, today's AQI, the model's AQI for
   tomorrow, and the node's 3-hour gas trend.
4. `predictor.predict()` scores them and picks a level, keeping a reason for every point.
5. `alerts.send_alerts()` writes a message for each subscriber's group and sends it. Each date is sent only once,
   and every attempt is logged in SQLite.

## API

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/` | Dashboard |
| GET | `/api/forecast[?refresh=1]` | Tomorrow's forecast (JSON: level, score, reasons, features, advice) |
| GET | `/api/hourly` | Past 24 h + next 48 h of weather, PM and AQI |
| GET | `/api/node` | Latest node readings and their source |
| POST | `/api/ingest` | Node upload: `{token, node_id, temperature, humidity, gas_raw, gas_ppm}` |
| GET | `/api/light` | `LEVEL,R,G,B` text for the node LED |
| GET | `/api/alerts/preview?group=rider` | Message preview |
| POST | `/api/alerts/test` | Send a test alert to all subscribers |
| GET | `/api/alerts` | Alert and forecast history |
| GET | `/api/backtest?days=60` | Run the back-test |
| GET | `/m` | Phone page (tomorrow's alert, group advice) |
| GET | `/api/info` | Phone URL for the QR code, Telegram bot link, subscriber count |

## Design choices

* **A rule, not machine learning.** The deck asks for a *simple, explainable* warning, and a student team needs
  to justify every threshold in a viva. A points system is transparent, easy to tune and easy to back-test.
  Its accuracy is measured, not assumed.
* **Mixing height (boundary-layer height).** The deck names the temperature inversion as the cause ("weather
  traps the smog"). Mixing height is the most direct free measure of how strong that trap is. Idea 4 in the
  deck (the Smog Trap Detector) would measure the same thing with two temperature sensors.
* **Negative points.** Calibration on 90 days of data showed that the biggest errors of "tomorrow = today" come
  on windy nights that clean the air. Allowing wind to subtract points fixed most of them.
* **CPCB AQI scale.** The deck notes that apps disagree (1,700 vs 260 vs 370 on Diwali). We use the official
  Indian scale so our numbers can be checked against SAMEER and CPCB.
* **MQ-135 as a trend signal only.** It cannot measure PM2.5, so it gets just 1 point and is labelled honestly.
* **Zero-setup demo.** No keys are needed: real Delhi data plus a simulated node, so the project can be shown
  on any laptop.
* **Hindi + English messages.** These are for riders and police officers, many of whom prefer Hindi.

## Tuning

All thresholds are in `RULES` and `LEVELS` at the top of `server/airalert/predictor.py`. After a change,
run `python cli.py backtest --days 90` and `pytest -q`.

To move the system to another city, set `LATITUDE` / `LONGITUDE` in `.env`. The thresholds were tuned on
Delhi winter data, so back-test again for the new city.
