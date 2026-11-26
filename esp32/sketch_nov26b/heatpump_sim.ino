#include <WiFi.h>
#include <HTTPClient.h>

const char* ssid = "your wifi";
const char* pass = "your password";
const char* url = "http://192.168.1.2:5000/api/data";

void setup() {
  Serial.begin(115200);
  WiFi.begin(ssid, pass);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected");
}

void loop() {
  if (WiFi.status() == WL_CONNECTED) {
    float t1 = -2.0 + random(-10, 11) / 10.0;
    float t2 = 70.0 + random(-15, 16) / 10.0;
    float t3 = 32.0 + random(-10, 11) / 10.0;
    float p1 = 1.0 + random(-5, 6) / 100.0;
    float p2 = 9.0 + random(-10, 11) / 100.0;

    String js = "{\"T1\":" + String(t1, 2) +
                ",\"T2\":" + String(t2, 2) +
                ",\"T3\":" + String(t3, 2) +
                ",\"P1\":" + String(p1, 2) +
                ",\"P2\":" + String(p2, 2) + "}";

    HTTPClient http;
    http.begin(url);
    http.addHeader("Content-Type", "application/json");
    int code = http.POST(js);
    Serial.println(code);
    http.end();
  }
  delay(2000);
}