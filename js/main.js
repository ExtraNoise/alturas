// UI glue: menu, controls, game loop. Everything simulation-related lives in sim.js / world.js.

const $ = (id) => document.getElementById(id);

const els = {
  menu: $('menu'), game: $('game'),
  seedInput: $('seed-input'), btnNew: $('btn-new'),
  map: $('map'), legend: $('legend'), legendLo: $('legend-lo'), legendHi: $('legend-hi'),
  hover: $('hover-info'),
  statYear: $('stat-year'), statCore: $('stat-core'), statTemp: $('stat-temp'),
  statOcean: $('stat-ocean'), statLife: $('stat-life'), statSeed: $('stat-seed'),
  btnPlay: $('btn-play'), btnStep: $('btn-step'), btnMenu: $('btn-menu'), btnAtmosphere: $('btn-atmosphere'),
  selSpeed: $('sel-speed'), selView: $('sel-view'),
  eventLog: $('event-log'),
};

const LEGEND_LABELS = {
  elevation:   ['low', 'high'],
  temperature: [TEMP_MIN + '°C', TEMP_MAX + '°C'],
  life:        ['no life', 'life'],
};

let world = null;
let renderer = null;
let view = 'elevation';
let running = false;
let tickAccumulator = 0;
let lastFrameTime = 0;
let eventsShown = 0;
let dirty = true; // redraw needed?
let dragging = false;
let spinVelocity = 0; // cells per second, keeps the planet turning after a flick

// ---------- Setup ----------
for (let i = 0; i < Config.SPEEDS.length; i++) {
  const opt = document.createElement('option');
  opt.value = i;
  opt.textContent = Config.SPEEDS[i] + ' tick' + (Config.SPEEDS[i] === 1 ? '' : 's') + '/s';
  els.selSpeed.appendChild(opt);
}
els.selSpeed.value = 1; // default 10 ticks/s

renderer = new Renderer(els.map);

// One control window per model system; the Atmosphere window is the first.
const atmosphereModal = new AtmosphereModal({
  getWorld: () => world,
  onChange: () => { dirty = true; },
});

// ---------- Screens ----------
function startNewPlanet() {
  const seedText = els.seedInput.value.trim() || Math.random().toString(36).slice(2, 8);
  world = new World(seedText);
  eventsShown = 0;
  els.eventLog.innerHTML = '';
  tickAccumulator = 0;
  renderer.spin = 0;
  spinVelocity = 0;
  setRunning(false);
  setView('elevation');
  els.menu.classList.add('hidden');
  els.game.classList.remove('hidden');
  dirty = true;
}

function backToMenu() {
  atmosphereModal.close();
  setRunning(false);
  els.game.classList.add('hidden');
  els.menu.classList.remove('hidden');
  els.seedInput.value = '';
}

function setRunning(value) {
  running = value;
  els.btnPlay.textContent = running ? 'Pause' : 'Play';
}

function setView(next) {
  view = next;
  els.selView.value = next;
  drawLegend(els.legend, view);
  els.legendLo.textContent = LEGEND_LABELS[view][0];
  els.legendHi.textContent = LEGEND_LABELS[view][1];
  dirty = true;
}

// ---------- Formatting ----------
function formatYears(y) {
  if (y < 1e6) return y.toLocaleString() + ' years';
  if (y < 1e9) return (y / 1e6).toFixed(1) + ' million years';
  return (y / 1e9).toFixed(3) + ' billion years';
}

// ---------- UI updates ----------
function updateStats() {
  els.statYear.textContent = formatYears(world.year);
  els.statCore.textContent = Math.round(world.coreHeat * 100) + '%';
  els.statTemp.textContent = world.meanTemp.toFixed(0) + '°C';
  els.statOcean.textContent = Math.round(world.oceanFraction * 100) + '%';
  els.statLife.textContent = world.lifeCount > 0 ? world.lifeCount + ' cells' : 'none';
  els.statSeed.textContent = world.seedText;

  for (; eventsShown < world.events.length; eventsShown++) {
    const e = world.events[eventsShown];
    const li = document.createElement('li');
    li.innerHTML = '<span class="when"></span><span class="what"></span>';
    li.querySelector('.when').textContent = formatYears(e.year);
    li.querySelector('.what').textContent = e.text;
    els.eventLog.prepend(li);
  }
}

