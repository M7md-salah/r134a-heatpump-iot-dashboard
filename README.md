# نظام مراقبة وتحليل المضخة الحرارية R-134a

منصة إنترنت أشياء لمراقبة وتحليل دورة مضخة حرارية تعمل بغاز **R-134a** لحظياً.

يقرأ متحكم ESP32 درجات الحرارة من حساسات **DS18B20**، ويرسلها عبر Wi-Fi إلى خادم **Flask**، ويستخدم محرك **CoolProp** لإجراء الحسابات الديناميكية الحرارية.

> هذا المشروع نموذج تعليمي وتجريبي، وليس نظام حماية أو تحكم لمعدة تبريد فعلية.

<img width="1897" height="977" alt="Screenshot 2026-12-04 131834" src="https://github.com/user-attachments/assets/7b3680e9-cf37-48ed-8d12-60efff34cc27" />

---

## المميزات

- قراءة درجات حرارة DS18B20 عبر ESP32.
- إرسال قراءات T1 وT2 وT3 إلى الخادم كل ثانيتين.
- إدخال ضغوط السحب والطرد P1 وP2 يدوياً من لوحة الويب.
- حساب خصائص R-134a باستخدام CoolProp.
- حساب درجات التشبع والمحتوى الحراري وCOP والكفاءة النسبية.
- مخطط تفاعلي لدورة الانضغاط البخاري.
- عرض قراءات ونتائج الدورة على شاشة OLED 128×64.
- تلقّي نتائج الحسابات المحدثة من خادم Flask.

---

## تحسينات الأمان المطلوبة

لا يحتفظ ESP32 بإسم شبكة Wi-Fi أو كلمة المرور أو عنوان الخادم داخل كود المشروع المفتوح.

انقل القيم الحساسة إلى ملف مستقل مثل `secrets.h`:

```cpp
#pragma once

#define WIFI_SSID "اسم_الشبكة"
#define WIFI_PASSWORD "كلمة_المرور"
#define SERVER_URL "http://192.168.1.10:5000/api/data"
```

استخدم القيم في ملف الشفرة الرئيسي:

```cpp
#include "secrets.h"

const char* ssid = WIFI_SSID;
const char* pass = WIFI_PASSWORD;
const char* serverUrl = SERVER_URL;
```

لا تنشئ أسماء الخواص مباشرةً بهذا الشكل:

```cpp
const char* ssid = "اسم الشبكة الفعلية";
const char* pass = "كلمة المرور الفعلية";
const char* serverUrl = "عنوان الخادم الفعلي";
```

أضف الملف التالي إلى `.gitignore`:

```text
secrets.h
.env
.venv/
venv/
__pycache__/
*.pyc
```

أضف قالباً عاماً للمستخدمين باسم `secrets.example.h`:

```cpp
#pragma once

#define WIFI_SSID "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
#define SERVER_URL "http://192.168.1.10:5000/api/data"
```

ويُنصح كذلك باستخدام شبكة مخصصة مختبرية، وعدم رفع كلمات المرور أو عنوان الخادم الداخلي إلى المستودع العام.

---

## عناوين حساسات DS18B20

يجب أن يستخدم البرنامج عناوين ROM الفعلية للحساسات بدلاً الاعتماد على الترتيب التصنيعي:

```cpp
DeviceAddress sensorEvaporator;
DeviceAddress sensorCompressor;
DeviceAddress sensorCondenser;
```

يُوصى بتثبيت الثلاثة عناوين التالية عند اكتشاف الحساسات:

```cpp
uint8_t sensorEvaporatorROM[8]  = {0x28, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00};
uint8_t sensorCompressorROM[8]  = {0x28, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00};
uint8_t sensorCondenserROM[8]   = {0x28, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00};
```

لا تُعتمد القيم أعلاه قبل استبدالها بعناوين ROM المكتشفة فعلياً.

أمر القراءة المقترح:

```cpp
float r1 = sensors.getTempC(sensorEvaporatorROM);
float r2 = sensors.getTempC(sensorCompressorROM);
float r3 = sensors.getTempC(sensorCondenserROM);
```

يشترط تثبيت عنوان كل حساس على نقطة الدورة التالية:

| المتغير | موقع التثبيت | العنوان |
|---|---|---|
| `T1` | Evaporator خروج المبخر / مدخل الضاغط | عنوان ROM المبخر |
| `T2` | Compressor خروج الضاغط | عنوان ROM الضاغط |
| `T3` | Condenser خروج المكثف | عنوان ROM المكثف |

يمنع الاعتماد على:

