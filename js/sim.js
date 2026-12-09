// The simulation. One call to stepWorld() advances the planet by YEARS_PER_TICK.
//
// Each system is its own small function that reads and writes the World's layers.
// To add a new system (rainfall, atmosphere, erosion, ...), write another function
// and call it from stepWorld() in the order it should run.

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function stepWorld(world) {
  world.year += Config.YEARS_PER_TICK;
  updateCarbon(world);    // first, so the temperature below matches the CO2 that is left
  updateClimate(world);
  updateOceans(world);
  updateLife(world);
  recordHistory(world);
}

// ---------- Climate ----------
// Each latitude row gets a sea-level temperature from the energy balance in atmosphere.js
// (Sol's brightness, axial tilt, albedo, greenhouse gases, heat carried poleward). Leftover
// core heat is added on top. Each cell then cools with altitude.
// Leftover core heat in degrees C, added to every cell. Also refreshes world.coreHeat (1 -> 0).
function coreTemperature(world) {
  const core = world.formation.coreHeat;
  world.coreHeat = Math.exp(-world.year / core.timeConstant);
  world.coreTemp = world.coreHeat * core.temp;
  return world.coreTemp;
}

function updateClimate(world) {
  const { w, h, height, temp, bandTemp } = world;

  const coreTemp = coreTemperature(world);

  world.luminosity = Atmosphere.luminosity(world.year);
  world.solarConstant = Config.SOLAR_CONSTANT * world.luminosity;
  world.greenhouse = Atmosphere.forcing(world.atmo);

  Atmosphere.solveBandTemps(bandTemp, h, {
    solarConstant: world.solarConstant,
    albedo: world.albedo,
    tilt: Config.AXIAL_TILT,
    forcing: world.greenhouse.total,
  });

  const seaFloor = Math.max(world.seaLevel, 0); // altitude is measured above the sea once there is one
  const { cosCenter, areaSum } = Atmosphere.geometry(h);

  let weighted = 0;
  for (let y = 0; y < h; y++) {
    const rowBase = bandTemp[y] + coreTemp;
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const above = Math.max(0, height[i] - seaFloor);
      const t = rowBase - (above / 255) * Config.LAPSE_TEMP;
      temp[i] = t;
      rowSum += t;
    }
    weighted += (rowSum / w) * cosCenter[y]; // bigger rows near the equator count for more
  }
  world.meanTemp = weighted / areaSum;
  world.absorbedFlux = world.solarConstant / 4 * (1 - world.albedo);
  world.equatorTemp = (bandTemp[h / 2 - 1] + bandTemp[h / 2]) / 2 + coreTemp;
  world.poleTemp = (bandTemp[0] + bandTemp[h - 1]) / 2 + coreTemp;
}

// Keeps a thinned-out record of temperatures for the atmosphere graph. Once the record is
// full, every other point is dropped and the sampling interval doubles.
function recordHistory(world) {
  const hist = world.history;
  const keep = hist.ticks % hist.stride === 0;
  hist.ticks++;
  if (!keep) return;
  hist.year.push(world.year);
  hist.mean.push(world.meanTemp);
  hist.equator.push(world.equatorTemp);
  hist.pole.push(world.poleTemp);
  hist.co2.push(world.atmo.pCO2);
  if (hist.year.length > Config.HISTORY_MAX_POINTS) {
    for (const key of ['year', 'mean', 'equator', 'pole', 'co2']) hist[key] = hist[key].filter((_, i) => i % 2 === 0);
    hist.stride *= 2;
  }
}