function describeCell(x, y) {
  const i = y * world.w + x;
  const terrain = isWater(world, i) ? 'water' : 'land';
  const life = world.life[i] ? ' · life' : '';
  return `(${x}, ${y}) · height ${world.height[i]} · ${world.temp[i].toFixed(0)}°C · ${terrain}${life}`;
}

// ---------- Game loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - lastFrameTime) / 1000);
  lastFrameTime = now;
  if (!world) return;

  if (running) {
    tickAccumulator += dt * Config.SPEEDS[Number(els.selSpeed.value)];
    const whole = Math.floor(tickAccumulator);
    tickAccumulator -= whole; // any ticks over the cap are simply dropped
    const ticks = Math.min(whole, Config.MAX_TICKS_PER_FRAME);
    for (let t = 0; t < ticks; t++) stepWorld(world);
    if (ticks > 0) dirty = true;
  }

  if (!dragging && spinVelocity !== 0) {
    renderer.spin += spinVelocity * dt;
    spinVelocity *= Math.exp(-dt * Config.SPIN_FRICTION);
    if (Math.abs(spinVelocity) < 0.2) spinVelocity = 0;
    dirty = true;
  }

  if (dirty) {
    renderer.draw(world, view);
    updateStats();
    atmosphereModal.update();
    dirty = false;
  }
}
requestAnimationFrame(frame);

// ---------- Input ----------
els.btnNew.addEventListener('click', startNewPlanet);
els.seedInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') startNewPlanet(); });
els.btnMenu.addEventListener('click', backToMenu);
els.btnAtmosphere.addEventListener('click', () => atmosphereModal.toggle());
els.btnPlay.addEventListener('click', () => setRunning(!running));
els.btnStep.addEventListener('click', () => { stepWorld(world); dirty = true; });
els.selView.addEventListener('change', () => setView(els.selView.value));
els.selSpeed.addEventListener('change', () => { els.selSpeed.blur(); });
els.selView.addEventListener('change', () => { els.selView.blur(); });
// Drop focus after clicking a button so the Space shortcut doesn't also "press" it.
document.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => b.blur()));

function updateHover(e) {
  if (!world) return;
  const rect = els.map.getBoundingClientRect();
  const sx = ((e.clientX - rect.left) / rect.width) * world.w;
  const x = renderer.screenToWorldX(sx, world.w);
  const y = Math.floor(((e.clientY - rect.top) / rect.height) * world.h);
  if (y >= 0 && y < world.h) els.hover.textContent = describeCell(x, y);
}
els.map.addEventListener('pointermove', updateHover);
els.map.addEventListener('mouseleave', () => { els.hover.innerHTML = '&nbsp;'; });

// Click and drag to spin the planet east-west.
let lastDragX = 0, lastDragTime = 0;
els.map.addEventListener('pointerdown', (e) => {
  if (!world || e.button !== 0) return;
  dragging = true;
  spinVelocity = 0;
  lastDragX = e.clientX;
  lastDragTime = performance.now();
  els.map.setPointerCapture(e.pointerId);
  els.map.classList.add('dragging');
});
els.map.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const now = performance.now();
  const rect = els.map.getBoundingClientRect();
  const dCells = ((e.clientX - lastDragX) / rect.width) * world.w;
  renderer.spin += dCells;
  const dt = (now - lastDragTime) / 1000;
  if (dt > 0) spinVelocity = 0.6 * spinVelocity + 0.4 * (dCells / dt); // smoothed flick speed
  lastDragX = e.clientX;
  lastDragTime = now;
  dirty = true;
});
function endDrag() {
  if (!dragging) return;
  dragging = false;
  els.map.classList.remove('dragging');
  // If the pointer rested before release, don't fling.
  if (performance.now() - lastDragTime > 80) spinVelocity = 0;
}
els.map.addEventListener('pointerup', endDrag);
els.map.addEventListener('pointercancel', endDrag);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && atmosphereModal.isOpen) { atmosphereModal.close(); return; }
  if (!world || els.game.classList.contains('hidden')) return;
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); setRunning(!running); }
  else if (e.key === '.') { stepWorld(world); dirty = true; }
});
