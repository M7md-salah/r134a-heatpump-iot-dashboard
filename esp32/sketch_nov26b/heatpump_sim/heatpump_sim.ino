#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <OneWire.h>
#include <DallasTemperature.h>

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_ADDR 0x3C
#define BTN_PIN 18
#define BOOT_BTN 0
#define ONE_WIRE_BUS 4

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);
OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature sensors(&oneWire);

const char* ssid      = "your wifi";
const char* pass      = "your password";
const char* serverUrl = "http://192.168.1.10:5000/api/data"; // <-- عدّل الـ IP حسب جهازك

bool isSystemOn = true;
bool btnPressedState = false;
bool lastReading = false;
unsigned long lastDebounceTime = 0;
const unsigned long debounceDelay = 50;

int currentPage = 0;
unsigned long lastUpdateTime = 0;
unsigned long lastPageSwitch = 0;
const unsigned long updateInterval = 2000;
const unsigned long pageInterval   = 3000;

float temp1 = 0.0, temp2 = 0.0, temp3 = 0.0;
bool s1Ok = false, s2Ok = false, s3Ok = false;
bool webCalculated = false;

float p1 = 0.0, p2 = 0.0;
float TsatL = 0.0, TsatH = 0.0;
float h1 = 0, h2 = 0, h3 = 0, h4 = 0;
float qH = 0, wIn = 0, copHP = 0, copCarnot = 0, efficiency = 0;

float getVal(String json, String key) {
  int idx = json.indexOf("\"" + key + "\"");
  if (idx == -1) return 0.0;
  int colon = json.indexOf(':', idx);
  if (colon == -1) return 0.0;
  int start = colon + 1;
  int endIdx = json.indexOf(',', start);
  int braceIdx = json.indexOf('}', start);
  if (endIdx == -1 || (braceIdx != -1 && braceIdx < endIdx)) {
    endIdx = braceIdx;
  }
  if (endIdx == -1) endIdx = json.length();
  String valStr = json.substring(start, endIdx);
  valStr.trim();
  return valStr.toFloat();
}

void readSensors() {
  sensors.requestTemperatures();

  float r1 = sensors.getTempCByIndex(0);
  float r2 = sensors.getTempCByIndex(1);
  float r3 = sensors.getTempCByIndex(2);

  s1Ok = (r1 != DEVICE_DISCONNECTED_C && r1 > -55.0 && r1 < 125.0);
  s2Ok = (r2 != DEVICE_DISCONNECTED_C && r2 > -55.0 && r2 < 125.0);
  s3Ok = (r3 != DEVICE_DISCONNECTED_C && r3 > -55.0 && r3 < 125.0);

  if (s1Ok) temp1 = r1;
  if (s2Ok) temp2 = r2;
  if (s3Ok) temp3 = r3;

  Serial.printf("Sensors -> T1: %.2f C | T2: %.2f C | T3: %.2f C\n", temp1, temp2, temp3);
}

void syncWithWeb() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi disconnected, reconnecting...");
    WiFi.begin(ssid, pass);
    return;
  }

  String payload = "{\"T1\":" + String(temp1, 2) +
                   ",\"T2\":" + String(temp2, 2) +
                   ",\"T3\":" + String(temp3, 2) + "}";

  HTTPClient http;
  http.setTimeout(2000);
  http.begin(serverUrl);
  http.addHeader("Content-Type", "application/json");
  int httpCode = http.POST(payload);

  if (httpCode == 200) {
    String res = http.getString();
    if (res.indexOf("\"calculated\":true") != -1 || res.indexOf("\"calculated\": true") != -1) {
      webCalculated = true;
      p1         = getVal(res, "P1");
      p2         = getVal(res, "P2");
      h1         = getVal(res, "h1");
      h2         = getVal(res, "h2");
      h3         = getVal(res, "h3");
      h4         = getVal(res, "h4");
      TsatL      = getVal(res, "T_sat_L");
      TsatH      = getVal(res, "T_sat_H");
      qH         = getVal(res, "qH");
      wIn        = getVal(res, "w_in");
      copHP      = getVal(res, "COP_HP");
      copCarnot  = getVal(res, "COP_Carnot");
      efficiency = getVal(res, "Efficiency");
      Serial.printf("Synced (P1=%.1f, P2=%.1f) -> COP: %.2f\n", p1, p2, copHP);
    } else {
      webCalculated = false;
      Serial.println("Sent T1..T3 | Waiting for P1 & P2 on Web");
    }
  } else {
    Serial.printf("HTTP POST Failed (%d)\n", httpCode);
  }
  http.end();
}