// ---------- Oceans ----------
// Once the planet is cool enough, water slowly accumulates. We express the amount of water
// as "fraction of cells underwater" and convert it to a sea level using the height histogram.
// Two things keep a planet dry: a surface too hot for liquid water, or too much absorbed
// sunlight. Past about 280 W/m^2 a planet with oceans cannot radiate heat away as fast as it
// takes it in (water vapour blankets it), so the oceans boil off: the runaway greenhouse
// (Simpson-Nakajima limit). That depends on the Sun and the albedo, not on core heat or CO2.
function updateOceans(world) {
  let target = 0;
  if (world.absorbedFlux < Config.RUNAWAY_FLUX) {
    if (world.meanTemp < Config.BOIL_TEMP) {
      const progress = (Config.BOIL_TEMP - world.meanTemp) / (Config.BOIL_TEMP - Config.FULL_OCEAN_TEMP);
      target = Config.MAX_OCEAN_FRACTION * clamp(progress, 0, 1);
    } else if (world.meanTemp < Config.BOIL_TEMP + Config.OCEAN_HYSTERESIS) {
      // Just above boiling: existing oceans hold. Without this, an ocean's own effect on the
      // temperature (altitude measured from the new sea level, CO2 dissolving) can flip it
      // straight back to "too hot" and the sea flickers on and off.
      target = world.oceanFraction;
    }
  }
  const diff = target - world.oceanFraction;
  world.oceanFraction += clamp(diff, -Config.OCEAN_RATE, Config.OCEAN_RATE);
  world.seaLevel = seaLevelFor(world.oceanFraction, world.cumHist, world.w * world.h);

  if (!world.oceansFormed && world.seaLevel >= 0) {
    world.oceansFormed = true;
    world.logEvent('The planet has cooled enough for water to condense. Oceans begin to form.');
  } else if (world.oceansFormed && world.seaLevel < 0) {
    world.oceansFormed = false;
    world.logEvent('The oceans have boiled away.');
  }
}

// Lowest sea level that floods at least `fraction` of all cells (-1 means no water).
function seaLevelFor(fraction, cumHist, cellCount) {
  if (fraction <= 0) return -1;
  const needed = fraction * cellCount;
  for (let level = 0; level < 256; level++) {
    if (cumHist[level] >= needed) return level;
  }
  return 255;
}

// ---------- Life ----------
function isWater(world, i) {
  return world.seaLevel >= 0 && world.height[i] <= world.seaLevel;
}

function lifeCanLive(world, i) {
  const t = world.temp[i];
  return isWater(world, i) && t > Config.LIFE_MIN_TEMP && t < Config.LIFE_MAX_TEMP;
}

function randomNeighbor(world, i) {
  const { w, h } = world;
  const x = i % w, y = (i / w) | 0;
  const dir = Math.floor(world.rand() * 4);
  let nx = x, ny = y;
  if (dir === 0) nx = (x + 1) % w;               // east-west wraps around the planet
  else if (dir === 1) nx = (x - 1 + w) % w;
  else if (dir === 2) ny = Math.min(h - 1, y + 1); // north-south stops at the poles
  else ny = Math.max(0, y - 1);
  return ny * w + nx;
}

function updateLife(world) {
  const n = world.w * world.h;

  // Phase 1: wait for the right conditions, then life appears somewhere in the water.
  if (!world.lifeEmerged) {
    if (world.oceanFraction >= Config.LIFE_MIN_OCEAN && world.rand() < Config.LIFE_EMERGE_CHANCE) {
      for (let tries = 0; tries < 200; tries++) {
        const i = Math.floor(world.rand() * n);
        if (lifeCanLive(world, i)) {
          world.life[i] = 1;
          world.lifeEmerged = true;
          world.logEvent('Life emerges.');
          break;
        }
      }
    }
    world.lifeCount = world.lifeEmerged ? 1 : 0;
    return;
  }

  // Phase 2: life spreads to neighboring water cells and dies where conditions turn bad.
  // We write into a copy (lifeNext) so the update order of cells doesn't bias the result.
  world.lifeNext.set(world.life);
  for (let i = 0; i < n; i++) {
    if (!world.life[i]) continue;
    if (!lifeCanLive(world, i)) { world.lifeNext[i] = 0; continue; }
    if (world.rand() < Config.LIFE_SPREAD_CHANCE) {
      const j = randomNeighbor(world, i);
      if (lifeCanLive(world, j)) world.lifeNext[j] = 1;
    }
  }
  [world.life, world.lifeNext] = [world.lifeNext, world.life];

  let count = 0;
  for (let i = 0; i < n; i++) count += world.life[i];
  world.lifeCount = count;

  if (count === 0) {
    world.lifeEmerged = false; // conditions may allow life to try again later
    world.logEvent('All life has died out.');
  }
}
