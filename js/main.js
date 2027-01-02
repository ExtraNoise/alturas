// UI glue: menu, controls, game loop. Everything simulation-related lives in sim.js / world.js.

console.log('HACK THE PLANET!!');

const $ = (id) => document.getElementById(id);

const els = {
  titleScreen: $('title-screen'), game: $('game'),
  nameInput: $('name-input'), seedInput: $('seed-input'), btnNew: $('btn-new'), planetName: $('planet-name'),
  newPlanetModal: $('new-planet-modal'), newPlanetForm: $('new-planet-form'), btnCloseNewPlanet: $('btn-close-new-planet'),
  map: $('map'), mapColumn: document.querySelector('.map-column'), legend: $('legend'), legendLo: $('legend-lo'), legendHi: $('legend-hi'),
  legendZones: $('legend-zones'),
  hover: $('hover-info'), btnMagnifier: $('btn-magnifier'), btnZoom: $('btn-zoom'),
  btnDisasters: $('btn-disasters'), disasterSubmenu: $('disaster-submenu'),
  btnVolcano: $('btn-volcano'), btnImpact: $('btn-impact'),
  statYear: $('stat-year'), statCore: $('stat-core'), statTemp: $('stat-temp'),
  statOcean: $('stat-ocean'), statLife: $('stat-life'), statSeed: $('stat-seed'),
  btnPause: $('btn-pause'), speedButtons: Array.from(document.querySelectorAll('.speed-button[data-speed]')),
  btnPlanetSettings: $('btn-planet-settings'),
  btnClosePlanetSettings: $('btn-close-planet-settings'), planetSettingsModal: $('planet-settings-modal'), btnTitleScreen: $('btn-title-screen'),
  naturalDisasters: $('natural-disasters'),
  btnAtmosphere: $('btn-atmosphere'),
  panelEvents: $('panel-events'), btnToggleEvents: $('btn-toggle-events'),
  viewButtons: Array.from(document.querySelectorAll('.panel-views [data-view]')),
  eventLog: $('event-log'),
};

const LEGEND_LABELS = {
  elevation:   ['low', 'high'],
  temperature: [TEMP_MIN + '°C', TEMP_MAX + '°C'],
  life:        ['no life', 'life'],
  wind:        ['dry · cold arrows', 'wet · warm arrows'],
  atmosphere:  ['clear', 'overcast'],
  biome:       ['', ''], // the biome legend names each block instead (see setView)
};

let world = null;
let renderer = null;
let view = 'biome';
let running = false;
let speedIndex = 1; // default to 10 ticks/s
let tickAccumulator = 0;
let lastFrameTime = 0;
let eventsShown = 0;
let dirty = true;   // the world or view changed: repaint the map
let moved = false;  // only the camera changed: just copy it to the screen again
let dragging = false;
let spinVelocity = 0; // cells per second, keeps the planet turning after a flick
let magnifierActive = false;

renderer = new Renderer(els.map);
renderer.onAssets = () => { dirty = true; };

// One control window per model system; the Atmosphere window is the first.
const atmosphereModal = new AtmosphereModal({
  getWorld: () => world,
  onChange: () => { dirty = true; },
});

// ---------- Screens ----------
function openNewPlanet() {
  openBackdrop(els.newPlanetModal);
  els.nameInput.focus();
}

function closeNewPlanet() {
  closeBackdrop(els.newPlanetModal);
}

function openBackdrop(backdrop) {
  clearTimeout(backdrop.hideTimer);
  backdrop.classList.remove('hidden', 'is-visible');
  backdrop.hideTimer = setTimeout(() => backdrop.classList.add('is-visible'), 0);
}

function closeBackdrop(backdrop) {
  if (backdrop.classList.contains('hidden')) return;
  clearTimeout(backdrop.hideTimer);
  backdrop.classList.remove('is-visible');
  backdrop.hideTimer = setTimeout(() => backdrop.classList.add('hidden'), 160);
}