```cpp
sensors.getTempCByIndex(0);
sensors.getTempCByIndex(1);
sensors.getTempCByIndex(2);
```

كمصدر نهائي للقراءات، لأن ترتيب الحساسات يمكن أن يتغير عند إعادة التشغيل أو عند استبدال حساس.

---

## حالات التشغيل قبل التسخين

قبل وصول درجة حرارة الضاغط `T2` إلى درجة تشبع المكثف `T_sat,H`، قد تكون حسابات CoolProp غير واقعية.

يجب التعامل مع الحالات التالية:

| الحالة | الشرط التقريبي | الإجراء المقترح |
|---|---|---|
| حالة بداية التشغيل | درجة حرارة الغرفة أو $T_2\leq T_{\text{sat,H}}$ | تعطيل أو تأجيل حساب COP |
| حالة استقرار جزئي | الضغوط متاحة لكن الضاغط ما زال قريباً من الحالة الابتدائية | عرض التنبيه |
| حالة تشغيل مستقرة | وجود ضغوط وقيم حرارية صحيحة | تشغيل الحسابات بالكامل |

مثال للحالة الابتدائية المقترحة:

```text
Subcooled / Startup transient
T2 is below T_sat,H
```

يُنصح بمنع الحسابات قبل اكتمال شروط الاستقرار:

```text
T2 < T_sat,H
```

ويجوز بدء الحسابات فقط بعد وصول الضغوط ودرجات الحرارة إلى حالة تشغيل مناسبة.

عند ظهور حالة البداية، يمكن للواجهة إظهار تنبيه واضح مثل:

```text
Subcooled / Startup transient — warm T2 above T_sat,H
```

المطلوب أن يستخدم التنبيه شرحاً لهذا المعنى:

- النظام في حالة بدء تشغيل أو تسخين.
- درجة حرارة مخرج الضاغط لا تزال أعلى أو أقل من حالة التشبع المطلوبة بحسب القياس الفعلي.
- لا تساوي قراءة COP بالضرورة أداء النظام المستقر.
- يمكن إدخال الضغوط، لكنه يُفضل عرض رسالة انتظار حتى اكتمال الحالة الحرارية.

يجب عرض حالة الاستقرار في الواجهة بدلاً من إظهار رقم COP مضلل.

---

## معمارية النظام

```mermaid
flowchart LR
    A[DS18B20 × 3] --> B[ESP32]
    B -->|T1, T2, T3| C[Flask Server]
    D[لوحة الويب] -->|P1, P2| C
    C --> E[CoolProp]
    E --> C
    C -->|GET /api/latest| D
    C -->|نتائج الحسابات| B
    B --> F[OLED SSD1306]
```

تسير عملية البيانات كالتالي:

1. يقرأ ESP32 درجة حرارة المبخر والضاغط والمكثف.
2. يرسل ESP32 القراءات إلى مسار `/api/data`.
3. يدخل المستخدم ضغطي السحب والطرد من مسار `/api/pressure`.
4. يحول الخادم الضغوط من gauge إلى absolute.
5. يستخرج CoolProp خصائص R-134a ودرجات التشبع.
6. تحسب القيم الحرارية وCOP والكفاءة النسبية.
7. تسترجع لوحة الويب آخر النتائج كل ثانيتين.
8. يعرض ESP32 البيانات والنتائج على OLED.

---

## النموذج الديناميكي الحراري

تحويل الضغط gauge إلى absolute:

$$
P_{\text{abs}}=
\left(P_{\text{gauge}}+1.01325\right)\times10^5
$$

حيث:

- $P_{\text{gauge}}$: الضغط المقاس بوحدة bar.
- $P_{\text{abs}}$: الضغط المطلق بوحدة Pa.
- $1.01325\text{ bar}$: تقريب للضغط الجوي القياسي.

### نقاط الدورة

| النقطة | الوصف | الحساب التقريبي |
|:---:|---|---|
| 1 | مدخل الضاغط | بخار عند $(P_1,T_1)$ |
| 2 | مخرج الضاغط | بخار محمص عند $(P_2,T_2)$ |
| 3 | مخرج المكثف | سائل مبرد دونياً |
| 4 | مخرج صمام التمدد | خنق ثابت المحتوى الحراري |

عند النقطة 4:

$$
h_4=h_3
$$

### المعادلات المستخدمة

حرارة التدفئة:

$$
q_H=h_2-h_3
$$

شغل الضاغط:

$$
w_{\text{in}}=h_2-h_1
$$

معامل أداء المضخة الحرارية:

$$
COP_{\text{HP}}=\frac{q_H}{w_{\text{in}}}
$$

معامل كارنو:

$$
COP_{\text{Carnot}}=
\frac{T_{\text{sat,H}}}
     {T_{\text{sat,H}}-T_{\text{sat,L}}}
$$

الكفاءة النسبية:

$$
\eta_{\text{relative}}=
\frac{COP_{\text{HP}}}{COP_{\text{Carnot}}}\times100\%
$$

---

## هيكل المشروع

```text
r134a-heatpump-iot-dashboard/
├── app.py
├── requirements.txt
├── README.md
├── LICENSE
├── .gitignore
├── secrets.example.h
├── assests/
│   └── dashboard.png
├── esp32/
│   └── sketch_nov26b/
│       └── heatpump_sim/
│           └── heatpump_sim.ino
├── static/
│   ├── css/
│   │   ├── dashboard.css
│   │   ├── landing.css
│   │   └── theme.css
│   └── js/
│       ├── dashboard.js
│       ├── landing.js
│       └── particles.js
└── templates/
    ├── dashboard.html
    └── index.html
```

---

## المتطلبات

### خادم Flask

- Python 3.8 أو أحدث.
- متصفح حديث.
- اتصال شبكي مشترك بين الحاسوب وESP32.

محتوى `requirements.txt`:

```text
Flask
CoolProp
```

اختياري لإظهار الإصدارات المقيدة:

```text
Flask>=3.0,<4.0
CoolProp>=6.6,<7.0
```

### ESP32

- لوحة ESP32.
- ثلاثة حساسات DS18B20.
- شاشة OLED SSD1306 128×64.
- Wi-Fi بتردد 2.4 GHz.
- Arduino IDE.
- مكتبات:
  - `Adafruit GFX Library`
  - `Adafruit SSD1306`
  - `OneWire`
  - `DallasTemperature`

---

## تشغيل خادم Flask

```bash
git clone https://github.com/M7md-salah/r134a-heatpump-iot-dashboard.git
cd r134a-heatpump-iot-dashboard
python -m venv .venv
```

تفعيل البيئة الافتراضية على Windows:

```powershell
.venv\Scripts\Activate.ps1
```

تفعيل البيئة الافتراضية على Linux أو macOS:

```bash
source .venv/bin/activate
```

تشغيل التطبيق:

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
python app.py
```

افتح الصفحة الرئيسية:

```text
http://127.0.0.1:5000
```

افتح لوحة التحليل:

```text
http://127.0.0.1:5000/dashboard
```

على ESP32 استخدم عنوان IPv4 الخاص بالحاسوب:

```text
http://192.168.1.10:5000/api/data
```

---

## إعداد ESP32

افتح الملف:

```text
esp32/sketch_nov26b/heatpump_sim/heatpump_sim.ino
```

أنشئ ملف `secrets.h`:

```cpp
#pragma once

#define WIFI_SSID "اسم_الشبكة"
#define WIFI_PASSWORD "كلمة_المرور"
#define SERVER_URL "http://192.168.1.10:5000/api/data"
```

استبدل القيم التجريبية بإعدادات الشبكة الفعلية.

التوصيلات الافتراضية:

| المكوّن | الطرف |
|---|---|
| خط بيانات DS18B20 | GPIO 4 |
| OLED SDA | GPIO 21 |
| OLED SCL | GPIO 22 |
| زر خارجي | GPIO 18 |
| زر BOOT | GPIO 0 |

يجب عزل مقاومة pull-up المناسبة لتوصيلات OneWire وفق مواصفات الحساسات والطول الفعلي للكابلات.

استخدم Serial Monitor بسرعة `115200` لمراقبة العناوين المكتشفة:

```cpp
Serial.println("DS18B20 Addresses:");
```

سجل عنوان كل حساس قبل تثبيت ROM عناوين ثابتة في الكود.

---

## واجهات البيانات

### إرسال درجات الحرارة

```http
POST /api/data
Content-Type: application/json
```

مثال:

```json
{
  "T1": 7.0,
  "T2": 70.0,
  "T3": 42.0
}
```

| الحقل | الوصف | الوحدة |
|---|---|---|
| `T1` | درجة حرارة مدخل الضاغط | °C |
| `T2` | درجة حرارة مخرج الضاغط | °C |
| `T3` | درجة حرارة خروج المكثف | °C |

### إدخال الضغوط

```http
POST /api/pressure
Content-Type: application/json
```

```json
{
  "P1": 3.0,
  "P2": 11.5
}
```

يجب تطبيق الشرط:

$$
P_2>P_1
$$

### الحصول على أحدث البيانات

```http
GET /api/latest
```

يعيد المسار درجات الحرارة والضغوط ونتائج الحسابات.

---

## مزايا تقرير المختبر

أضف إلى لوحة التحليل زر تصدير CSV لتسجيل قياسات التجربة:

```text
timestamp,T1,T2,T3,P1,P2,h1,h2,h3,h4,qH,w_in,COP_HP,COP_Carnot,Efficiency,status
```

سيكون محتوى التقرير المقترح كالتالي:

| العمود | الوصف |
|---|---|
| `timestamp` | وقت القياس بالتوقيت المحلي أو UTC |
| `T1,T2,T3` | درجات حرارة الحساسات |
| `P1,P2` | ضغطان gauge |
| `h1,h2,h3,h4` | قيم المحتوى الحراري |
| `qH,w_in` | حرارة التدفئة وشغل الضاغط |
| `COP_HP` | معامل الأداء الفعلي |
| `COP_Carnot` | معامل كارنو |
| `Efficiency` | الكفاءة النسبية |
| `status` | حالة الاستقرار أو بداية التشغيل |

يُنصح بأن يحتوي التقرير أيضاً على:

- عنوان عناوين ROM لكل حساس.
- إصدارات Python والحزم المثبتة.
- قيمة R-134a المستخدمة في CoolProp.
- عنوان جهاز ESP32.
- رقم التجربة واسم المشغل.
- ملاحظات حالة التشغيل.

---

## اختبارات مقترحة

```python
def test_valid_payload():
    assert response.status_code == 200


