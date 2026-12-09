// The Atmosphere window: live readouts, the albedo control, and a temperature history graph.
// It only reads the World (and changes world.albedo); the physics lives in atmosphere.js.

class AtmosphereModal {
  // getWorld: () => the current World (or null). onChange: called after the player changes a control.
  constructor({ getWorld, onChange }) {
    this.getWorld = getWorld;
    this.onChange = onChange;
    this.modal = new Modal({ title: 'Atmosphere' });

    this.modal.body.innerHTML = `
      <section class="modal-section">
        <h3>Sunlight</h3>
        <div class="stat"><span>Sol brightness</span><strong data-f="lum"></strong></div>
        <div class="stat"><span>Sunlight at planet</span><strong data-f="solar"></strong></div>
        <div class="stat"><span>Axial tilt</span><strong data-f="tilt"></strong></div>
      </section>

      <section class="modal-section">
        <h3>Controls</h3>
        <label class="slider">
          <span>Albedo <em data-f="albedo-note"></em></span>
          <strong data-f="albedo"></strong>
          <input type="range" min="5" max="80" step="1" data-f="albedo-input">
        </label>
        <p class="hint">How much sunlight the whole planet reflects. Higher is colder.
          Later this will be split into surface, ocean, ice and cloud.</p>
      </section>

      <section class="modal-section">
        <h3>Temperature</h3>
        <div class="stat"><span>Global mean</span><strong data-f="mean"></strong></div>
        <div class="stat"><span>Equator</span><strong data-f="eq"></strong></div>
        <div class="stat"><span>Poles</span><strong data-f="pole"></strong></div>
      </section>

      <section class="modal-section">
        <h3>Gases <em>(set by nature, not by you)</em></h3>
        <div class="stat"><span>Surface pressure</span><strong data-f="pressure"></strong></div>
        <div class="gas"><span>Nitrogen</span><div class="bar"><i data-f="bar-N2"></i></div><strong data-f="N2"></strong></div>
        <div class="gas"><span>Carbon dioxide</span><div class="bar"><i data-f="bar-CO2"></i></div><strong data-f="CO2"></strong></div>
        <div class="gas"><span>Methane</span><div class="bar"><i data-f="bar-CH4"></i></div><strong data-f="CH4"></strong></div>
        <div class="gas"><span>Oxygen</span><div class="bar"><i data-f="bar-O2"></i></div><strong data-f="O2"></strong></div>
        <div class="stat"><span>Greenhouse: CO2</span><strong data-f="gh-co2"></strong></div>
        <div class="stat"><span>Greenhouse: methane</span><strong data-f="gh-ch4"></strong></div>
        <p class="hint">Greenhouse is the heat trapped compared with today's air.</p>
      </section>

      <section class="modal-section modal-wide">
        <h3>Temperature history</h3>
        <canvas class="history" width="720" height="220"></canvas>
        <div class="legend-row">
          <span class="key mean">global mean</span>
          <span class="key equator">equator</span>
          <span class="key pole">poles</span>
        </div>
      </section>
    `;

    this.f = {};
    this.modal.body.querySelectorAll('[data-f]').forEach((el) => { this.f[el.dataset.f] = el; });
    this.graph = this.modal.body.querySelector('canvas.history');

    this.f['albedo-input'].addEventListener('input', () => {
      const world = this.getWorld();
      if (!world) return;
      world.albedo = Number(this.f['albedo-input'].value) / 100;
      updateClimate(world);   // show the effect immediately, even while paused
      this.onChange();
    });
    this.modal.onOpen = () => this.update();
  }

  get isOpen() { return this.modal.isOpen; }
  toggle() { this.modal.toggle(); }
  close() { this.modal.close(); }

  update() {
    const world = this.getWorld();
    if (!world || !this.modal.isOpen) return;
    const f = this.f;
    const g = world.greenhouse;
    const a = world.atmo;
    const total = Atmosphere.totalPressure(a);

    f.lum.textContent = Math.round(world.luminosity * 100) + '% of today';
    f.solar.textContent = Math.round(world.solarConstant) + ' W/m²';
    f.tilt.textContent = Config.AXIAL_TILT + '°';

    if (document.activeElement !== f['albedo-input']) f['albedo-input'].value = Math.round(world.albedo * 100);
    f.albedo.textContent = world.albedo.toFixed(2);
    f['albedo-note'].textContent = world.albedo === Config.BASE_ALBEDO ? '(Earth-like)' : '';

    f.mean.textContent = formatTemp(world.meanTemp);
    f.eq.textContent = formatTemp(world.equatorTemp);
    f.pole.textContent = formatTemp(world.poleTemp);

    f.pressure.textContent = total.toFixed(2) + ' bar';
    const gases = { N2: a.pN2, CO2: a.pCO2, CH4: a.pCH4, O2: a.pO2 };
    for (const key in gases) {
      const share = total > 0 ? gases[key] / total : 0;
      f['bar-' + key].style.width = Math.max(share * 100, share > 0 ? 1 : 0) + '%';
      f[key].textContent = formatShare(share);
    }
    f['gh-co2'].textContent = signed(g.co2) + ' W/m²';
    f['gh-ch4'].textContent = signed(g.ch4) + ' W/m²';

    this.drawGraph(world);
  }

  drawGraph(world) {
    const canvas = this.graph;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const padL = 44, padR = 12, padT = 10, padB = 24;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const yMin = -40, yMax = 110;                 // fixed range
    const hist = world.history;
    const xMax = Math.max(world.year, Config.YEARS_PER_TICK);

    const px = (year) => padL + (year / xMax) * plotW;
    // Values outside the range ride along the top or bottom edge, so the molten start shows
    // as a line along the top instead of vanishing.
    const py = (t) => padT + (1 - (Math.min(yMax, Math.max(yMin, t)) - yMin) / (yMax - yMin)) * plotH;

    ctx.clearRect(0, 0, W, H);
    ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textBaseline = 'middle';

    // Reference lines: freezing and boiling.
    for (const [t, label] of [[0, '0°'], [100, '100°']]) {
      ctx.strokeStyle = '#3a332e';
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(padL, py(t)); ctx.lineTo(W - padR, py(t)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#9a9187';
      ctx.textAlign = 'right';
      ctx.fillText(label, padL - 6, py(t));
    }
    ctx.strokeStyle = '#3a332e';
    ctx.strokeRect(padL, padT, plotW, plotH);

    // Lines, clipped to the plot box.
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, plotW, plotH); ctx.clip();
    const series = [['pole', '#6fa8e8'], ['equator', '#e0704a'], ['mean', '#e8e2da']];
    for (const [key, color] of series) {
      ctx.strokeStyle = color;
      ctx.lineWidth = key === 'mean' ? 2 : 1.25;
      ctx.beginPath();
      for (let i = 0; i < hist.year.length; i++) {
        const x = px(hist.year[i]), y = py(hist[key][i]);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Time axis.
    ctx.fillStyle = '#9a9187';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('0', padL, H - padB + 6);
    ctx.textAlign = 'right';
    ctx.fillText(formatYears(world.year), W - padR, H - padB + 6);
  }
}

function formatTemp(t) {
  return t.toFixed(0) + '°C';
}

function signed(v) {
  return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1);
}

// A gas's share of the air: percent for big shares, parts per million for small ones.
function formatShare(share) {
  if (share === 0) return 'none';
  if (share >= 0.01) return (share * 100).toFixed(1) + '%';
  return Math.round(share * 1e6).toLocaleString() + ' ppm';
}
