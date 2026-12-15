/*
 * AirAlert P46: Campus Air Node
 * ESP32 + MQ-135 (gases) + DHT22 (temperature, humidity) -> ThingSpeak (+ optional local server)
 * Bonus: RGB LED shows TOMORROW's air (green / orange / red / purple), from the server.
 *
 * Libraries (Arduino IDE > Library Manager):
 *   - "DHT sensor library" by Adafruit (+ "Adafruit Unified Sensor")
 * Board: "ESP32 Dev Module" (Boards Manager: esp32 by Espressif, v2.x or v3.x)
 *
 * Wiring: see hardware/WIRING.md
 */
#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <math.h>
#include "config.h"
#if USE_OLED
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
#endif

// ---------- Pins ----------
#define PIN_DHT      4     // DHT22 data (10 kΩ pull-up to 3.3 V)
#define PIN_MQ135    34    // MQ-135 AO through a 10k/20k voltage divider
#define PIN_LED_R    25
#define PIN_LED_G    26
#define PIN_LED_B    27
#define PIN_STATUS   2     // on-board blue LED

// ---------- MQ-135 constants ----------
// Divider: AO -> 10k -> GPIO34 -> 20k -> GND, so V_ao = V_adc * 1.5
const float DIVIDER_RATIO = 1.5f;
const float MQ_VCC        = 5.0f;    // heater/circuit supply on the module
const float MQ_RL_KOHM    = 1.0f;    // load resistor on most MQ-135 modules ("102" = 1 kΩ)
// CO2 curve from the datasheet (Rs/R0 vs ppm), commonly used fit
const float PARA = 116.6020682f;
const float PARB = 2.769034857f;
const float ATMO_CO2 = 420.0f;       // outdoor background CO2 (ppm)

DHT dht(PIN_DHT, DHT22);

unsigned long lastUpload = 0;
String tomorrowLevel = "--";   // from the server's /api/light
unsigned long lastLight = 0;
float lastTemp = NAN, lastHum = NAN;

// ---------- Helpers ----------
void setLed(int r, int g, int b) {
  analogWrite(PIN_LED_R, r);
  analogWrite(PIN_LED_G, g);
  analogWrite(PIN_LED_B, b);
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.printf("Wi-Fi: connecting to %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) {
    digitalWrite(PIN_STATUS, !digitalRead(PIN_STATUS));
    delay(500);
    Serial.print(".");
  }
  digitalWrite(PIN_STATUS, WiFi.status() == WL_CONNECTED);
  if (WiFi.status() == WL_CONNECTED) Serial.println(" OK, IP " + WiFi.localIP().toString());
  else Serial.println(" FAILED (will retry)");
}

// Average several ADC samples (MQ output is noisy); returns millivolts at the sensor AO pin
float readMqMillivolts() {
  uint32_t sum = 0;
  const int N = 32;
  for (int i = 0; i < N; i++) {
    sum += analogReadMilliVolts(PIN_MQ135);
    delay(5);
  }
  return (sum / (float)N) * DIVIDER_RATIO;
}

float sensorResistance(float mv) {
  float v = mv / 1000.0f;
  if (v < 0.01f) v = 0.01f;
  return MQ_RL_KOHM * (MQ_VCC - v) / v;   // kΩ
}

// Temperature/humidity correction for MQ-135 (from datasheet curves)
float correctionFactor(float t, float h) {
  if (isnan(t) || isnan(h)) return 1.0f;
  if (t < 20) return 0.00035f * t * t - 0.02718f * t + 1.39538f - (h - 33.f) * 0.0018f;
  return -0.003333333f * t - 0.001923077f * h + 1.130128205f;
}

float gasPpm(float rs, float t, float h) {
  float rsCorr = rs / correctionFactor(t, h);
  return PARA * pow(rsCorr / MQ135_R0, -PARB);
}

bool httpGet(const String& url, String* body = nullptr) {
  HTTPClient http;
  http.setTimeout(10000);
  http.begin(url);
  int code = http.GET();
  if (body && code == 200) *body = http.getString();
  http.end();
  return code == 200;
}

void uploadThingSpeak(float t, float h, float mv, float ppm) {
  String url = String("http://api.thingspeak.com/update?api_key=") + THINGSPEAK_WRITE_KEY +
               "&field1=" + String(t, 1) + "&field2=" + String(h, 1) +
               "&field3=" + String(mv, 0) + "&field4=" + String(ppm, 1);
  String resp;
  bool ok = httpGet(url, &resp);
  Serial.printf("ThingSpeak: %s (entry %s)\n", ok ? "OK" : "FAILED", resp.c_str());
}

