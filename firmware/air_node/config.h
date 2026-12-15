// ===== AirAlert P46 node: your settings (edit before uploading) =====
#pragma once

// Wi-Fi (2.4 GHz only: the ESP32 cannot join 5 GHz networks)
#define WIFI_SSID       "YOUR_WIFI_NAME"
#define WIFI_PASSWORD   "YOUR_WIFI_PASSWORD"

// ThingSpeak: create a channel with 4 fields:
//   field1 = Temperature (°C), field2 = Humidity (%),
//   field3 = MQ-135 raw (mV), field4 = Gas ppm (CO2-equivalent)
#define THINGSPEAK_WRITE_KEY "YOUR_THINGSPEAK_WRITE_API_KEY"

// Optional: also post straight to the AirAlert server on your laptop/PC.
// Use your computer's LAN IP (not localhost). Leave "" to disable.
#define SERVER_BASE_URL  ""            // e.g. "http://192.168.1.20:5050"
#define NODE_API_TOKEN   "change-me"   // must match NODE_API_TOKEN in server/.env
#define NODE_ID          "rnsit-node-1"

// How often to send readings (ThingSpeak free plan: at least 15 s apart)
#define UPLOAD_INTERVAL_MS   (60UL * 1000UL)
// How often to refresh the "Tomorrow's Air" LED from the server
#define LIGHT_INTERVAL_MS    (10UL * 60UL * 1000UL)

// Optional 0.96" SSD1306 OLED on I2C (SDA=GPIO21, SCL=GPIO22). 1 = enabled.
// Needs libraries: Adafruit SSD1306 + Adafruit GFX.
#define USE_OLED  0

// MQ-135 calibration: run once in clean outdoor air with CALIBRATE_MODE 1,
// copy the printed R0 here, then set CALIBRATE_MODE back to 0.
#define CALIBRATE_MODE  0
#define MQ135_R0        6.5f     // kΩ, typical for 1 kΩ-load modules; replace with YOUR calibrated value
