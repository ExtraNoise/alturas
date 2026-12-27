// The World holds all the state of one planet: a few flat arrays (one value per cell)
// plus some global numbers. Cell (x, y) lives at index y * width + x.

class World {
  // `formation` says what kind of planet was born (mass, core heat, moons). Until the formation
  // sandbox exists it defaults to an Earth-like stub.
  constructor(seedText, formation = defaultFormation()) {
    this.seedText = seedText;
    this.formation = formation;
    this.w = Config.WIDTH;
    this.h = Config.HEIGHT;
    const n = this.w * this.h;

    // One seeded RNG drives both terrain generation and the simulation,
    // so a seed + number of ticks always reproduces the same history.
    this.rand = mulberry32(hashString(seedText));
    // Natural volcanoes and meteors (see pulse.js) draw from a stream of their own, so they never
    // shift the terrain or the life above.
    this.pulseRand = mulberry32(hashString(seedText + '|pulse'));
    // Life under stress (too hot or too cold) rolls on a stream of its own too, with one draw per cell
    // per tick, so the main stream (terrain, life spreading) is never shifted by who is struggling.
    this.stressRand = mulberry32(hashString(seedText + '|stress'));

    // --- Per-cell layers ---
    this.height = new Uint8Array(n);     // 0..255, static for now (tectonics/erosion would change it)
    this.temp = new Float32Array(n);     // degrees C, recomputed every tick
    this.bandTemp = new Float64Array(this.h); // sea-level temperature of each latitude row (row 0 = north pole)
    this.bandAlbedo = new Float64Array(this.h);     // albedo of each latitude row (see albedo.js)
    this.nextBandAlbedo = new Float64Array(this.h); // scratch for the ice solve
    this.rowTemp = new Float64Array(this.h);        // scratch: sum of cell temperatures in each row
    this.rowIce = new Float64Array(this.h);         // scratch: icy cells in each row
    this.life = new Uint8Array(n);       // 0 or 1 for now; could become a density or species id
    this.lifeNext = new Uint8Array(n);   // scratch buffer for the life update
    this.ice = new Uint8Array(n);        // 1 where a cell is frozen over (sea ice on water, snow on land); the one climate layer that persists between ticks
    this.iceStart = new Uint8Array(n);   // scratch: last tick's ice, the reference for the freeze/thaw hysteresis
    this.cumHist = new Uint32Array(256); // cumulative count of cells at or below each height

    // --- Global planet state ---
    this.year = 0;
    this.coreHeat = 1;                   // 1 = fresh molten planet, decays toward 0
    this.surfaceAlbedo = Config.SURFACE_ALBEDO; // the player's albedo control: how reflective bare land is (ocean, ice and snow move with it)
    this.albedoSurfaces = { land: 0, ocean: 0, seaIce: 0, snow: 0 }; // what the ground reflects, control applied
    this.albedoPatches = { land: 0, ocean: 0, seaIce: 0, snow: 0 };  // the same as seen from space, clouds included
    this.planetaryAlbedo = 0;            // the whole planet's effective albedo (readout)
    this.iceFraction = 0;                // share of the surface (by area) that is frozen over
    this.iceSeen = false;                // have any ice caps formed yet (for the event log)?
    this.snowball = false;               // is the planet frozen over?
    this.atmo = Atmosphere.initialState(); // partial pressures in bar; see atmosphere.js
    this.pulse = Pulse.initialState();   // the veil of aerosols and dust and the cooling it causes (pulse.js)
    this.naturalPulses = Config.NATURAL_PULSES; // do volcanoes and meteors happen by themselves?
    this.breeze = Breeze.initialState(this.w, this.h); // wind, rain and cloud maps (breeze.js); the carbon cycle (weathering) and the albedo (clouds) read them
    this.pulses = [];                    // { year, source, label, co2, aerosol, dust } for the notable events (graph markers)
    this.luminosity = 1;                 // Sol's brightness relative to today
    this.solarConstant = Config.SOLAR_CONSTANT; // W/m^2 reaching the planet
    this.greenhouse = { co2: 0, ch4: 0, total: 0 }; // forcing in W/m^2
    // The carbon cycle (see carbon.js). All amounts are in bar of CO2-equivalent; flows in bar per million years.
    // The air's share is this.atmo.pCO2.
    this.carbon = {
      ocean: 0,                          // carbon dissolved in the sea
      openSea: 0, exchange: 1,           // last tick: ice-free share of the sea, and how freely it traded with the air (0 = sealed)
      buriedCarbonate: 0,                // locked away by weathering so far
      buriedOrganic: 0,                  // buried by life so far
      outgassing: 0, weathering: 0, burial: 0, // flows during the last tick
      pulsed: 0,                         // CO2 added by pulses so far (volcanic and impact events)
    };
    this.coreTemp = 0;                   // degrees C that leftover core heat adds everywhere
    this.absorbedFlux = 0;               // W/m^2 of sunlight absorbed, averaged over the planet
    this.wetFlux = 0;                    // W/m^2 it would absorb with a full ocean and no ice: the runaway greenhouse check
    this.meanTemp = 0;                   // area-weighted global mean, degrees C
    this.seaTemp = 0;                    // the deep sea's temperature, trailing meanTemp: sets how much CO2 the sea holds
    this.equatorTemp = 0;                // sea-level temperature at the equator
    this.poleTemp = 0;                   // sea-level temperature at the poles
    this.history = { stride: 1, ticks: 0, year: [], mean: [], equator: [], pole: [], co2: [], ocean: [], albedo: [], ice: [],
      low: [], veil: [], windowLow: Infinity, windowVeil: 0 }; // for the atmosphere graphs. low and veil keep the extreme of each sampling interval so short spikes survive thinning
    this.oceanFraction = 0;              // 0..1, fraction of cells underwater
    this.seaLevel = -1;                  // cells with height <= seaLevel are water; -1 = no water yet
    this.oceansFormed = false;
    this.oceanYear = -1;                 // year the oceans first formed (-1 = never): starts the weathering clock that turns bare rock to sand or plain (Zones)
    this.oceanSea = -1;                  // the highest sea level the oceans have reached, kept after they boil away so Zones can still tell high ground from low
    this.lifeEmerged = false;
    this.lifeCount = 0;

    this.events = [];                    // { year, text } milestones for the UI log

    this.generateTerrain();
    updateClimate(this);                 // so temperatures are valid before the first tick
    recordHistory(this);
  }

