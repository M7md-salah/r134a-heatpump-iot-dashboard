# لوحة مراقبة وتحليل المضخة الحرارية (R-134a Heat Pump IoT Dashboard)

نموذج عملي متكامل يربط بين إنترنت الأشياء (**IoT**) والديناميكا الحرارية (**Thermodynamics**) لمراقبة وتحليل دورة مضخة حرارية بغاز **R-134a** لحظياً. يقوم متحكم **ESP32** بإرسال قراءات الحرارة والضغط عبر الـ Wi-Fi إلى سيرفر **Python (Flask)** مرتبط بمكتبة **CoolProp** لحساب المحتوى الحراري ($h_1 \dots h_4$)، وحرارة التدفئة ($q_H$)، وشغل الكباس ($w_{\text{in}}$)، ومعامل الأداء ($\text{COP}_{\text{HP}}$)، والكفاءة النسبية مقارنة بدورة كارنو على صفحة ويب حية.

<img width="1600" height="1200" alt="WhatsApp Image 2026-11-26 at 5 14 25 PM" src="https://github.com/user-attachments/assets/3bf54572-96cd-47d7-b912-6c75bcc6feed" />

---

## معمارية النظام (System Architecture)

```mermaid
flowchart LR
    A[ESP32 Node<br/>T1, T2, T3, P1, P2] -->|HTTP POST JSON / 2s| B[Flask Backend<br/>app.py]
    B <-->|R-134a Equations of State| C[CoolProp Engine]
    D[Web Dashboard<br/>index.html] -->|GET /api/latest / 2s| B
```

1. **جمع البيانات (ESP32):** يقرأ (وحالياً يحاكي) 5 متغيرات للدورة كل ثانيتين ويرسلها بصيغة JSON إلى المسار `/api/data`.
2. **محرك الحسابات الحرارية (`app.py`):** يحوّل الضغوط المقاسة (Gauge) إلى ضغوط مطلقة (Absolute) ودرجات الحرارة إلى كلفن، ويستخرج درجات التشبع ($T_{\text{sat,L}}$, $T_{\text{sat,H}}$) وقيم الـ Enthalpy عبر **CoolProp**، ثم يحسب مؤشرات الأداء.
3. **واجهة العرض (`templates/index.html`):** تسحب النتائج المحسوبة من `/api/latest` كل ثانيتين عبر `fetch()` لتحديث الشاشة لحظياً بدون إعادة تحميل الصفحة.

---

## النموذج الثيرموديناميكي (Thermodynamic Model)

يتم تحويل قراءة حساس الضغط (Gauge Pressure) إلى الضغط المطلق بالباسكال قبل الاستعلام من جداول R-134a:

$$P_{\text{abs}} = (P_{\text{gauge}} + 1.01325) \times 10^5\text{ Pa}$$

* **النقطة 1 (مدخل الكباس):** بخار محمص عند $(P_1, T_1)$، مع شرط حماية يفترض بخاراً مشبعاً ($Q = 1$) بالقرب من خط التشبع لتجنب أخطاء منطقة الخليط.
* **النقطة 2 (مخرج الكباس):** بخار محمص عند $(P_2, T_2)$.
* **النقطة 3 (مخرج المكثف):** سائل مبرد دونياً يُقرّب إلى $h_f(T_3)$، أو سائل مشبع عند $P_2$ في حال الاقتراب من التشبع.
* **النقطة 4 (مخرج صمام التمدد):** عملية خنق ثابتة المحتوى الحراري ($h_4 = h_3$).

**معادلات الأداء والكفاءة:**

$$q_H = h_2 - h_3 \qquad w_{\text{in}} = h_2 - h_1 \qquad \text{COP}_{\text{HP}} = \frac{q_H}{w_{\text{in}}}$$

$$\text{COP}_{\text{Carnot}} = \frac{T_{\text{sat,H}}}{T_{\text{sat,H}} - T_{\text{sat,L}}} \qquad \eta_{\text{relative}} = \frac{\text{COP}_{\text{HP}}}{\text{COP}_{\text{Carnot}}} \times 100\%$$

---

## التقنيات المستخدمة (Tech Stack)

* **الميكروكنترولر:** C++ (Arduino Framework), ESP32 (`WiFi.h`, `HTTPClient.h`)
* **السيرفر والحسابات:** Python 3, Flask, CoolProp (R-134a EOS)
* **الواجهة الأمامية:** HTML5, CSS3 Grid, Vanilla JavaScript (`fetch` API)

---

## طريقة التشغيل السريع (Quick Start)

### 1. تشغيل السيرفر وصفحة الويب
```bash
git clone [https://github.com/M7md-salah/r134a-heatpump-iot-dashboard.git](https://github.com/M7md-salah/r134a-heatpump-iot-dashboard.git)
cd r134a-heatpump-iot-dashboard
pip install -r requirements.txt
python app.py
```
افتح الرابط `http://127.0.0.1:5000` (أو عنوان الـ IPv4 المحلي لجهازك على بورت `5000`) في المتصفح.

### 2. رفع الكود على الـ ESP32
1. افتح ملف `esp32/heatpump_sim.ino` في برنامج Arduino IDE.
2. عدّل `ssid` و `pass` (لازم شبكة **2.4 GHz**)، وعدّل `url` ليكون فيه عنوان الـ IP المحلي للابتوب (مثل `http://192.168.1.X:5000/api/data`).
3. ارفع الكود وافتح الـ Serial Monitor على سرعة `115200`. ظهور كود `200` يؤكد وصول القراءات للسيرفر بنجاح.

---

## خطة التطوير (Roadmap)

- [x] محاكاة وإرسال بيانات الـ ESP32 بصيغة JSON عبر HTTP
- [x] محرك حسابات R-134a لحظي باستخدام Flask و CoolProp
- [x] لوحة مراقبة ويب متجاوبة وتعمل لايف
- [ ] استبدال القيم المحاكاة بحساسات فعلية (NTC / DS18B20 وحساسات ضغط بمقسم جهد على بنات ADC1)
- [ ] إضافة رسم بياني حي (Chart.js) لمتابعة تغير الـ COP ودرجات الحرارة مع الزمن

---

## المطور

* **GitHub:** https://github.com/M7md-salah
* **LinkedIn:** https://www.linkedin.com/in/mohamed-salah-aldein-556441262