function startNewPlanet() {
  const seedText = els.seedInput.value.trim() || Math.random().toString(36).slice(2, 8);
  const availableNames = PLANET_NAMES.length ? PLANET_NAMES : ['Alturas'];
  const planetName = els.nameInput.value.trim() || availableNames[Math.floor(Math.random() * availableNames.length)];
  world = new World(seedText);
  world.name = planetName;
  els.planetName.textContent = "Planet " + planetName;
  els.planetName.title = planetName;
  eventsShown = 0;
  els.eventLog.innerHTML = '';
  tickAccumulator = 0;
  renderer.resetCamera();
  updateZoomLabel();
  spinVelocity = 0;
  setRunning(false);
  setView('biome');
  closeNewPlanet();
  els.titleScreen.classList.add('hidden');
  els.game.classList.remove('hidden');
  dirty = true;
}

function backToMenu() {
  atmosphereModal.close();
  closePlanetSettings();
  setRunning(false);
  els.game.classList.add('hidden');
  els.titleScreen.classList.remove('hidden');
  els.seedInput.value = '';
  els.nameInput.value = '';
}

function closePlanetSettings() {
  closeBackdrop(els.planetSettingsModal);
  els.btnPlanetSettings.setAttribute('aria-expanded', 'false');
}

function togglePlanetSettings() {
  const isOpen = !els.planetSettingsModal.classList.contains('hidden');
  if (isOpen) closeBackdrop(els.planetSettingsModal);
  else openBackdrop(els.planetSettingsModal);
  els.btnPlanetSettings.setAttribute('aria-expanded', String(!isOpen));
}

function setRunning(value) {
  running = value;
  els.btnPause.setAttribute('aria-pressed', String(!running));
  els.speedButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(running && Number(button.dataset.speed) === speedIndex));
  });
}

function setSpeed(index) {
  speedIndex = index;
  setRunning(true);
}

function setView(next) {
  view = next;
  els.viewButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.view === next));
  });
  drawLegend(els.legend, view);
  els.legendLo.textContent = LEGEND_LABELS[view][0];
  els.legendHi.textContent = LEGEND_LABELS[view][1];
  // The biome legend is a row of blocks, one per type, so it gets a name under each one instead of a low and a high label.
  const zoned = view === 'biome';
  els.legendLo.parentElement.classList.toggle('hidden', zoned);
  els.legendZones.classList.toggle('hidden', !zoned);
  if (zoned && !els.legendZones.children.length) {
    for (const type of Zones.TYPES) els.legendZones.appendChild(Object.assign(document.createElement('span'), { textContent: type.name }));
  }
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
  els.statLife.textContent = world.lifeCount > 0 ? `${world.lifeCount} cells · ${world.bio.kinds} kinds` : 'none';
  els.statSeed.textContent = world.seedText;
  if (document.activeElement !== els.naturalDisasters) els.naturalDisasters.checked = world.naturalPulses;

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
  const iced = world.ice[i] === 1;
  const terrain = isWater(world, i) ? (iced ? 'sea ice' : 'water') : (iced ? 'land ice' : 'land');
  const rain = world.seaLevel >= 0 ? ` · rain ${Math.round(Breeze.mmPerYear(world, i) / 10) * 10} mm/yr` : '';
  const wind = view === 'wind' ? ` · ${Breeze.beltName(world, y)}` : '';
  const biome = view === 'biome' ? ` · ${Zones.TYPES[Zones.biome(world, i)].name.toLowerCase()}` : '';
  return `(${x}, ${y}) · height ${world.height[i]} · ${world.temp[i].toFixed(0)}°C · ${terrain}${rain}${wind}${biome}`;
}

// The hover box's list of who lives in a cell: sprite and name, most advanced (the one on the map) first.
function describeLife(x, y) {
  const { flora, fauna } = Life.residents(world, y * world.w + x);
  return [...fauna, ...flora].map((s) => {
    const row = Object.assign(document.createElement('div'), { className: 'hover-life' });
    const icon = document.createElement('i');
    const src = Config.SHEETS[s.kind], [w, h] = Tilt.frame(s);
    if (src) { // the bottom 32 rows of the frame
      icon.style.background = `url("${src}") ${-s.x}px ${-(s.y + h - 32)}px`;
      icon.style.width = `${w}px`;
      icon.style.margin = `0 ${(Config.TILE_W - w) / 2}px`; // names line up
    }
    row.append(icon, s.name);
    return row;
  });
}

