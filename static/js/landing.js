(() => {
  const pill = document.getElementById('heroTelemetryPill');
  const label = document.getElementById('heroTelemetryText');
  const mini = document.getElementById('heroTelemetryMini');

  if (!pill || !label) return;

  async function checkTelemetry() {
    try {
      const res = await fetch('/api/latest', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const d = await res.json();

      const isLive = Boolean(d.source && (d.source.includes('لايف') || d.source.includes('متصل')));
      if (isLive) {
        pill.classList.add('is-live');
        label.textContent = 'ESP32 متصل الآن';
        if (mini && typeof d.T1 === 'number' && typeof d.T2 === 'number' && typeof d.T3 === 'number') {
          mini.textContent = `T1 ${d.T1}°C · T2 ${d.T2}°C · T3 ${d.T3}°C`;
          mini.classList.add('has-data');
        }
      } else {
        pill.classList.remove('is-live');
        label.textContent = 'في انتظار اتصال ESP32';
        if (mini) {
          mini.classList.remove('has-data');
          mini.textContent = '';
        }
      }
    } catch (_err) {
      pill.classList.remove('is-live');
      label.textContent = 'في انتظار اتصال ESP32';
      if (mini) {
        mini.classList.remove('has-data');
        mini.textContent = '';
      }
    }
  }

  checkTelemetry();
  setInterval(checkTelemetry, 5000);
})();
