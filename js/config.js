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

  // --- Formation (stand-in for the future giant-impact sandbox; see formation.js) ---
  FORMATION_MASS: 1,             // Earth masses
  FORMATION_RADIUS: 1,           // Earth radii
  MOON_MASS: 0.0123,             // Earth masses
  MOON_DISTANCE: 60.3,           // Earth radii
  CORE_HEAT_TIME_CONSTANT: 300e6, // years; core heat decays as exp(-year / this)
  CORE_HEAT_TEMP: 400,            // degrees C added to every cell at core heat = 100%

  // --- Sol and orbit ---
  SOLAR_CONSTANT: 1361,          // W/m^2 at Earth today; scaled by Sol's brightness at the planet's age
  SOL_AGE_NOW: 4.57e9,           // years: where "today" falls on Sol's brightening curve
  AXIAL_TILT: 23.5,              // degrees

  // --- Climate (energy balance; see atmosphere.js) ---
  BASE_ALBEDO: 0.3,              // starting global albedo (also the player's albedo control)
  OLR_A: 203.3,                  // W/m^2: heat radiated at 0 C by a planet with today's gases
  OLR_B: 2.09,                   // W/m^2 per degree C: extra heat radiated per degree (water vapour feedback included)
  HEAT_DIFFUSION: 0.65,          // W/m^2 per degree C: how well air and sea carry heat poleward (higher = flatter poles)
  CO2_REF_PPM: 280,              // CO2 level that OLR_A already assumes
  CH4_REF_PPB: 700,              // CH4 level that OLR_A already assumes
  MAX_GREENHOUSE_LOSS: 40,       // W/m^2: floor on how much cooling a thin CO2 atmosphere can cause
  LAPSE_TEMP: 40,                // degrees C lost going from sea level to the highest peak

  // --- Starting atmosphere, in bar (partial pressures) ---
  // A young, oxygen-free world: mostly nitrogen, with plenty of CO2 and some methane to
  // offset the faint young Sun. Composition is fixed until the carbon cycle arrives.
  INITIAL_ATMOSPHERE: { N2: 0.8, O2: 0, CO2: 0.01, CH4: 0.0002 },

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

  // --- History graph ---
  HISTORY_MAX_POINTS: 1200,       // when exceeded, the graph keeps every other point
};
