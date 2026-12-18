// The Atmosphere window: live readouts, the surface albedo control, the pulse buttons (volcanoes and
// meteors), the carbon cycle, and history graphs. It only reads the World (and changes
// world.surfaceAlbedo and world.naturalPulses, and asks Pulse.spawn to set off an event); the physics
// lives in atmosphere.js, albedo.js, carbon.js and pulse.js.
//
// Layout: a 16:9 window (see css/style.css) with three columns. Left: sunlight, temperature and the
// carbon cycle. Middle: the control, albedo and gases. Right: the history graphs, sized to match
// their column (580px wide) so their text is not scaled.

class AtmosphereModal {
  // getWorld: () => the current World (or null). onChange: called after the player changes a control.
  constructor({ getWorld, onChange }) {
    this.getWorld = getWorld;
    this.onChange = onChange;
    this.modal = new Modal({ title: 'Atmosphere', className: 'atmosphere-modal' });

    this.modal.body.innerHTML = `
      <div class="modal-col">
        <section class="modal-section">
          <h3>Sunlight</h3>
          <div class="stat"><span>Sol brightness</span><strong data-f="lum"></strong></div>
          <div class="stat"><span>Sunlight at planet</span><strong data-f="solar"></strong></div>
          <div class="stat"><span>Sunlight absorbed</span><strong data-f="absorbed"></strong></div>
          <div class="stat"><span>Runaway check</span><strong data-f="runaway"></strong></div>
          <div class="stat"><span>Axial tilt</span><strong data-f="tilt"></strong></div>
          <p class="hint">The runaway check is the sunlight a wet planet would absorb. Past the limit it loses its oceans.</p>
        </section>

        <section class="modal-section">
          <h3>Temperature</h3>
          <div class="stat"><span>Global mean</span><strong data-f="mean"></strong></div>
          <div class="stat"><span>Equator</span><strong data-f="eq"></strong></div>
          <div class="stat"><span>Poles</span><strong data-f="pole"></strong></div>
        </section>

        <section class="modal-section">
          <h3>Carbon cycle <em>(bar of CO\u2082 per million years)</em></h3>
          <div class="stat"><span>Volcanic outgassing</span><strong data-f="c-out"></strong></div>
          <div class="stat"><span>Rock weathering</span><strong data-f="c-weather"></strong></div>
          <div class="stat"><span>Rain share of land</span><strong data-f="c-rain"></strong></div>
          <div class="stat"><span>Buried by life</span><strong data-f="c-bury"></strong></div>
          <div class="stat"><span>Dissolved in ocean</span><strong data-f="c-ocean"></strong></div>
          <div class="stat"><span>Locked in rock</span><strong data-f="c-rock"></strong></div>
          <p class="hint">Warm, wet planets weather faster and pull CO\u2082 down; cold ones let it build up.
            That is the thermostat. Without oceans, or under ice, there is no weathering. Rain share of land is how well the
            rain falls on the rock: 100% matches a default planet, less means a dry interior is holding weathering back.</p>
        </section>
      </div>

      <div class="modal-col">
        <section class="modal-section">
          <h3>Controls</h3>
          <label class="slider">
            <span>Surface albedo <em data-f="albedo-note"></em></span>
            <strong data-f="albedo"></strong>
            <input type="range" min="5" max="80" step="1" data-f="albedo-input">
          </label>
          <p class="hint">How reflective the ground is. Land, sea and ice darken or whiten together; higher is colder.
            Ice freezes below ${Config.ICE_FORM_TEMP}\u00b0C and melts above ${Config.ICE_MELT_TEMP}\u00b0C, so a planet that
            freezes over stays frozen until the control is turned well back.</p>
        </section>

        <section class="modal-section">
          <h3>Pulses <em>(sudden changes to the sky)</em></h3>
          <div class="pulse-row"><span>Volcano</span><div class="pulse-buttons" data-f="volcano-buttons"></div></div>
          <div class="pulse-row"><span>Meteor</span><div class="pulse-buttons" data-f="impact-buttons"></div></div>
          <label class="check"><input type="checkbox" data-f="natural"> Volcanoes and meteors happen by themselves</label>
          <div class="stat"><span>Aerosol haze</span><strong data-f="p-aerosol"></strong></div>
          <div class="stat"><span>Dust</span><strong data-f="p-dust"></strong></div>
          <div class="stat"><span>Cooling from the veil</span><strong data-f="p-forcing"></strong></div>
          <div class="stat"><span>CO\u2082 added by events</span><strong data-f="p-co2"></strong></div>
          <div class="stat"><span>Last notable event</span><strong data-f="p-last"></strong></div>
          <p class="hint">Haze and dust (optical depth shown) cool the planet while they last, then settle. Added CO\u2082 stays until
            the weathering thermostat pulls it back down. Ice has too much inertia to answer a short chill, so an event
            can kill life in the cold but does not freeze the planet over by itself.</p>
        </section>

        <section class="modal-section">
          <h3>Albedo <em>(share of sunlight reflected)</em></h3>
          <div class="stat"><span>Planet as a whole</span><strong data-f="alb-planet"></strong></div>
          <div class="stat"><span>Ice and snow cover</span><strong data-f="alb-ice"></strong></div>
          <div class="stat"><span>Bare land</span><strong data-f="alb-land"></strong></div>
          <div class="stat"><span>Open water</span><strong data-f="alb-ocean"></strong></div>
          <div class="stat"><span>Sea ice</span><strong data-f="alb-seaice"></strong></div>
          <div class="stat"><span>Snow on land</span><strong data-f="alb-snow"></strong></div>
          <div class="stat"><span>Clouds</span><strong data-f="alb-cloud"></strong></div>
          <p class="hint">Ground rows are the surface alone; the planet includes clouds. Clouds gather where the air is humid, thin over dry land. Each latitude row reflects as much as under an even 0.23 deck, so they shift the map, not the climate.</p>
        </section>

        <section class="modal-section">
          <h3>Gases</h3>
          <div class="stat"><span>Surface pressure</span><em>(average, today is 1.01 bar)</em><strong data-f="pressure"></strong></div>
          <div class="gas"><span>Nitrogen</span><div class="bar"><i data-f="bar-N2"></i></div><strong data-f="N2"></strong></div>
          <div class="gas"><span>Carbon dioxide</span><div class="bar"><i data-f="bar-CO2"></i></div><strong data-f="CO2"></strong></div>
          <div class="gas"><span>Methane</span><div class="bar"><i data-f="bar-CH4"></i></div><strong data-f="CH4"></strong></div>
          <div class="gas"><span>Oxygen</span><div class="bar"><i data-f="bar-O2"></i></div><strong data-f="O2"></strong></div>
          <div class="stat"><span>Greenhouse: CO2</span><strong data-f="gh-co2"></strong></div>
          <div class="stat"><span>Greenhouse: methane</span><strong data-f="gh-ch4"></strong></div>
          <p class="hint">Greenhouse is the heat trapped compared with today's air.</p>
        </section>
      </div>

      <div class="modal-col">
        <section class="modal-section">
          <h3>Temperature history</h3>
          <canvas class="history" data-f="graph-temp" width="580" height="200"></canvas>
          <div class="legend-row">
            <span class="key mean">global mean</span>
            <span class="key equator">equator</span>
            <span class="key pole">poles</span>
            <span class="key low">coldest moment</span>
          </div>
          <div class="legend-row">
            <span class="key volcano">volcano</span>
            <span class="key impact">impact</span>
          </div>
        </section>

        <section class="modal-section">
          <h3>Carbon dioxide history <em>(in the air, log scale)</em></h3>
          <canvas class="history" data-f="graph-co2" width="580" height="170"></canvas>
        </section>

        <section class="modal-section">
          <h3>Albedo and ice history</h3>
          <canvas class="history" data-f="graph-albedo" width="580" height="160"></canvas>
          <div class="legend-row">
            <span class="key albedo">planetary albedo</span>
            <span class="key ice">ice and snow cover</span>
          </div>
        </section>

        <section class="modal-section">
          <h3>Aerosols and dust <em>(cooling from the veil, W/m\u00b2)</em></h3>
          <canvas class="history" data-f="graph-veil" width="580" height="140"></canvas>
        </section>
      </div>
    `;

    this.f = {};
    this.modal.body.querySelectorAll('[data-f]').forEach((el) => { this.f[el.dataset.f] = el; });

    this.buildPulseButtons('volcano', Config.VOLCANO_CLASSES, this.f['volcano-buttons']);
    this.buildPulseButtons('impact', Config.IMPACT_CLASSES, this.f['impact-buttons']);
    this.f.natural.addEventListener('change', () => {
      const world = this.getWorld();
      if (world) world.naturalPulses = this.f.natural.checked;
    });

    this.f['albedo-input'].addEventListener('input', () => {
      const world = this.getWorld();
      if (!world) return;
      world.surfaceAlbedo = Number(this.f['albedo-input'].value) / 100;
      updateClimate(world);   // show the effect immediately, even while paused (ice answers at once too)
      updateIceEvents(world);
      this.onChange();
    });
    this.modal.onOpen = () => this.update();
  }

