from flask import Flask, request, jsonify, render_template
from CoolProp.CoolProp import PropsSI

app = Flask(__name__)

latest = {
    "T1": -2.0, "T2": 70.0, "T3": 32.0,
    "P1": 1.0, "P2": 9.0, "source": "قيم تجريبية (في انتظار ESP32)"
}

def calc_cycle(T1_c, T2_c, T3_c, P1_g, P2_g):
    P1 = (P1_g + 1.01325) * 1e5
    P2 = (P2_g + 1.01325) * 1e5
    T1 = T1_c + 273.15
    T2 = T2_c + 273.15
    T3 = T3_c + 273.15

    T_sat_L = PropsSI('T', 'P', P1, 'Q', 1, 'R134a')
    T_sat_H = PropsSI('T', 'P', P2, 'Q', 0, 'R134a')

    if T1 > T_sat_L + 1.0:
        h1 = PropsSI('H', 'P', P1, 'T', T1, 'R134a') / 1000.0
    else:
        h1 = PropsSI('H', 'P', P1, 'Q', 1, 'R134a') / 1000.0

    h2 = PropsSI('H', 'P', P2, 'T', T2, 'R134a') / 1000.0

    if T3 < T_sat_H - 0.5:
        h3 = PropsSI('H', 'T', T3, 'Q', 0, 'R134a') / 1000.0
    else:
        h3 = PropsSI('H', 'P', P2, 'Q', 0, 'R134a') / 1000.0

    h4 = h3
    qH = h2 - h3
    w_in = h2 - h1
    cop_hp = qH / w_in if w_in > 0 else 0
    cop_carnot = T_sat_H / (T_sat_H - T_sat_L) if T_sat_H > T_sat_L else 0
    eff = (cop_hp / cop_carnot) * 100.0 if cop_carnot > 0 else 0

    return {
        "T1": round(T1_c, 2), "T2": round(T2_c, 2), "T3": round(T3_c, 2),
        "P1": round(P1_g, 2), "P2": round(P2_g, 2),
        "T_sat_L": round(T_sat_L - 273.15, 2),
        "T_sat_H": round(T_sat_H - 273.15, 2),
        "h1": round(h1, 2), "h2": round(h2, 2),
        "h3": round(h3, 2), "h4": round(h4, 2),
        "qH": round(qH, 2), "w_in": round(w_in, 2),
        "COP_HP": round(cop_hp, 2),
        "COP_Carnot": round(cop_carnot, 2),
        "Efficiency": round(eff, 1)
    }

@app.route('/')
def home():
    return render_template('index.html')

@app.route('/api/data', methods=['POST'])
def receive_data():
    data = request.get_json()
    latest["T1"] = float(data["T1"])
    latest["T2"] = float(data["T2"])
    latest["T3"] = float(data["T3"])
    latest["P1"] = float(data["P1"])
    latest["P2"] = float(data["P2"])
    latest["source"] = "متصل بالـ ESP32 لايف"
    return jsonify({"status": "ok"})

@app.route('/api/latest')
def get_latest():
    try:
        res = calc_cycle(latest["T1"], latest["T2"], latest["T3"], latest["P1"], latest["P2"])
        res["source"] = latest["source"]
        return jsonify(res)
    except Exception as e:
        return jsonify({"error": str(e)}), 400

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)