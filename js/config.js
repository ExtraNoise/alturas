// All the tunable numbers live here. Tweak them and refresh.

const Config = {
  // --- World size & display ---
  WIDTH: 100,
  HEIGHT: 48,
  // ---------- Map drawing (Tilt). View only: the simulation never reads these ----------
  VIEW_W: 1600,                  // map canvas size; at 1x it shows the whole planet
  VIEW_H: 800,
  TILE_W: 48,                    // dimetric tile, 2:1 (arctan(0.5), about 26.565 degrees)
  TILE_H: 24,
  SPRITE_H: 48,                  // biome and flora frames are TILE_W x this: the tile sits at the bottom, the rest is headroom
  FAUNA_W: 32,                   // fauna frames, bottom centre of the tile
  FAUNA_H: 64,
  SHEETS: {                      // art; null = placeholder colors (biomes) or nothing (lifeforms)
    biome: 'assets/spr_biomes.png', // one row, one frame per biome in Zones.TYPES order
    flora: 'assets/spr_flora.png',  // frames at the catalog's coordinates
    fauna: 'assets/spr_fauna.png',
  },
  LIFE_REDRAW_MS: 100,           // repaint at most this often when only lifeforms moved, or in a data view (keeps fast speeds smooth)
  ZOOMS: [1, 2, 4],              // zoom buttons: 1x fits the planet to the view (smoothed), 2x is art at 1:1, 4x at 2:1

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
  HEAT_DIFFUSION: 0.45,          // W/m^2 per degree C: how well air and sea carry heat poleward (higher = flatter poles). The textbook 0.65 gives a pole-to-equator gap of only about 28 C and no polar caps at today's Sun; 0.45 gives about 38 C and caps that persist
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
  CLOUD_ALBEDO: 0.23,            // the uniform cloud deck; with the values above an ice-free ocean planet reflects 0.30. Overcast moves clouds around but keeps the planet's albedo as if the deck were this even
  CLOUD_RH_MIN: 0.4,             // Overcast: relative humidity below which a cell is clear; cover rises linearly to full at saturation
  CLOUD_LOCAL_CONTRAST: 1,       // Overcast: 0 = the same cloud albedo along a latitude row, 1 = in proportion to cover within the row (each row's albedo is kept either way)
  CLOUD_MAX_ALBEDO: 0.7,         // Overcast: thickest cloud; contrast is eased in rows with few humid cells so no cell passes this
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
  WEATHERING_RAIN_HALF: 1,        // Downpour: land weathers as x / (x + this), x = a cell's rain relative to the ice-free land mean. Lower = saturates sooner (rainy coasts gain less, dry interiors lose less)
  WEATHERING_DRY_FLOOR: 0.15,     // Downpour: share of its weathering that land keeps with no rain at all (dew, groundwater), so bone-dry rock is never completely inert. Only a small safety net since Drizzle made the rain map smooth
  WEATHERING_RAIN_NORM: 0.66,       // Downpour: divides the rain weights so default planets average 1, i.e. weather as much as before (set from the calibration runs)
  OCEAN_CARBON_RATIO: 50,         // Fizz: under a thin sky, a full ocean at WEATHERING_REF_TEMP holds this many times the air's carbon
  OCEAN_CARBON_CAPACITY: 2,       // bar: the most a full ocean can hold (it saturates). Keeps a thaw from swallowing the CO2 that broke the ice
  OCEAN_SOLUBILITY_SCALE: 25,     // degrees C of cooling that multiplies what the sea holds by e
  OCEAN_TEMP_RELAX: 0.02,         // share of the way the deep sea's temperature moves toward the surface mean each tick (0.02 = about 5 My). Too quick and cold spells feed themselves
  OCEAN_SEAL_OPEN: 0.1,           // ice-free share of the sea below which air-sea exchange chokes off (0 open = sealed)
  CO2_THICK_PRESSURE: 0.2,        // bar of CO2 above which the extra thick-sky greenhouse starts (a settled default planet stays far below)
  CO2_THICK_FORCING: 7,           // W/m^2 for each e-fold above that, on top of the usual law. Sets how long a snowball lasts
  LIFE_BURIAL: 0.16,              // share of volcanic output that a fully colonised ocean buries as organic carbon (was 0.2; lowered with Lineage, whose life covers more sea, so the climate stays put)
  LIFE_BURIAL_HALF_PRESSURE: 0.0001, // bar of CO2 at which life's burial runs at half speed (thin air starves it)

  // --- Pulses (Pulse; see pulse.js) ---
  // A pulse is a sudden addition to the sky: CO2, aerosols (sulfate haze) or dust. CO2 joins the
  // air's CO2 and the usual sinks pull it down again. Aerosols and dust are held
  // as "optical depth" (how opaque the veil is) and fade away with the lifetimes below.
  //
  // Game-time stretch: real aerosols last a year or two and dust a few months, which a 100,000 year
  // tick cannot see at all. So the lifetimes here are counted in ticks, and an event is best read
  // as an episode of eruptions or fallout, not a single bang.
  AEROSOL_LIFETIME: 2,            // ticks for the haze to fall to 1/e (about 37%)
  DUST_LIFETIME: 1,               // ticks for dust to fall to 1/e
  AEROSOL_FORCING: 25,            // W/m^2 of cooling per unit of aerosol optical depth (Pinatubo: depth 0.15, about -4 W/m^2)
  DUST_FORCING: 50,               // W/m^2 of cooling per unit of dust optical depth (dust blocks sunlight more bluntly)
  PULSE_MAX_COOLING: 40,          // W/m^2: ceiling on how much a veil can cool. A short veil never lets the oceans fully respond (thermal inertia), so the cooling saturates instead of growing without limit
  PULSE_ICE_RESPONSE: 0,          // share of a veil's chill that sea ice and snow feel (0..1). Ice needs lasting cold to build, so a short veil chills the air and sea but leaves the ice alone. Even 0.05 nudges the ice up through its hysteresis band and it stays (thicker caps on cold young planets); at 1 a veil of only about 2 to 15 W/m2 (depending on age and seed) can lock a cold young planet (1.2 to 2.2 Gy) into a snowball
  PULSE_FLOOR: 0.001,             // optical depth below this is treated as clear sky
  PULSE_SIZE_JITTER: 0.35,         // each natural event is scaled by a random factor between 1 - this and 1 + this
  NATURAL_PULSES: true,           // volcanoes and meteors happen by themselves (the player can switch them off)

  // Event classes, smallest first. `rate` is the chance per tick of that class (natural events draw
  // from their own seeded random stream, so adding them does not change terrain or life).
  // co2 is bar of CO2 added to the air (for scale, volcanoes outgas 0.007 bar per tick
  // anyway); aerosol and dust are optical depth. `log: false` events are too small to note in the log.
  VOLCANO_CLASSES: [
    { id: 'eruption', name: 'Large eruption', co2: 0.002, aerosol: 0.3, rate: 0.01,   log: false },
    { id: 'super',    name: 'Supervolcano',   co2: 0.01,  aerosol: 0.8, rate: 0.0012, log: true },
    { id: 'flood',    name: 'Flood basalt',   co2: 0.08,  aerosol: 1.5, rate: 0.0002, log: true },
  ],
  IMPACT_CLASSES: [
    { id: 'small', name: 'Small meteor',     co2: 0,     dust: 0.15, aerosol: 0,   rate: 0.01,   log: false },
    { id: 'large', name: 'Large impact',     co2: 0.001, dust: 0.5, aerosol: 0.2, rate: 0.0008, log: true },
    { id: 'huge',  name: 'Mass-extinction impact', co2: 0.005, dust: 2, aerosol: 1, rate: 0.0001, log: true },
  ],

  // --- Wind and rain (Breeze; see breeze.js) ---
  // Temperature does not read wind or rain. Weathering reads where it rains (Downpour) and albedo reads where
  // the air is humid (Overcast).
  BREEZE_STRIDE: 10,              // ticks between updates (it is the costliest part of a tick; the climate barely moves in a million years)
  BREEZE_ITERATIONS: 24,          // relaxation steps per update; the moisture field starts from the last update's
  BREEZE_SPINUP_ITERATIONS: 150,  // the first update after oceans appear starts from nothing and needs more
  BREEZE_COURANT_X: 0.5,          // cells the strongest east-west wind moves moisture per iteration
  BREEZE_COURANT_Y: 0.5,          // the same for north-south wind (scaled by that wind's own strength)
  BREEZE_CC: 0.07,                // how fast what air can hold grows with temperature (Clausius-Clapeyron, about 7% per degree C)
  BREEZE_EVAPORATION: 0.25,       // share of the air's moisture deficit that wind over open water picks up per iteration (at wind strength 1)
  BREEZE_ICE_EVAPORATION: 0.1,    // sea ice evaporates this fraction as much as open water
  BREEZE_RAIN_RATE: 0.4,          // share of the excess humidity that falls per iteration
  BREEZE_LAND_RECYCLE: 0.6,       // share of the rain on land that evaporates straight back into the air
  BREEZE_RAIN_SOFTNESS: 0.1,      // Drizzle: width of the rain ramp, as a share of what the air can hold (0 = the old hard limit)
  BREEZE_RAIN_AVERAGING: 6,       // updates the rain map averages over (a share 1/this of each update; steadies it while the climate drifts)
  BREEZE_HADLEY_EDGE: 32,         // Updraft: latitude of the Hadley cell's edge (the subtropical dry belt) at the reference equator-to-pole contrast, degrees
  BREEZE_HADLEY_CONTRAST: 37,     // Updraft: that reference contrast, degrees C (today's Sun: about 29 C at the equator, -8 C at the poles); the edge grows with its square root
  BREEZE_BELT_RELAX: 0.3,         // Updraft: share of the way the belts move toward the climate's anchors each update (inertia, about 3 My)
  BREEZE_EDDY_MIX: 0.1,           // Updraft: share of the difference with each neighbour that eddies mix per iteration (smears the bands, conserves moisture)
  BREEZE_LAND_DRAG: 0.475,        // Updraft: wind over land as a share of the belt wind, before terrain acts (52.5% slower)
  BREEZE_BLOCK_POWER: 2,          // Updraft: shape of the blocking curve (blocked share = (rise / full-block rise) ^ this)
  BREEZE_BLOCK_RISE: 35,          // Gust: height gained per cell along the wind that blocks it completely (typical hills gain 5-15, steep ranges 20-37)
  BREEZE_RAIN_UNIT: 20400,        // mm per year for one unit of the model's rainfall rate (chosen so an Earth-like planet at today's Sun averages about 1000 mm)

  // --- Biomes (Zones; see zones.js) ---
  ZONE_MOLTEN_TEMP: 150,          // degrees C: a cell hotter than this is molten. The young planet starts at 340-400 C and crusts over by about 0.3 Gy, just before oceans form; the mountains (cooler by altitude) crust first
  ZONE_SAND_RAIN: 50,             // mm per year: ice-free land with less rain than this is sand, the rest is plain. Breeze's land rain is lumpy (dry interiors and rain shadows next to wet slopes and coasts), so 25 mm already makes about 30% of ice-free land sand, 50 mm about 35-45% and 100 mm about 45-55% (measured on 3 seeds at 1, 3 and 4.5 Gy)
  ZONE_ROCK_YEARS: 100e6,         // years of wind and rain after the first oceans before the lowest bare rock has weathered into sand or plain (it starts when the oceans form; with no weather, rock stays rock)
  ZONE_ROCK_HARDNESS: 30,         // height units above sea level that double the weathering time: high ground lasts longer (a cell at +30 needs 2x, at +60 needs 3x)
  ZONE_ROCK_PEAK: 80,             // height above sea level from which ground is bare rock for good (0.2 to 4% of the land, measured on 8 seeds). Until erosion exists (Erode), nothing wears the peaks down
  ZONE_SHALLOW_DEPTH: 20,         // height units below sea level: water this shallow or less is shallow water
  ZONE_OPEN_DEPTH: 30,            // ...down to this is open water; anything deeper is deep water
  ZONE_LIGHT_ANGLE: 120,          // Biome view hillshade: where the light comes from, degrees counter-clockwise from east on the screen (90 = straight up, 180 = left, so 120 is up and a little left)
  ZONE_LIGHT_ELEVATION: 45,       // degrees above the horizon (lower = longer shadows, more contrast)
  ZONE_RELIEF: 0.06,              // how steeply a slope of 1 height unit per cell tilts the ground for the light (bigger = more dramatic)
  ZONE_SHADE_STRENGTH: 0.4,        // how much the lighting darkens or brightens a color (0 = flat map)

  // --- Oceans ---
  BOIL_TEMP: 100,                 // above this global mean, no liquid water
  FULL_OCEAN_TEMP: 50,            // at or below this global mean, oceans reach their maximum
  OCEAN_HYSTERESIS: 5,            // degrees C: oceans that already exist survive this far above BOIL_TEMP
  RUNAWAY_FLUX: 280,              // W/m^2 of absorbed sunlight above which the oceans are lost (the moist-greenhouse limit; Earth absorbs ~238)
  MAX_OCEAN_FRACTION: 0.7,        // fraction of cells that end up underwater
  OCEAN_RATE: 0.002,              // max change in ocean fraction per tick

  // --- Life (Lineage; see life.js). Each species' own numbers come from the Evolution Matrix (catalog.js) ---
  LIFE_MIN_OCEAN: 0.2,            // life can't start until oceans cover this much
  LIFE_EMERGE_CHANCE: 0.002,      // per tick, once conditions are right: the root of the tree appears
  LIFE_EVOLVE_CHANCE: 0.01,       // per tick, for each species whose parent is alive: it evolves (0.01 = about 10 million years)
  LIFE_SPREAD_SCALE: 1,           // multiplies every species' SPREAD_CHANCE (the game's speed knob for life)
  LIFE_DRIFT_CHANCE: 0.02,        // share of spreads carried far off by wind and water, to a random tile (0 = neighbors only)
  LIFE_EDGE_SPREAD: 0.25,         // share of SPREAD_CHANCE left at TEMP_MIN and TEMP_MAX (1 at TEMP_OPT, bell curve between)
  LIFE_FLORA_SLOTS: 3,            // species of plant a tile can hold
  LIFE_FAUNA_SLOTS: 6,            // species of animal a tile can hold
  LIFE_NEWS_TILES: 20,            // a species this widespread makes the event log if it dies out or returns

  // --- History graph ---
  HISTORY_MAX_POINTS: 1200,       // when exceeded, the graph keeps every other point
};
