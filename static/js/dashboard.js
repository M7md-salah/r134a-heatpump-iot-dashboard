let inputsInitialized = false;
let latestCycleData = null;
let selectedTarget = null;

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function updateSchematic(d) {
  const hasP1 = d.P1 !== null && d.P1 !== undefined;
  const hasP2 = d.P2 !== null && d.P2 !== undefined;
  const p1Text = hasP1 ? `${d.P1} bar` : '-- bar';
  const p2Text = hasP2 ? `${d.P2} bar` : '-- bar';

  setText('svgT1', `T1: ${d.T1} °C`);
  setText('svgT2', `T2: ${d.T2} °C`);
  setText('svgT3', `T3: ${d.T3} °C`);
  setText('svgT4', d.calculated ? `Tsat: ${d.T_sat_L} °C` : 'Tsat: -- °C');

  setText('svgP1_1', `P1: ${p1Text}`);
  setText('svgP2_2', `P2: ${p2Text}`);
  setText('svgP2_3', `P2: ${p2Text}`);
  setText('svgP1_4', `P1: ${p1Text}`);

  if (d.calculated) {
    setText('svgH1', `h1: ${d.h1} kJ/kg`);
    setText('svgH2', `h2: ${d.h2} kJ/kg`);
    setText('svgH3', `h3: ${d.h3} kJ/kg`);
    setText('svgH4', `h4: ${d.h4} kJ/kg`);
    setText('svgQH', `qH = ${d.qH} kJ/kg`);
    setText('svgWin', `w_in = ${d.w_in} kJ/kg`);
  } else {
    setText('svgH1', 'h1: -- kJ/kg');
    setText('svgH2', 'h2: -- kJ/kg');
    setText('svgH3', 'h3: -- kJ/kg');
    setText('svgH4', 'h4: -- kJ/kg');
    setText('svgQH', 'qH = -- kJ/kg');
    setText('svgWin', 'w_in = -- kJ/kg');
  }

  refreshInspector();
}

function refreshInspector() {
  const inspector = document.getElementById('svgInspector');
  if (!inspector) return;

  const d = latestCycleData;
  inspector.classList.remove('active-cool', 'active-warm');

  if (!selectedTarget) {
    if (d && d.calculated) {
      inspector.classList.add('active-cool');
      inspector.textContent = `الدورة نشطة · COP = ${d.COP_HP} · الكفاءة = ${d.Efficiency}%`;
    } else {
      inspector.textContent = 'مرر المؤشر على أي نقطة أو مكوّن لعرض التفاصيل';
    }
    return;
  }

  const p1 = d && d.P1 !== null ? `${d.P1} bar` : '-- bar';
  const p2 = d && d.P2 !== null ? `${d.P2} bar` : '-- bar';

  switch (selectedTarget) {
    case 'state1':
      inspector.classList.add('active-cool');
      inspector.textContent = d && d.calculated
        ? `نقطة 1 (مدخل الضاغط): T1 = ${d.T1}°C | P1 = ${p1} | h1 = ${d.h1} kJ/kg`
        : `نقطة 1 (مدخل الضاغط): T1 = ${d ? d.T1 : '--'}°C | P1 = ${p1}`;
      break;
    case 'state2':
      inspector.classList.add('active-warm');
      inspector.textContent = d && d.calculated
        ? `نقطة 2 (مخرج الضاغط): T2 = ${d.T2}°C | P2 = ${p2} | h2 = ${d.h2} kJ/kg`
        : `نقطة 2 (مخرج الضاغط): T2 = ${d ? d.T2 : '--'}°C | P2 = ${p2}`;
      break;
    case 'state3':
      inspector.classList.add('active-warm');
      inspector.textContent = d && d.calculated
        ? `نقطة 3 (مخرج المكثف): T3 = ${d.T3}°C | P2 = ${p2} | h3 = ${d.h3} kJ/kg`
        : `نقطة 3 (مخرج المكثف): T3 = ${d ? d.T3 : '--'}°C | P2 = ${p2}`;
      break;
    case 'state4':
      inspector.classList.add('active-cool');
      inspector.textContent = d && d.calculated
        ? `نقطة 4 (مخرج صمام التمدد): Tsat,L = ${d.T_sat_L}°C | P1 = ${p1} | h4 = ${d.h4} kJ/kg`
        : `نقطة 4 (مخرج صمام التمدد): P1 = ${p1} (تمدد ثابت الإنتالبي h4 = h3)`;
      break;
    case 'compressor':
      inspector.classList.add('active-warm');
      inspector.textContent = d && d.calculated
        ? `الضاغط (1 ← 2): يرفع الضغط من ${p1} إلى ${p2} بشغل w_in = ${d.w_in} kJ/kg`
        : 'الضاغط (Compressor): يرفع ضغط ودرجة حرارة بخار R-134a';
      break;
    case 'condenser':
      inspector.classList.add('active-warm');
      inspector.textContent = d && d.calculated
        ? `المكثف (2 ← 3): طرد حرارة التدفئة qH = ${d.qH} kJ/kg عند Tsat,H = ${d.T_sat_H}°C`
        : 'المكثف (Condenser): يطرد الحرارة المفيدة للتدفئة عند الضغط العالي P2';
      break;
    case 'valve':
      inspector.classList.add('active-cool');
      inspector.textContent = d && d.calculated
        ? `صمام التمدد (3 ← 4): خفض الضغط من ${p2} إلى ${p1} مع ثبات h = ${d.h3} kJ/kg`
        : 'صمام التمدد (Expansion Valve): خنق وتبريد الفريون مع ثبات المحتوى الحراري';
      break;
    case 'evaporator':
      inspector.classList.add('active-cool');
      inspector.textContent = d && d.calculated
        ? `المبخر (4 ← 1): امتصاص الحرارة عند Tsat,L = ${d.T_sat_L}°C وضغط ${p1}`
        : 'المبخر (Evaporator): يمتص الحرارة من الوسط البارد عند الضغط المنخفض P1';
      break;
    default:
      break;
  }
}

