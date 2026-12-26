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
  Pulse.step(world);      // the veil fades, then any natural volcano or meteor of this tick arrives
  updateCarbon(world);    // first, so the temperature below matches the CO2 that is left
  updateClimate(world);
  updateIceEvents(world);
  updateOceans(world);
  updateBreeze(world);    // wind, rain and cloud maps; next tick's carbon cycle and albedo read them
  updateLife(world);
  recordHistory(world);
}

// ---------- Climate ----------
// Each latitude row gets a sea-level temperature from the energy balance in atmosphere.js
// (Sol's brightness, axial tilt, each row's albedo, greenhouse gases, heat carried poleward).
// Leftover core heat is added on top. Each cell then cools with altitude.
// Leftover core heat in degrees C, added to every cell. Also refreshes world.coreHeat (1 -> 0).
function coreTemperature(world) {
  const core = world.formation.coreHeat;
  world.coreHeat = Math.exp(-world.year / core.timeConstant);
  world.coreTemp = world.coreHeat * core.temp;
  return world.coreTemp;
}

function updateClimate(world) {
  const { w, h, bandTemp, bandAlbedo, nextBandAlbedo } = world;

  const coreTemp = coreTemperature(world);

  world.luminosity = Atmosphere.luminosity(world.year);
  world.solarConstant = Config.SOLAR_CONSTANT * world.luminosity;
  world.greenhouse = Atmosphere.forcing(world.atmo);

  const sky = {
    solarConstant: world.solarConstant,
    albedo: bandAlbedo,                  // refreshed below as the ice changes
    tilt: Config.AXIAL_TILT,
    // The ice is decided in a climate that feels only part of any aerosol or dust veil (PULSE_ICE_RESPONSE);
    // the temperatures we keep are solved afterwards with the whole veil (see below).
    forcing: world.greenhouse.total + world.pulse.forcing * Config.PULSE_ICE_RESPONSE,
  };
  const seaFloor = Math.max(world.seaLevel, 0); // altitude is measured above the sea once there is one

  // Ice and temperature depend on each other (ice reflects, so it chills; chill makes ice). Start
  // from last tick's ice and repeat "solve the temperatures, then see which cells freeze or thaw"
  // until the ice agrees with the temperatures it makes. Each pass can only push the ice one way
  // (see Albedo.step), so this always settles, and normally in one or two passes.
  Albedo.refresh(world);
  Albedo.bandAlbedos(world);
  world.iceStart.set(world.ice);         // thresholds are judged against the ice we began the tick with
  let mode = 0;
  let settled = false;
  for (let pass = 0; pass < Config.ICE_MAX_PASSES; pass++) {
    Atmosphere.solveBandTemps(bandTemp, h, sky);
    const { gained, lost } = Albedo.step(world, coreTemp, seaFloor, mode);
    if (gained + lost === 0) { settled = true; break; }
    if (mode === 0) mode = gained >= lost ? 1 : -1;
    bandAlbedo.set(nextBandAlbedo);
  }
  if (!settled) {
    // Out of passes while a freeze or thaw was still spreading. Settle the temperatures for the
    // ice we have; the next tick carries on from there.
    Atmosphere.solveBandTemps(bandTemp, h, sky);
    Albedo.step(world, coreTemp, seaFloor, 2);
  }
  if (world.pulse.forcing !== 0 && Config.PULSE_ICE_RESPONSE < 1) {
    // A veil of aerosols or dust is in the sky. The ice above answered to only part of its chill;
    // the air and sea feel all of it, so solve the temperatures again with the whole veil and the
    // ice as it stands (ice is left alone: mode 2).
    sky.forcing = world.greenhouse.total + world.pulse.forcing;
    Atmosphere.solveBandTemps(bandTemp, h, sky);
    Albedo.step(world, coreTemp, seaFloor, 2);
  }

  // Totals. Bigger rows near the equator count for more.
  const { cosCenter, areaSum, sun } = Atmosphere.geometry(h);
  let tempSum = 0, iceSum = 0, absorbed = 0, incident = 0;
  for (let y = 0; y < h; y++) {
    tempSum += (world.rowTemp[y] / w) * cosCenter[y];
    iceSum += (world.rowIce[y] / w) * cosCenter[y];
    incident += sun[y] * cosCenter[y];
    absorbed += sun[y] * (1 - bandAlbedo[y]) * cosCenter[y];
  }
  world.meanTemp = tempSum / areaSum;
  world.iceFraction = iceSum / areaSum;
  world.absorbedFlux = absorbed / areaSum;
  world.planetaryAlbedo = 1 - absorbed / incident;   // sunlight-weighted, so it satisfies absorbed = S/4 * (1 - albedo)
  world.wetFlux = world.solarConstant / 4 * (1 - Albedo.wetAlbedo(world));
  world.equatorTemp = (bandTemp[h / 2 - 1] + bandTemp[h / 2]) / 2 + coreTemp;
  world.poleTemp = (bandTemp[0] + bandTemp[h - 1]) / 2 + coreTemp;
}

// Notes the big moments of the ice: the first caps, a planet frozen over, and the thaw.
function updateIceEvents(world) {
  const f = world.iceFraction;
  if (!world.iceSeen && f > 0.02) {
    world.iceSeen = true;
    world.logEvent('Ice begins to cover the surface.');
  }
  if (!world.snowball && f >= Config.SNOWBALL_ICE) {
    world.snowball = true;
    world.logEvent('The planet has frozen over. A snowball world. Volcanic CO₂ starts piling up over the ice.');
  } else if (world.snowball && f <= Config.SNOWBALL_THAW) {
    world.snowball = false;
    world.logEvent('The ice is retreating. The snowball has thawed.');
  }
}