  // One button per event class. Pressing it sets the event off at its nominal size.
  buildPulseButtons(source, classes, container) {
    for (const cls of classes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = cls.name;
      const bits = [];
      if (cls.co2) bits.push('adds ' + formatBar(cls.co2) + ' of CO\u2082');
      if (cls.aerosol) bits.push('haze depth ' + cls.aerosol);
      if (cls.dust) bits.push('dust depth ' + cls.dust);
      b.title = bits.join(', ');
      b.addEventListener('click', () => {
        const world = this.getWorld();
        if (!world) return;
        Pulse.spawn(world, source, cls.id);
        this.onChange();
        this.update();
      });
      container.appendChild(b);
    }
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
    f.absorbed.textContent = Math.round(world.absorbedFlux) + ' W/m\u00b2';
    f.runaway.textContent = Math.round(world.wetFlux) + ' of ' + Config.RUNAWAY_FLUX + ' W/m\u00b2';
    f.tilt.textContent = Config.AXIAL_TILT + '°';

    if (document.activeElement !== f['albedo-input']) f['albedo-input'].value = Math.round(world.surfaceAlbedo * 100);
    f.albedo.textContent = world.surfaceAlbedo.toFixed(2);
    f['albedo-note'].textContent = world.surfaceAlbedo === Config.SURFACE_ALBEDO ? '(default)' : '';

    const surf = world.albedoSurfaces;
    f['alb-planet'].textContent = world.planetaryAlbedo.toFixed(2);
    f['alb-ice'].textContent = Math.round(world.iceFraction * 100) + '%';
    f['alb-land'].textContent = surf.land.toFixed(2);
    f['alb-ocean'].textContent = surf.ocean.toFixed(2);
    f['alb-seaice'].textContent = surf.seaIce.toFixed(2);
    f['alb-snow'].textContent = surf.snow.toFixed(2);
    const bz = world.breeze;
    f['alb-cloud'].textContent = bz.cloudy ? bz.cloudMin.toFixed(2) + '\u2013' + bz.cloudMax.toFixed(2) + ' by cell' : Config.CLOUD_ALBEDO.toFixed(2) + ' (even, no moisture yet)';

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

    const c = world.carbon;
    f['c-out'].textContent = c.outgassing.toFixed(3);
    f['c-weather'].textContent = c.weathering.toFixed(3);
    f['c-rain'].textContent = Math.round(world.breeze.weatherFactor * 100) + '%';
    f['c-bury'].textContent = c.burial.toFixed(3);
    f['c-ocean'].textContent = formatBar(Math.max(0, c.mobile - a.pCO2)) ;
    f['c-rock'].textContent = formatBar(c.buriedCarbonate + c.buriedOrganic);

    const pulse = world.pulse;
    f['p-aerosol'].textContent = pulse.aerosol > 0 ? pulse.aerosol.toFixed(2) : 'clear';
    f['p-dust'].textContent = pulse.dust > 0 ? pulse.dust.toFixed(2) : 'clear';
    f['p-forcing'].textContent = pulse.forcing < -0.05 ? signed(pulse.forcing) + ' W/m\u00b2' : 'none';
    f['p-co2'].textContent = world.carbon.pulsed > 0 ? formatBar(world.carbon.pulsed) : 'none';
    const last = world.pulses[world.pulses.length - 1];
    f['p-last'].textContent = last ? last.label + ', ' + formatYears(last.year) : 'none yet';
    if (document.activeElement !== f.natural) f.natural.checked = world.naturalPulses;

    this.drawTempGraph(world);
    this.drawCo2Graph(world);
    this.drawAlbedoGraph(world);
    this.drawVeilGraph(world);
  }

