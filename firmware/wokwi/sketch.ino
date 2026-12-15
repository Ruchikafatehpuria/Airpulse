/*
 * AirAlert P46: virtual prototype for Wokwi (https://wokwi.com)
 *
 * Same logic as firmware/air_node, in a single file you can paste into Wokwi:
 *   - DHT22          -> real simulated temperature + humidity (click it to change values)
 *   - Potentiometer  -> stands in for the MQ-135 (Wokwi has no MQ-135); turn it up = more pollution
 *   - SSD1306 OLED   -> shows readings and the alert level
 *   - RGB LED        -> green / orange / red / purple
 *   - Wi-Fi          -> Wokwi-GUEST; optionally uploads to your ThingSpeak channel
 *
 * Steps: wokwi.com -> New project -> ESP32 -> replace sketch.ino and diagram.json with these
 * files -> Library Manager: add "DHT sensor library", "Adafruit SSD1306", "Adafruit GFX Library"
 * -> press the green Play button.
 */
#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <math.h>

// Paste your ThingSpeak Write API key here to see the data online (optional)
const char* THINGSPEAK_WRITE_KEY = "";
const unsigned long UPLOAD_INTERVAL_MS = 20000;   // ThingSpeak free: >= 15 s

#define PIN_DHT    4
#define PIN_MQ135  34
#define PIN_LED_R  25
#define PIN_LED_G  26
#define PIN_LED_B  27

const float DIVIDER_RATIO = 1.5f, MQ_VCC = 5.0f, MQ_RL_KOHM = 1.0f;
const float PARA = 116.6020682f, PARB = 2.769034857f;
const float MQ135_R0 = 6.5f;

DHT dht(PIN_DHT, DHT22);
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
unsigned long lastUpload = 0;

float correctionFactor(float t, float h) {
  if (isnan(t) || isnan(h)) return 1.0f;
  if (t < 20) return 0.00035f * t * t - 0.02718f * t + 1.39538f - (h - 33.f) * 0.0018f;
  return -0.003333333f * t - 0.001923077f * h + 1.130128205f;
}

float readGasPpm(float t, float h, float* mvOut) {
  uint32_t sum = 0;
  for (int i = 0; i < 16; i++) { sum += analogReadMilliVolts(PIN_MQ135); delay(2); }
  float mv = (sum / 16.0f) * DIVIDER_RATIO;
  *mvOut = mv;
  float v = max(mv / 1000.0f, 0.01f);
  float rs = MQ_RL_KOHM * (MQ_VCC - v) / v;
  return PARA * pow((rs / correctionFactor(t, h)) / MQ135_R0, -PARB);
}

// Local level from the gas reading (the full next-day rule runs on the server)
const char* levelFor(float ppm) {
  if (ppm < 700) return "GOOD";
  if (ppm < 1200) return "MODERATE";
  if (ppm < 2000) return "POOR";
  return "SEVERE";
}

void setLevelLed(const char* lv) {
  int r = 0, g = 0, b = 0;
  if (!strcmp(lv, "GOOD")) g = 255;
  else if (!strcmp(lv, "MODERATE")) { r = 255; g = 140; }
  else if (!strcmp(lv, "POOR")) r = 255;
  else { r = 160; b = 255; }
  analogWrite(PIN_LED_R, r); analogWrite(PIN_LED_G, g); analogWrite(PIN_LED_B, b);
}

void draw(float t, float h, float ppm, const char* lv, bool wifi) {
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.print("AirAlert P46");
  oled.setCursor(98, 0);
  oled.print(wifi ? "WiFi" : "----");
  oled.drawLine(0, 10, 127, 10, SSD1306_WHITE);
  oled.setCursor(0, 15);
  oled.printf("Temp  %5.1f C", t);
  oled.setCursor(0, 26);
  oled.printf("Humid %5.1f %%", h);
  oled.setCursor(0, 37);
  oled.printf("Gas   %5.0f ppm", ppm);
  oled.setTextSize(2);
  oled.setCursor(0, 49);
  oled.print(lv);
  oled.display();
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED_R, OUTPUT); pinMode(PIN_LED_G, OUTPUT); pinMode(PIN_LED_B, OUTPUT);
  analogReadResolution(12);
  dht.begin();
  Wire.begin(21, 22);
  if (!oled.begin(SSD1306_SWITCHCAPVCC, 0x3C)) Serial.println("OLED not found");
  oled.clearDisplay(); oled.setTextColor(SSD1306_WHITE); oled.setTextSize(1);
  oled.setCursor(0, 20); oled.print("AirAlert P46"); oled.setCursor(0, 36); oled.print("Connecting WiFi...");
  oled.display();

  WiFi.begin("Wokwi-GUEST", "", 6);
  for (int i = 0; i < 30 && WiFi.status() != WL_CONNECTED; i++) delay(300);
  Serial.println(WiFi.status() == WL_CONNECTED ? "WiFi connected" : "WiFi not connected");
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  float mv;
  float ppm = readGasPpm(t, h, &mv);
  const char* lv = levelFor(ppm);
  setLevelLed(lv);
  draw(t, h, ppm, lv, WiFi.status() == WL_CONNECTED);
  Serial.printf("T=%.1f C  RH=%.1f %%  MQ=%.0f mV  gas=%.0f ppm  level=%s\n", t, h, mv, ppm, lv);

  if (strlen(THINGSPEAK_WRITE_KEY) && WiFi.status() == WL_CONNECTED &&
      (lastUpload == 0 || millis() - lastUpload >= UPLOAD_INTERVAL_MS)) {
    lastUpload = millis();
    HTTPClient http;
    String url = String("http://api.thingspeak.com/update?api_key=") + THINGSPEAK_WRITE_KEY +
                 "&field1=" + String(t, 1) + "&field2=" + String(h, 1) +
                 "&field3=" + String(mv, 0) + "&field4=" + String(ppm, 1);
    http.begin(url);
    int code = http.GET();
    Serial.printf("ThingSpeak: HTTP %d, entry %s\n", code, http.getString().c_str());
    http.end();
  }
  delay(2000);
}
