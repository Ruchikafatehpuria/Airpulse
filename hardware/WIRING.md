# Hardware: Campus Air Node

## Bill of materials (approx. Indian retail prices, 2025-26)

| # | Part | Qty | Approx. ₹ | Notes |
|---|------|-----|-----------|-------|
| 1 | ESP32 DevKit V1 (30-pin, ESP-WROOM-32) | 1 | 400 | Wi-Fi microcontroller |
| 2 | MQ-135 gas sensor module (with AO pin) | 1 | 150 | NH₃, NOx, benzene, smoke, CO₂ |
| 3 | DHT22 / AM2302 temperature-humidity sensor | 1 | 250 | ±0.5 °C, ±2-5 % RH |
| 4 | RGB LED, common cathode (5 mm) | 1 | 10 | "Tomorrow's Air" light |
| 5 | Resistors: 10 kΩ ×2, 20 kΩ ×1, 220 Ω ×3 | 6 | 10 | divider, pull-up, LED |
| 6 | Breadboard + jumper wires | 1 set | 120 | |
| 7 | 5 V 2 A USB adapter + micro-USB cable | 1 | 150 | MQ-135 heater draws ~150 mA |
| 8 | *Optional:* 0.96" SSD1306 OLED (I2C, 128×64) | 1 | 200 | shows readings + tomorrow's level; set `USE_OLED 1` |
| 9 | Ventilated enclosure (drilled lunch box / Stevenson-screen style) | 1 | 100 | keep sun and rain off, let air in |
| | **Total** | | **≈ ₹1,200** (₹1,400 with OLED) | within a student budget |

## Pin connections

| Component | Component pin | ESP32 pin | Notes |
|-----------|---------------|-----------|-------|
| MQ-135 | VCC | **VIN (5 V)** | heater needs 5 V |
| MQ-135 | GND | GND | |
| MQ-135 | AO | **GPIO34** through divider | AO goes up to 5 V, the ESP32 ADC max is 3.3 V |
| Divider | AO → 10 kΩ → GPIO34 → 20 kΩ → GND | | V_adc = V_ao × 2/3 (firmware multiplies by 1.5) |
| DHT22 | VCC (pin 1) | 3V3 | |
| DHT22 | DATA (pin 2) | **GPIO4** | 10 kΩ pull-up from DATA to 3V3 (modules often have it built in) |
| DHT22 | GND (pin 4) | GND | |
| RGB LED | R / G / B | GPIO25 / 26 / 27 | each through 220 Ω |
| RGB LED | cathode (longest leg) | GND | |
| OLED (optional) | VCC / GND / SDA / SCL | 3V3 / GND / GPIO21 / GPIO22 | I2C address 0x3C |

```
                 ┌──────────────────────┐
   MQ-135        │        ESP32         │        DHT22
  ┌───────┐      │                      │      ┌───────┐
  │ VCC ──┼──────┤ VIN (5V)       3V3 ──┼──┬───┤ VCC   │
  │ GND ──┼──────┤ GND            GND ──┼──┼───┤ GND   │
  │ AO  ──┼─[10k]┬ GPIO34       GPIO4 ──┼──┼─┬─┤ DATA  │
  └───────┘      │                      │  └[10k]      │
               [20k]                    │      └───────┘
                 │  GPIO25 ─[220]─ R ┐  │
                GND GPIO26 ─[220]─ G ├─ RGB LED ── GND
                    GPIO27 ─[220]─ B ┘  │
                 └──────────────────────┘
```

## Try it virtually first

No parts yet? Run the same circuit in your browser with **Wokwi**: see [`firmware/wokwi/`](../firmware/wokwi) and
[docs/PROTOTYPE.md](../docs/PROTOTYPE.md), Level 1.

## Build steps

1. **Install the board**: in Arduino IDE go to *Preferences → Additional Boards URL*, add
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`, then *Boards Manager → esp32 by Espressif*.
2. **Install libraries**: *DHT sensor library* (Adafruit) and *Adafruit Unified Sensor*.
3. **Wire** as above. Double-check the divider: feeding 5 V straight into GPIO34 can damage the ESP32.
4. **Burn-in**: power the MQ-135 for **24-48 hours** the first time; its readings drift until then.
5. **Calibrate R0**: set `CALIBRATE_MODE 1` in `firmware/air_node/config.h`, place the node outdoors in the
   cleanest air you can find (e.g. early afternoon on a windy day) for 20 min, read `R0=` on the Serial
   Monitor (115200 baud), put that value in `MQ135_R0`, and set `CALIBRATE_MODE 0`.
6. **ThingSpeak**: create a free channel with 4 fields (Temperature, Humidity, MQ135 mV, Gas ppm), then copy the
   *Write API key* into `config.h`, and the *Channel ID* plus *Read API key* into `server/.env`.
7. **Upload** `firmware/air_node/air_node.ino` (board: *ESP32 Dev Module*) and open the Serial Monitor.
8. **Mount** the node 1.5-3 m above ground in shade, away from kitchen exhausts and generator vents.

## LED meanings

| Colour | Meaning |
|--------|---------|
| Blue blinking | MQ-135 warming up (first 60 s) |
| 🟢 Green | Tomorrow: air should be okay |
| 🟠 Orange | Tomorrow: moderate |
| 🔴 Red | Tomorrow: poor air likely |
| 🟣 Purple | Tomorrow: very poor or severe air likely |

## Honest limits of the sensors

* **MQ-135 does not measure PM2.5.** It measures a mix of gases. We use it as a local *trend* signal ("is
  pollution rising at our campus right now?"), worth 1 point in the rule. Particulate levels come from the
  CAMS model, on the same CPCB AQI scale.
* DHT22 reads high in direct sun: always shade it.
* Week 4 of the roadmap: compare the node's temperature and humidity, and its gas trend, against the
  nearest CPCB station on [CPCB's CCR portal](https://airquality.cpcb.gov.in/ccr/).
* Upgrade path: a **PMS5003 / SDS011** laser PM sensor (≈ ₹1,500-2,000) gives real PM2.5 readings. Wire it to
  UART2 (GPIO16/17) and send it as field5.