  drawTempGraph(world) {
    const hist = world.history;
    drawChart(this.f['graph-temp'], {
      xMax: world.year,
      xLabel: formatYears(world.year),
      yMin: -60, yMax: 160,                       // values outside ride along the edge (the molten start)
      refs: [[0, '0\u00b0'], [100, '100\u00b0']],
      marks: world.pulses,
      series: [
        { x: hist.year, y: hist.low, color: '#7d766d', width: 1, dash: [2, 3] },
        { x: hist.year, y: hist.pole, color: '#6fa8e8', width: 1.25 },
        { x: hist.year, y: hist.equator, color: '#e0704a', width: 1.25 },
        { x: hist.year, y: hist.mean, color: '#e8e2da', width: 2 },
      ],
    });
  }

  drawAlbedoGraph(world) {
    const hist = world.history;
    drawChart(this.f['graph-albedo'], {
      xMax: world.year,
      xLabel: formatYears(world.year),
      yMin: 0, yMax: 1,
      refs: [[0, '0'], [0.5, '0.5'], [1, '1']],
      series: [
        { x: hist.year, y: hist.ice, color: '#bcd9f5', width: 1.25 },
        { x: hist.year, y: hist.albedo, color: '#e8e2da', width: 2 },
      ],
    });
  }

  drawVeilGraph(world) {
    const hist = world.history;
    drawChart(this.f['graph-veil'], {
      xMax: world.year,
      xLabel: formatYears(world.year),
      yMin: -Config.PULSE_MAX_COOLING - 5, yMax: 0,
      refs: [[0, '0'], [-20, '\u221220'], [-Config.PULSE_MAX_COOLING, '\u2212' + Config.PULSE_MAX_COOLING]],
      marks: world.pulses,
      series: [{ x: hist.year, y: hist.veil, color: '#c9b8a6', width: 1.5 }],
    });
  }

