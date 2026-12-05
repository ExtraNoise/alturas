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
  updateClimate(world);
  updateOceans(world);
  updateLife(world);
}

// ---------- Climate ----------
// Cell temperature = latitude baseline - albedo effect - altitude cooling + leftover core heat.
function updateClimate(world) {
  const { w, h, height, temp } = world;

  world.coreHeat = Math.exp(-world.year / Config.CORE_HEAT_TIME_CONSTANT);
  const coreTemp = world.coreHeat * Config.CORE_HEAT_TEMP;
  const albedoCooling = (world.albedo - Config.BASE_ALBEDO) * Config.ALBEDO_TEMP_PER_UNIT;
  const seaFloor = Math.max(world.seaLevel, 0); // altitude is measured above the sea once there is one

  let sum = 0;
  for (let y = 0; y < h; y++) {
    const lat = Math.sin(Math.PI * (y + 0.5) / h); // 0 at the poles, 1 at the equator
    const rowBase = Config.POLE_TEMP + (Config.EQUATOR_TEMP - Config.POLE_TEMP) * lat
                    - albedoCooling + coreTemp;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const above = Math.max(0, height[i] - seaFloor);
      const t = rowBase - (above / 255) * Config.LAPSE_TEMP;
      temp[i] = t;
      sum += t;
    }
  }
  world.meanTemp = sum / (w * h);
}

// ---------- Oceans ----------
// Once the planet is cool enough, water slowly accumulates. We express the amount of water
// as "fraction of cells underwater" and convert it to a sea level using the height histogram.
function updateOceans(world) {
  let target = 0;
  if (world.meanTemp < Config.BOIL_TEMP) {
    const progress = (Config.BOIL_TEMP - world.meanTemp) / (Config.BOIL_TEMP - Config.FULL_OCEAN_TEMP);
    target = Config.MAX_OCEAN_FRACTION * clamp(progress, 0, 1);
  }
  const diff = target - world.oceanFraction;
  world.oceanFraction += clamp(diff, -Config.OCEAN_RATE, Config.OCEAN_RATE);
  world.seaLevel = seaLevelFor(world.oceanFraction, world.cumHist, world.w * world.h);

  if (!world.oceansFormed && world.seaLevel >= 0) {
    world.oceansFormed = true;
    world.logEvent('The planet has cooled enough for water to condense. Oceans begin to form.');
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