// ---------- Game loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - lastFrameTime) / 1000);
  lastFrameTime = now;
  if (!world) return;

  if (running) {
    tickAccumulator += dt * Config.SPEEDS[speedIndex];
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
    moved = true;
  }

  if (dirty) {
    renderer.stale = true;
    renderer.draw(world, view);
    updateStats();
    atmosphereModal.update();
  } else if (renderer.stale) {
    renderer.draw(world, view); // a lifeform repaint that was held back
  } else if (moved) {
    renderer.present();
  }
  dirty = moved = false;
}
requestAnimationFrame(frame);

// ---------- Input ----------
els.btnNew.addEventListener('click', openNewPlanet);
els.newPlanetForm.addEventListener('submit', (e) => { e.preventDefault(); startNewPlanet(); });
els.btnCloseNewPlanet.addEventListener('click', closeNewPlanet);
els.newPlanetModal.addEventListener('pointerdown', (e) => { if (e.target === els.newPlanetModal) closeNewPlanet(); });
els.btnPlanetSettings.addEventListener('click', togglePlanetSettings);
els.btnClosePlanetSettings.addEventListener('click', closePlanetSettings);
els.planetSettingsModal.addEventListener('pointerdown', (e) => { if (e.target === els.planetSettingsModal) closePlanetSettings(); });
els.btnTitleScreen.addEventListener('click', backToMenu);
els.naturalDisasters.addEventListener('change', () => {
  if (world) world.naturalPulses = els.naturalDisasters.checked;
});
els.btnToggleEvents.addEventListener('click', () => {
  const expanded = els.panelEvents.classList.toggle('expanded');
  els.btnToggleEvents.setAttribute('aria-expanded', String(expanded));
  els.btnToggleEvents.setAttribute('aria-label', expanded ? 'Collapse event history' : 'Expand event history');
  els.btnToggleEvents.textContent = expanded ? '−' : '+';
});
els.btnAtmosphere.addEventListener('click', () => atmosphereModal.toggle());
els.btnDisasters.addEventListener('click', () => {
  const open = els.disasterSubmenu.classList.toggle('hidden') === false;
  els.btnDisasters.setAttribute('aria-expanded', String(open));
});
els.btnVolcano.addEventListener('click', () => {
  if (world) { Pulse.spawnRandom(world, 'volcano'); dirty = true; }
});
els.btnImpact.addEventListener('click', () => {
  if (world) { Pulse.spawnRandom(world, 'impact'); dirty = true; }
});
els.btnMagnifier.addEventListener('click', () => {
  magnifierActive = !magnifierActive;
  els.btnMagnifier.setAttribute('aria-pressed', String(magnifierActive));
  els.map.classList.toggle('magnifier-active', magnifierActive);
  els.hover.classList.add('hidden');
});
els.btnPause.addEventListener('click', () => setRunning(false));
els.speedButtons.forEach((button) => {
  button.addEventListener('click', () => setSpeed(Number(button.dataset.speed)));
});
els.viewButtons.forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
// Drop focus after clicking a button so the Space shortcut doesn't also "press" it.
document.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => b.blur()));

function updateHover(e) {
  if (!world || !magnifierActive) return;
  const rect = els.map.getBoundingClientRect();
  if (e.clientX < rect.left || e.clientX >= rect.right || e.clientY < rect.top || e.clientY >= rect.bottom) return;
  const [sx, sy] = canvasPoint(e, rect);
  const cell = renderer.pick(sx, sy);
  if (cell) {
    const { x, y } = cell;
    els.hover.textContent = describeCell(x, y);
    els.hover.append(...describeLife(x, y));
    els.hover.classList.remove('hidden');
    const columnRect = els.mapColumn.getBoundingClientRect();
    const left = e.clientX - columnRect.left + 16;
    const top = e.clientY - columnRect.top + 16;
    els.hover.style.left = Math.min(left, columnRect.width - els.hover.offsetWidth - 8) + 'px';
    els.hover.style.top = Math.min(top, columnRect.height - els.hover.offsetHeight - 8) + 'px';
  } else {
    els.hover.classList.add('hidden');
  }
}