  drawCo2Graph(world) {
    const hist = world.history;
    drawChart(this.f['graph-co2'], {
      xMax: world.year,
      xLabel: formatYears(world.year),
      yMin: -7, yMax: 2,                          // log10 of bar: 0.1 microbar to 100 bar
      refs: [[Math.log10(Config.CO2_REF_PRESSURE), 'today'], [0, '1 bar'], [-6, '1 \u00b5bar']],
      marks: world.pulses,
      series: [{ x: hist.year, y: hist.co2.map((p) => Math.log10(Math.max(p, 1e-12))), color: '#7fd18b', width: 2 }],
    });
  }
}

// Draws simple line series on a canvas. Values outside [yMin, yMax] are pinned to the edge so
// extreme moments stay visible instead of vanishing.
//   marks   events to flag along the top edge: { year, source } ('volcano' amber, 'impact' violet)
//   series  { x, y, color, width, dash? }
const MARK_COLORS = { volcano: '#d9a441', impact: '#b48ad9' };

function drawChart(canvas, { xMax, xLabel, yMin, yMax, refs, series, marks = [] }) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const padL = 52, padR = 12, padT = 10, padB = 24;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const xSpan = Math.max(xMax, Config.YEARS_PER_TICK);

  const px = (x) => padL + (x / xSpan) * plotW;
  const py = (v) => padT + (1 - (Math.min(yMax, Math.max(yMin, v)) - yMin) / (yMax - yMin)) * plotH;

  ctx.clearRect(0, 0, W, H);
  ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  for (const [v, label] of refs) {
    ctx.strokeStyle = '#3a332e';
    ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(padL, py(v)); ctx.lineTo(W - padR, py(v)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#9a9187';
    ctx.fillText(label, padL - 6, py(v));
  }
  ctx.strokeStyle = '#3a332e';
  ctx.strokeRect(padL, padT, plotW, plotH);

  for (const line of series) {
    ctx.strokeStyle = line.color;
    ctx.lineWidth = line.width;
    ctx.setLineDash(line.dash || []);
    ctx.beginPath();
    for (let i = 0; i < line.x.length; i++) {
      const x = px(line.x[i]), y = py(line.y[i]);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.lineWidth = 1;
  ctx.setLineDash([]);

  for (const m of marks) {
    ctx.strokeStyle = MARK_COLORS[m.source] || '#e8e2da';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(px(m.year), padT); ctx.lineTo(px(m.year), padT + 8); ctx.stroke();
  }
  ctx.lineWidth = 1;

  ctx.fillStyle = '#9a9187';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('0', padL, H - padB + 6);
  ctx.textAlign = 'right';
  ctx.fillText(xLabel, W - padR, H - padB + 6);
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

// Carbon amounts are in bar of CO2 if it were all in the air.
function formatBar(v) {
  if (v >= 10) return v.toFixed(0) + ' bar';
  if (v >= 0.01) return v.toFixed(2) + ' bar';
  return (v * 1000).toFixed(1) + ' mbar';
}