function highlightTableRow(stateIndex) {
  document.querySelectorAll('tbody tr[data-state]').forEach((row) => {
    row.classList.toggle('is-highlighted', row.dataset.state === String(stateIndex));
  });
}

function renderResults(d) {
  latestCycleData = d;

  const srcEl = document.getElementById('src');
  if (srcEl) srcEl.innerText = d.source;

  const badge = document.getElementById('statusBadge');
  if (badge) {
    if (d.source && d.source.includes('لايف')) {
      badge.classList.add('live');
    } else {
      badge.classList.remove('live');
    }
  }

  document.getElementById('T1').innerText = d.T1 + ' °C';
  document.getElementById('T2').innerText = d.T2 + ' °C';
  document.getElementById('T3').innerText = d.T3 + ' °C';

  if (!inputsInitialized && d.P1 !== null && d.P2 !== null) {
    document.getElementById('inputP1').value = d.P1;
    document.getElementById('inputP2').value = d.P2;
    inputsInitialized = true;
  }

  updateSchematic(d);

  const note = document.getElementById('calcStatus');
  if (!d.calculated) {
    document.getElementById('activePressures').innerText = 'الضغوط المطبّقة: في انتظار الإدخال';
    document.getElementById('tsat').innerText = '--';
    document.getElementById('qH').innerText = '--';
    document.getElementById('win').innerText = '--';
    document.getElementById('cop').innerText = '--';
    document.getElementById('carnot').innerText = '--';
    document.getElementById('eff').innerText = '--';
    document.getElementById('h1').innerText = '--';
    document.getElementById('h2').innerText = '--';
    document.getElementById('h3').innerText = '--';
    document.getElementById('h4').innerText = '--';
    return;
  }

  note.className = 'calc-note active';
  note.innerText = `الحسابات نشطة الآن عند P1 = ${d.P1} bar و P2 = ${d.P2} bar — تتحدث النتائج تلقائياً مع تغير حرارة الحساسات.`;
  document.getElementById('activePressures').innerText = `الضغوط المطبّقة: P1 = ${d.P1} bar | P2 = ${d.P2} bar`;

  document.getElementById('tsat').innerText = `${d.T_sat_L} / ${d.T_sat_H} °C`;
  document.getElementById('qH').innerText = d.qH + ' kJ/kg';
  document.getElementById('win').innerText = d.w_in + ' kJ/kg';
  document.getElementById('cop').innerText = d.COP_HP;
  document.getElementById('carnot').innerText = d.COP_Carnot;
  document.getElementById('eff').innerText = d.Efficiency + ' %';
  document.getElementById('h1').innerText = d.h1 + ' kJ/kg';
  document.getElementById('h2').innerText = d.h2 + ' kJ/kg';
  document.getElementById('h3').innerText = d.h3 + ' kJ/kg';
  document.getElementById('h4').innerText = d.h4 + ' kJ/kg';
}

async function submitPressures() {
  const p1Raw = document.getElementById('inputP1').value;
  const p2Raw = document.getElementById('inputP2').value;
  const note = document.getElementById('calcStatus');
  const btn = document.getElementById('btnCalc');

  if (p1Raw === '' || p2Raw === '') {
    note.className = 'calc-note error';
    note.innerText = 'من فضلك أدخل قيمتي الضغط P1 و P2 أولاً.';
    return;
  }

  if (btn) btn.disabled = true;

  try {
    const res = await fetch('/api/pressure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ P1: parseFloat(p1Raw), P2: parseFloat(p2Raw) })
    });
    const d = await res.json();
    if (!res.ok || d.error) {
      note.className = 'calc-note error';
      note.innerText = d.error || 'حدث خطأ أثناء الحساب.';
      return;
    }
    inputsInitialized = true;
    renderResults(d);
  } catch (_e) {
    note.className = 'calc-note error';
    note.innerText = 'تعذر الاتصال بالسيرفر، تأكد أن app.py يعمل.';
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function loadData() {
  try {
    const res = await fetch('/api/latest', { cache: 'no-store' });
    const d = await res.json();
    if (d.error) return;
    renderResults(d);
  } catch (_e) {}
}

window.submitPressures = submitPressures;

document.addEventListener('DOMContentLoaded', () => {
  const p1Input = document.getElementById('inputP1');
  const p2Input = document.getElementById('inputP2');

  if (p1Input) {
    p1Input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') submitPressures();
    });
  }
  if (p2Input) {
    p2Input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') submitPressures();
    });
  }

  document.querySelectorAll('[data-inspect]').forEach((node) => {
    const target = node.getAttribute('data-inspect');
    const stateMatch = target && target.startsWith('state') ? target.replace('state', '') : null;

    node.addEventListener('mouseenter', () => {
      selectedTarget = target;
      refreshInspector();
      if (stateMatch) highlightTableRow(stateMatch);
    });

    node.addEventListener('mouseleave', () => {
      selectedTarget = null;
      refreshInspector();
      highlightTableRow(null);
    });

    node.addEventListener('click', () => {
      selectedTarget = selectedTarget === target ? null : target;
      refreshInspector();
      highlightTableRow(selectedTarget && stateMatch ? stateMatch : null);
    });
  });

  loadData();
  setInterval(loadData, 2000);
});