// Keeps a thinned-out record of temperatures for the atmosphere graph. Once the record is
// full, every other point is dropped and the sampling interval doubles.
//
// A pulse can come and go within one sampling interval, and thinning would lose it. So two series
// keep the extreme of each interval instead of a single reading: `low` (the coldest global mean)
// and `veil` (the strongest cooling of the aerosol and dust veil, the most negative number).
// When two intervals merge they keep the more extreme of the two.
function recordHistory(world) {
  const hist = world.history;
  hist.windowLow = Math.min(hist.windowLow, world.meanTemp);
  hist.windowVeil = Math.min(hist.windowVeil, world.pulse.forcing);
  const keep = hist.ticks % hist.stride === 0;
  hist.ticks++;
  if (!keep) return;
  hist.year.push(world.year);
  hist.mean.push(world.meanTemp);
  hist.equator.push(world.equatorTemp);
  hist.pole.push(world.poleTemp);
  hist.co2.push(world.atmo.pCO2);
  hist.ocean.push(world.carbon.ocean);
  hist.albedo.push(world.planetaryAlbedo);
  hist.ice.push(world.iceFraction);
  hist.low.push(hist.windowLow);
  hist.veil.push(hist.windowVeil);
  hist.windowLow = Infinity;
  hist.windowVeil = 0;
  if (hist.year.length > Config.HISTORY_MAX_POINTS) {
    for (const key of ['year', 'mean', 'equator', 'pole', 'co2', 'ocean', 'albedo', 'ice']) hist[key] = hist[key].filter((_, i) => i % 2 === 0);
    for (const key of ['low', 'veil']) {
      const pairs = [];
      for (let i = 0; i < hist[key].length; i += 2) pairs.push(Math.min(hist[key][i], hist[key][i + 1] ?? Infinity));
      hist[key] = pairs;
    }
    hist.stride *= 2;
  }
}

// After something changes the climate between ticks (the player sets off a pulse while the game is
// paused), brings the newest graph point up to date so the change shows at once. Does nothing when
// the newest point belongs to an earlier year (a thinned record); the change shows at the next sample.
function noteHistory(world) {
  const hist = world.history;
  hist.windowLow = Math.min(hist.windowLow, world.meanTemp);
  hist.windowVeil = Math.min(hist.windowVeil, world.pulse.forcing);
  const n = hist.year.length;
  if (n === 0 || hist.year[n - 1] !== world.year) return;
  hist.mean[n - 1] = world.meanTemp;
  hist.equator[n - 1] = world.equatorTemp;
  hist.pole[n - 1] = world.poleTemp;
  hist.co2[n - 1] = world.atmo.pCO2;
  hist.ocean[n - 1] = world.carbon.ocean;
  hist.albedo[n - 1] = world.planetaryAlbedo;
  hist.ice[n - 1] = world.iceFraction;
  hist.low[n - 1] = Math.min(hist.low[n - 1], world.meanTemp);
  hist.veil[n - 1] = Math.min(hist.veil[n - 1], world.pulse.forcing);
}

// ---------- Oceans ----------
// Once the planet is cool enough, water slowly accumulates. We express the amount of water
// as "fraction of cells underwater" and convert it to a sea level using the height histogram.
// Two things keep a planet dry: a surface too hot for liquid water, or too much absorbed
// sunlight. Past about 280 W/m^2 a planet with oceans cannot radiate heat away as fast as it
// takes it in (water vapour blankets it), so the oceans boil off: the runaway greenhouse
// (Simpson-Nakajima limit). That depends on the Sun and the surface albedo, not on core heat or
// CO2. It is judged for the planet *with* its ocean (world.wetFlux), so losing the ocean, which
// makes the planet brighter, cannot talk the planet into growing it back.
function updateOceans(world) {
  let target = 0;
  if (world.wetFlux < Config.RUNAWAY_FLUX) {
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
  if (world.seaLevel > world.oceanSea) world.oceanSea = world.seaLevel; // the highest the sea has stood

  if (!world.oceansFormed && world.seaLevel >= 0) {
    world.oceansFormed = true;
    if (world.oceanYear < 0) world.oceanYear = world.year; // the weathering clock starts with the first rain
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
  //
  // Life is hardy: a cell in water that is too hot or too cold is not wiped out at once. Each tick it
  // survives with chance LIFE_STRESS_SURVIVAL (and does not spread), so a short deep freeze or heat
  // spike (an impact winter, say) leaves a thinned-out remnant that can recolonise. A cell whose
  // water is gone dies immediately. This only helps against episodes of a few ticks; a long
  // snowball still kills everything.
  world.lifeNext.set(world.life);
  for (let i = 0; i < n; i++) {
    const roll = world.stressRand(); // always one draw per cell, so the stream never depends on who is stressed
    if (!world.life[i]) continue;
    if (!lifeCanLive(world, i)) {
      if (!isWater(world, i) || roll >= Config.LIFE_STRESS_SURVIVAL) world.lifeNext[i] = 0;
      continue; // a stressed survivor holds on but does not spread
    }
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