  generateTerrain() {
    const { w, h } = this;
    const noise = createNoise3D(this.rand);
    const raw = new Float32Array(w * h);
    let min = Infinity, max = -Infinity;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Wrap east-west: map x onto a circle and sample 3D noise on a cylinder,
        // with y as the cylinder's axis. The left and right edges then match seamlessly.
        const angle = (x / w) * Math.PI * 2;

        // fBm: stack several octaves of noise, each finer and fainter than the last.
        let amp = 1, freq = Config.TERRAIN_BASE_FREQ, sum = 0, norm = 0;
        for (let o = 0; o < Config.TERRAIN_OCTAVES; o++) {
          const radius = (w * freq) / (Math.PI * 2); // keeps feature size consistent around the circle
          sum += amp * noise(Math.cos(angle) * radius,
                             Math.sin(angle) * radius,
                             y * freq + o * 17.3);   // offset per octave so they don't line up
          norm += amp;
          amp *= 0.5;
          freq *= 2;
        }

        const v = sum / norm;
        raw[y * w + x] = v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }

    // Stretch whatever range we got to the full 0..255.
    const range = max - min || 1;
    for (let i = 0; i < raw.length; i++) {
      this.height[i] = Math.round(((raw[i] - min) / range) * 255);
    }

    // Cumulative histogram: lets us find "the sea level that floods X% of the map" instantly.
    const hist = new Uint32Array(256);
    for (let i = 0; i < this.height.length; i++) hist[this.height[i]]++;
    let running = 0;
    for (let v = 0; v < 256; v++) {
      running += hist[v];
      this.cumHist[v] = running;
    }
  }

  logEvent(text) {
    this.events.push({ year: this.year, text });
  }
}