// A pointer position in canvas pixels.
function canvasPoint(e, rect = els.map.getBoundingClientRect()) {
  return [(e.clientX - rect.left) * els.map.width / rect.width, (e.clientY - rect.top) * els.map.height / rect.height];
}
els.map.addEventListener('pointermove', updateHover);
els.map.addEventListener('mouseleave', () => {
  els.hover.textContent = '';
  els.hover.classList.add('hidden');
});

// ---------- Zoom ----------
function updateZoomLabel() {
  els.btnZoom.textContent = renderer.zoom + '×';
}

// Moves `step` places along Config.ZOOMS, keeping canvas point (sx, sy) still.
function zoomBy(step, sx, sy) {
  if (!world) return;
  const zooms = Config.ZOOMS;
  const next = zooms[Math.max(0, Math.min(zooms.length - 1, zooms.indexOf(renderer.zoom) + step))];
  if (next === renderer.zoom) return;
  renderer.zoomAt(next, sx, sy);
  updateZoomLabel();
  els.hover.classList.add('hidden');
  moved = true;
}

// Trackpads send many tiny wheel deltas, so add them up until they amount to one notch.
let wheelSum = 0;
els.map.addEventListener('wheel', (e) => {
  e.preventDefault();
  wheelSum += e.deltaMode ? e.deltaY * 40 : e.deltaY;
  if (Math.abs(wheelSum) < 50) return;
  zoomBy(wheelSum < 0 ? 1 : -1, ...canvasPoint(e));
  wheelSum = 0;
}, { passive: false });

// The button steps through the zoom levels and back to 1x.
els.btnZoom.addEventListener('click', () => {
  const last = renderer.zoom === Config.ZOOMS[Config.ZOOMS.length - 1];
  zoomBy(last ? -Config.ZOOMS.length : 1);
});

// Click and drag to spin the planet east-west (and, zoomed in, to look north and south).
let lastDragX = 0, lastDragY = 0, lastDragTime = 0;
els.map.addEventListener('pointerdown', (e) => {
  if (!world || e.button !== 0) return;
  dragging = true;
  spinVelocity = 0;
  lastDragX = e.clientX;
  lastDragY = e.clientY;
  lastDragTime = performance.now();
  els.map.setPointerCapture(e.pointerId);
  els.map.classList.add('dragging');
});
els.map.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const now = performance.now();
  const rect = els.map.getBoundingClientRect();
  const scale = els.map.width / rect.width;
  const dx = (e.clientX - lastDragX) * scale;
  const dCells = dx / renderer.scale / (Config.TILE_W / 2);
  renderer.pan(dx, (e.clientY - lastDragY) * scale);
  const dt = (now - lastDragTime) / 1000;
  if (dt > 0) spinVelocity = 0.6 * spinVelocity + 0.4 * (dCells / dt); // smoothed flick speed
  lastDragX = e.clientX;
  lastDragY = e.clientY;
  lastDragTime = now;
  moved = true;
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
  if (e.key === 'Escape' && !els.newPlanetModal.classList.contains('hidden')) { closeNewPlanet(); return; }
  if (e.key === 'Escape' && atmosphereModal.isOpen) { atmosphereModal.close(); return; }
  if (e.key === 'Escape' && !els.planetSettingsModal.classList.contains('hidden')) { closePlanetSettings(); return; }
  if (!world || els.game.classList.contains('hidden')) return;
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); setRunning(!running); }
  else if (e.key === '.') { stepWorld(world); dirty = true; }
  else if (e.key === '+' || e.key === '=') zoomBy(1);
  else if (e.key === '-') zoomBy(-1);
});