void drawPage() {
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  if (currentPage == 0) {
    display.setCursor(0, 0);
    display.println("Enthalpy (h)    [1/3]");
    display.drawLine(0, 10, 127, 10, SSD1306_WHITE);

    if (!webCalculated) {
      display.setCursor(0, 26);
      display.println("Enter P1 & P2 on Web");
      display.setCursor(0, 40);
      display.println("to start calculation");
    } else {
      display.setCursor(0, 15);
      display.printf("h1 = %.1f kJ/kg", h1);
      display.setCursor(0, 27);
      display.printf("h2 = %.1f kJ/kg", h2);
      display.setCursor(0, 39);
      display.printf("h3 = %.1f kJ/kg", h3);
      display.setCursor(0, 51);
      display.printf("h4 = %.1f kJ/kg", h4);
    }
  }
  else if (currentPage == 1) {
    display.setCursor(0, 0);
    display.println("Temperatures    [2/3]");
    display.drawLine(0, 10, 127, 10, SSD1306_WHITE);

    display.setCursor(0, 15);
    if (s1Ok) display.printf("T1 (Evap): %.1f C", temp1);
    else      display.print("T1 (Evap): ERR");

    display.setCursor(0, 27);
    if (s2Ok) display.printf("T2 (Comp): %.1f C", temp2);
    else      display.print("T2 (Comp): ERR");

    display.setCursor(0, 39);
    if (s3Ok) display.printf("T3 (Cond): %.1f C", temp3);
    else      display.print("T3 (Cond): ERR");

    display.setCursor(0, 51);
    if (webCalculated) display.printf("Sat: %.1f / %.1f C", TsatL, TsatH);
    else               display.print("P1/P2: Waiting Web");
  }
  else if (currentPage == 2) {
    display.setCursor(0, 0);
    display.println("Carnot & Eff.   [3/3]");
    display.drawLine(0, 10, 127, 10, SSD1306_WHITE);

    if (!webCalculated) {
      display.setCursor(0, 26);
      display.println("Enter P1 & P2 on Web");
      display.setCursor(0, 40);
      display.println("to view COP & Eff.");
    } else {
      display.setCursor(0, 15);
      display.printf("COP Real  : %.2f", copHP);
      display.setCursor(0, 27);
      display.printf("COP Carnot: %.2f", copCarnot);
      display.setCursor(0, 39);
      display.printf("Efficiency: %.1f %%", efficiency);
      display.setCursor(0, 51);
      display.printf("P:%.1f/%.1f bar", p1, p2);
    }
  }

  display.display();
}

void setDisplayPower(bool on) {
  if (on) {
    display.ssd1306_command(SSD1306_DISPLAYON);
    readSensors();
    syncWithWeb();
    drawPage();
    Serial.println("System: ON");
  } else {
    display.clearDisplay();
    display.display();
    display.ssd1306_command(SSD1306_DISPLAYOFF);
    Serial.println("System: OFF");
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(BTN_PIN, INPUT_PULLUP);
  pinMode(BOOT_BTN, INPUT_PULLUP);
  pinMode(ONE_WIRE_BUS, INPUT_PULLUP);

  delay(200);
  sensors.begin();
  sensors.setWaitForConversion(true);
  Serial.printf("DS18B20 sensors found: %d\n", sensors.getDeviceCount());

  Wire.begin(21, 22);
  if (!display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    Serial.println("OLED not found!");
    while (true);
  }

  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(0, 20);
  display.println("Connecting WiFi...");
  display.display();

  WiFi.begin(ssid, pass);
  unsigned long wifiStart = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - wifiStart < 10000) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();

  readSensors();
  syncWithWeb();
  drawPage();
}

void loop() {
  bool reading = (digitalRead(BTN_PIN) == LOW) || (digitalRead(BOOT_BTN) == LOW);

  if (reading != lastReading) {
    lastDebounceTime = millis();
  }

  if ((millis() - lastDebounceTime) > debounceDelay) {
    if (reading != btnPressedState) {
      btnPressedState = reading;
      if (btnPressedState == true) {
        isSystemOn = !isSystemOn;
        setDisplayPower(isSystemOn);
        lastUpdateTime = millis();
        lastPageSwitch = millis();
      }
    }
  }
  lastReading = reading;

  if (!isSystemOn) {
    delay(10);
    return;
  }

  if (millis() - lastUpdateTime >= updateInterval) {
    lastUpdateTime = millis();
    readSensors();
    syncWithWeb();
    drawPage();
  }

  if (millis() - lastPageSwitch >= pageInterval) {
    lastPageSwitch = millis();
    currentPage = (currentPage + 1) % 3;
    drawPage();
  }

  delay(5);
}