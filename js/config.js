// All the tunable numbers live here. Tweak them and refresh.

const Config = {
  // --- World size & display ---
  WIDTH: 96,
  HEIGHT: 48,
  CELL_SIZE: 10,                 // canvas pixels per cell (the CSS scales the canvas to fit the page)

  SPIN_FRICTION: 3,              // how quickly a flicked planet slows down (higher = stops sooner)

  // --- Time ---
  YEARS_PER_TICK: 100000,
  SPEEDS: [1, 10, 100, 1000],    // ticks per second, mapped to speed buttons 1-4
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
  OLR_A: 203.3,                  // W/m^2: heat radiated at 0 C by a planet with today's gases
  OLR_B: 2.09,                   // W/m^2 per degree C: extra heat radiated per degree (water vapour feedback included)
  HEAT_DIFFUSION: 0.65,          // W/m^2 per degree C: how well air and sea carry heat poleward (higher = flatter poles)
  CO2_REF_PRESSURE: 0.00028,     // bar of CO2 (280 ppm of a 1 bar sky) that OLR_A already assumes
  CH4_REF_PRESSURE: 7e-7,        // bar of CH4 (700 ppb of a 1 bar sky) that OLR_A already assumes
  MAX_GREENHOUSE_LOSS: 40,       // W/m^2: floor on how much cooling a thin CO2 atmosphere can cause
  LAPSE_TEMP: 40,                // degrees C lost going from sea level to the highest peak

  // --- Albedo (Mirror; see albedo.js) ---
  // Each cell reflects according to what is on it, under a constant deck of cloud.
  // The player's control moves all four surface values together (see Albedo.controlled).
  SURFACE_ALBEDO: 0.25,          // bare land; also the control's default setting
  OCEAN_ALBEDO: 0.06,            // open water is dark
  SEA_ICE_ALBEDO: 0.55,          // ice over water
  SNOW_ALBEDO: 0.7,              // ice and snow over land
  CLOUD_ALBEDO: 0.23,            // a fixed cloud deck until Breeze brings real clouds (with the values above, an ocean planet reflects 0.30)
  ICE_FORM_TEMP: -12,            // degrees C: a bare cell colder than this freezes over
  ICE_MELT_TEMP: -7,             // degrees C: an icy cell stays frozen until warmer than this
  ICE_MAX_PASSES: 60,            // safety cap on the ice-albedo solve (a runaway freeze advances about one latitude band a pass)
  SNOWBALL_ICE: 0.85,            // share of the surface under ice that counts as a snowball planet...
  SNOWBALL_THAW: 0.5,            // ...until it falls back below this

  // --- Starting atmosphere, in bar (partial pressures) ---
  // A young, oxygen-free world: mostly nitrogen, some CO2 (volcanoes add much more before the
  // oceans form), and a little methane. Methane is held fixed for now; a methane and oxygen
  // cycle is a later step.
  INITIAL_ATMOSPHERE: { N2: 0.8, O2: 0, CO2: 0.1, CH4: 0.00005 },

  // --- Carbon cycle (see carbon.js) ---
  VOLCANIC_CO2: 0.07,             // bar of CO2 outgassed per million years (a stand-in until tectonics drives it)
  WEATHERING_REF_PRESSURE: 0.00028, // bar of CO2 at which weathering exactly balances outgassing...
  WEATHERING_REF_TEMP: 16.7,      // ...when the sea-level mean temperature is this many degrees C
  WEATHERING_CO2_EXPONENT: 0.3,   // weathering speeds up with CO2 as (CO2 / reference) ^ this
  WEATHERING_TEMP_SCALE: 13.7,    // degrees C of warming that multiplies weathering by e (about 2.7)
  WEATHERING_MAX_BOOST: 30,       // cap on how much heat can speed up weathering
  OCEAN_CARBON_RATIO: 50,         // a full ocean holds this many times the carbon in the air above it
  LIFE_BURIAL: 0.2,               // share of volcanic output that a fully colonised ocean buries as organic carbon
  LIFE_BURIAL_HALF_PRESSURE: 0.0001, // bar of CO2 at which life's burial runs at half speed (thin air starves it)

  // --- Oceans ---
  BOIL_TEMP: 100,                 // above this global mean, no liquid water
  FULL_OCEAN_TEMP: 50,            // at or below this global mean, oceans reach their maximum
  OCEAN_HYSTERESIS: 5,            // degrees C: oceans that already exist survive this far above BOIL_TEMP
  RUNAWAY_FLUX: 280,              // W/m^2 of absorbed sunlight above which the oceans are lost (the moist-greenhouse limit; Earth absorbs ~238)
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
