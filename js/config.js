// All the tunable numbers live here. Tweak them and refresh.

const Config = {
  // --- World size & display ---
  WIDTH: 96,
  HEIGHT: 48,
  CELL_SIZE: 10,                 // canvas pixels per cell (the CSS scales the canvas to fit the page)

  SPIN_FRICTION: 3,              // how quickly a flicked planet slows down (higher = stops sooner)

  // --- Time ---
  YEARS_PER_TICK: 100000,
  SPEEDS: [1, 10, 100, 1000],    // ticks per second, shown in the speed dropdown
  MAX_TICKS_PER_FRAME: 250,      // safety cap so a slow machine can't freeze the page

  // --- Terrain generation ---
  TERRAIN_BASE_FREQ: 0.06,       // lower = bigger continents
  TERRAIN_OCTAVES: 5,

  // --- Climate ---
  CORE_HEAT_TIME_CONSTANT: 300e6, // years; core heat decays as exp(-year / this)
  CORE_HEAT_TEMP: 400,            // degrees C added to every cell at core heat = 100%
  BASE_ALBEDO: 0.3,
  ALBEDO_TEMP_PER_UNIT: 100,      // degrees C lost per +1.0 albedo (relative to BASE_ALBEDO)
  POLE_TEMP: -30,                 // baseline surface temp at the poles (sea level, no core heat)
  EQUATOR_TEMP: 32,               // ...and at the equator
  LAPSE_TEMP: 40,                 // degrees C lost going from sea level to the highest peak

  // --- Oceans ---
  BOIL_TEMP: 100,                 // above this global mean, no liquid water
  FULL_OCEAN_TEMP: 50,            // at or below this global mean, oceans reach their maximum
  MAX_OCEAN_FRACTION: 0.7,        // fraction of cells that end up underwater
  OCEAN_RATE: 0.002,              // max change in ocean fraction per tick

  // --- Life ---
  LIFE_MIN_OCEAN: 0.2,            // life can't start until oceans cover this much
  LIFE_EMERGE_CHANCE: 0.002,      // per tick, once conditions are right
  LIFE_SPREAD_CHANCE: 0.05,       // per life cell per tick: try to colonize a neighbor
  LIFE_MIN_TEMP: -2,              // degrees C
  LIFE_MAX_TEMP: 60,
};