void uploadServer(float t, float h, float mv, float ppm) {
  if (strlen(SERVER_BASE_URL) == 0) return;
  HTTPClient http;
  http.setTimeout(10000);
  http.begin(String(SERVER_BASE_URL) + "/api/ingest");
  http.addHeader("Content-Type", "application/json");
  char json[200];
  snprintf(json, sizeof(json),
           "{\"token\":\"%s\",\"node_id\":\"%s\",\"temperature\":%.1f,\"humidity\":%.1f,"
           "\"gas_raw\":%.0f,\"gas_ppm\":%.1f}",
           NODE_API_TOKEN, NODE_ID, t, h, mv, ppm);
  int code = http.POST(json);
  http.end();
  Serial.printf("Server ingest: HTTP %d\n", code);
}

// "Tomorrow's Air" light (idea 2): server replies e.g. "POOR,255,0,0"
void refreshLight() {
  if (strlen(SERVER_BASE_URL) == 0) return;
  String body;
  if (!httpGet(String(SERVER_BASE_URL) + "/api/light", &body)) return;
  int c1 = body.indexOf(','), c2 = body.indexOf(',', c1 + 1), c3 = body.indexOf(',', c2 + 1);
  if (c1 < 0 || c2 < 0 || c3 < 0) return;
  setLed(body.substring(c1 + 1, c2).toInt(), body.substring(c2 + 1, c3).toInt(), body.substring(c3 + 1).toInt());
  tomorrowLevel = body.substring(0, c1);
  Serial.println("Tomorrow's air: " + tomorrowLevel);
}

void showOled(float t, float h, float ppm) {
#if USE_OLED
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(1);
  oled.setCursor(0, 0);  oled.print("AirAlert P46");
  oled.setCursor(98, 0); oled.print(WiFi.status() == WL_CONNECTED ? "WiFi" : "----");
  oled.drawLine(0, 10, 127, 10, SSD1306_WHITE);
  oled.setCursor(0, 15); oled.printf("Temp  %5.1f C", t);
  oled.setCursor(0, 26); oled.printf("Humid %5.1f %%", h);
  oled.setCursor(0, 37); oled.printf("Gas   %5.0f ppm", ppm);
  oled.setCursor(0, 53); oled.print("Tomorrow: " + tomorrowLevel);
  oled.display();
#endif
}

// ---------- Setup / loop ----------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_STATUS, OUTPUT);
  pinMode(PIN_LED_R, OUTPUT); pinMode(PIN_LED_G, OUTPUT); pinMode(PIN_LED_B, OUTPUT);
  analogReadResolution(12);
  analogSetPinAttenuation(PIN_MQ135, ADC_11db);   // 0-3.3 V range
  dht.begin();
#if USE_OLED
  Wire.begin(21, 22);
  if (oled.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    oled.clearDisplay(); oled.setTextColor(SSD1306_WHITE);
    oled.setCursor(0, 24); oled.print("AirAlert P46"); oled.setCursor(0, 40); oled.print("Warming up sensor...");
    oled.display();
  }
#endif

  Serial.println("\n=== AirAlert P46 node ===");
  // MQ-135 heater needs to warm up (and 24-48 h burn-in the very first time)
  Serial.println("Warming up MQ-135 for 60 s...");
  for (int i = 0; i < 60; i++) {
    setLed(0, 0, (i % 2) ? 80 : 0);   // blue blink = warming up
    delay(1000);
  }
  setLed(0, 0, 0);
  connectWiFi();
  refreshLight();
}

void loop() {
  if (CALIBRATE_MODE) {
    // Put the node outdoors in clean air (or by an open window) for 20+ minutes.
    float t = dht.readTemperature(), h = dht.readHumidity();
    float rs = sensorResistance(readMqMillivolts()) / correctionFactor(t, h);
    float r0 = rs * pow(ATMO_CO2 / PARA, 1.0f / PARB);
    Serial.printf("CALIBRATION  Rs=%.2f kOhm  ->  R0=%.2f kOhm  (T=%.1f H=%.1f)\n", rs, r0, t, h);
    delay(2000);
    return;
  }

  unsigned long now = millis();
  if (lastUpload == 0 || now - lastUpload >= UPLOAD_INTERVAL_MS) {
    lastUpload = now;
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    if (isnan(t) || isnan(h)) {          // DHT22 occasionally misses a read
      delay(2100);
      t = dht.readTemperature(); h = dht.readHumidity();
    }
    if (isnan(t) || isnan(h)) { t = lastTemp; h = lastHum; Serial.println("DHT22 read failed, reusing last value"); }
    lastTemp = t; lastHum = h;

    float mv = readMqMillivolts();
    float rs = sensorResistance(mv);
    float ppm = gasPpm(rs, t, h);

    Serial.printf("T=%.1f°C  RH=%.1f%%  MQ=%.0f mV  Rs=%.1f kOhm  gas=%.0f ppm\n", t, h, mv, rs, ppm);
    showOled(t, h, ppm);

    connectWiFi();
    if (WiFi.status() == WL_CONNECTED && !isnan(t)) {
      uploadThingSpeak(t, h, mv, ppm);
      uploadServer(t, h, mv, ppm);
    }
  }
  if (now - lastLight >= LIGHT_INTERVAL_MS) {
    lastLight = now;
    refreshLight();
  }
  delay(200);
}