def test_negative_pressure():
    assert response.status_code == 400


def test_missing_temperature():
    assert response.status_code == 400


def test_discharge_pressure_lower_than_suction():
    assert response.status_code == 400


def test_invalid_cop():
    assert result["COP_HP"] == 0 or result["COP_HP"] is None
```

اختبارات حساسات ESP32 المقترحة:

- التحقق من اكتشاف ثلاثة حساسات DS18B20.
- التحقق من مطابقة عنوان ROM لكل موقع.
- اختبار فصل حساس ثم التأكد من عدم اعتباره قراءة صفرية.
- اختبار إعادة الاتصال بعد فقدان Wi-Fi.
- اختبار مدة استجابة Flask وHTTP.

---

## التحقق من البيانات

قبل اعتماد النتائج:

- تأكد أن الضغوط موجبة.
- تأكد أن $P_2>P_1$.
- تأكد أن جميع حساسات DS18B20 متصلة.
- لا تستخدم قراءة هزيلة أو غير صالحة.
- تأكد أن الضغط يحول إلى absolute.
- تأكد من تحول درجات الحرارة إلى كلفن عند استعلام CoolProp.
- لا تعرض COP قبل اكتمال حالة التشغيل.
- لا تستخدم قيماً لا نهائية أو `NaN`.

---

## حدود المشروع

- ضغوط P1 وP2 مُدخلان يدوياً في النسخة الحالية.
- حساسات الحرارة والضغط تحتاج إلى معايرة عند إنشاء جهاز فعلي.
- افتراض $h_4=h_3$ تبسيط لدورة حقيقية.
- الكفاءة النسبية تقدير مبسط ولا يمثل كل الفقد.
- الخادم المرفق لا يملك مصادقة أو تخزيناً دائماً للبيانات.
- لا يستخدم المشروع حالياً قاعدة بيانات.
- لا يطبق المنطق الفعلي للتحكم أو إيقاف المضخة عند خطر تشغيل غير آمن.

---

## خطة التطوير

- [ ] نقل بيانات Wi-Fi والعنوان إلى `secrets.h`.
- [ ] استخدام عناوين ROM الثابتة لحساسات DS18B20.
- [ ] حساب حالة Subcooled / Startup transient.
- [ ] تعطيل COP المضلل أثناء بدء التشغيل.
- [ ] إضافة مؤشر حالة انتقالية إلى لوحة الويب.
- [ ] إضافة زر تصدير CSV.
- [ ] تخزين بيانات التجربة في ملف أو قاعدة بيانات.
- [ ] إضافة حساسات ضغط فعلية ومعايرتها.
- [ ] إضافة مصادقة لمسارات البيانات.
- [ ] إضافة اختبارات آلية للواجهة وAPI.
- [ ] إضافة Docker للنشر.
- [ ] دعم التحديث عبر OTA.

---

## الترخيص

هذا المشروع مرخص بموجب رخصة **MIT**. راجع ملف [LICENSE](LICENSE) للتفاصيل.

---

## المطور

- **GitHub:** https://github.com/M7md-salah
- **LinkedIn:** https://www.linkedin.com/in/mohamed-salah-aldein-556441262
