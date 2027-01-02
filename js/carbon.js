// The carbon cycle: what keeps a planet's CO2 (and so its temperature) from wandering off.
//
//   Source:  volcanoes outgas CO2 at a steady rate (tectonics will drive this later).
//   Sink 1:  rock weathering locks CO2 away as carbonate rock. It speeds up when the planet is
//            warmer, when the air holds more CO2, and when there is both land and rain (and bare
//            rock: ground under ice does not weather). Where on land it rains (Breeze) sets how much
//            of that land really weathers: dry interiors weather less than wet coasts. That is
//            the thermostat: warm planet -> more weathering -> less CO2 -> cooler planet, and
//            the reverse. It needs liquid water, so a planet with no oceans has no thermostat.
//   Sink 2:  life buries a little organic carbon (it does not release oxygen yet; that is part
//            of a later methane and oxygen step).
//   Stores:  the air (world.atmo.pCO2) and the ocean (world.carbon.ocean), kept apart (Fizz).
//
// The two stores trade CO2 through open water, fast enough to agree within one tick:
//   - a cold sea holds more than a warm one, so warming pushes some CO2 back into the air;
//   - the sea saturates: it can only take so much, however thick the sky gets;
//   - sea ice seals it off. Under a snowball, volcanic CO2 piles up in the air (the rocks are
//     buried too), until the greenhouse is strong enough to break the ice.
// Weathering alone decides where the air's CO2 settles in the long run. The ocean only changes how
// fast it gets there, which is why the stores could be split without retuning the thermostat.
//
// Units: carbon is counted as the pressure of CO2 it would make if it were all in the air (bar).
// A tick is 100,000 years, far longer than the air and ocean take to settle, and weathering can
// swing by factors of hundreds with temperature. So each tick solves for the end-of-tick state
// directly (an "implicit" step) instead of nudging it forward, which cannot overshoot or flip-flop.

const Carbon = {
  // Share of the sea (by area) that is not under ice. 0 with no sea.
  openSea(world) {
    const { w, h, height, ice, seaLevel } = world;
    if (seaLevel < 0) return 0;
    const { cosCenter } = Atmosphere.geometry(h);
    let sea = 0, open = 0;
    for (let y = 0; y < h; y++) {
      for (let i = y * w, end = i + w; i < end; i++) {
        if (height[i] > seaLevel) continue;
        sea += cosCenter[y];
        if (!ice[i]) open += cosCenter[y];
      }
    }
    return sea > 0 ? open / sea : 0;
  },

  // This tick's terms of trade between air and sea:
  //   open   share of the sea that is ice-free
  //   rate   how far the sea gets toward balance with the air (1 = all the way, 0 = sealed)
  //   wet    how much ocean there is (1 = full)
  //   ratio  how much the sea holds per bar in a thin sky (more when cold)
  // With no sea at all, rate is 1 and wet is 0: everything the ocean held goes back to the air.
  exchange(world) {
    const wet = world.seaLevel < 0 ? 0 : Math.min(1, world.oceanFraction / Config.MAX_OCEAN_FRACTION);
    const open = Carbon.openSea(world);
    const t = clamp(world.seaTemp, -2, 100); // liquid sea water
    return {
      open, wet,
      rate: wet > 0 ? clamp(open / Config.OCEAN_SEAL_OPEN, 0, 1) : 1,
      ratio: Config.OCEAN_CARBON_RATIO * Math.exp((Config.WEATHERING_REF_TEMP - t) / Config.OCEAN_SOLUBILITY_SCALE),
    };
  },

  // What the sea would hold in balance with `air` bar of CO2. Nearly `ratio` times the air when
  // the sky is thin, levelling off at the ocean's capacity when it is thick.
  oceanBalance(air, ex) {
    const c = ex.ratio * air, max = Config.OCEAN_CARBON_CAPACITY;
    return (ex.wet * c * max) / (c + max);
  },

  // The sea's store after trading with `air`, starting from `before`.
  oceanAfter(air, before, ex) {
    return before + ex.rate * (Carbon.oceanBalance(air, ex) - before);
  },

  // Finds the air's CO2 (bar) where g(air) = 0. g must rise with air. Bisects by ratio so it
  // works anywhere from 1e-12 to hundreds of bar.
  solve(g, hi) {
    let lo = 1e-12;
    if (!(hi > lo)) return 0;
    for (let i = 0; i < 80; i++) {
      const mid = Math.sqrt(lo * hi);
      if (g(mid) < 0) lo = mid; else hi = mid;
    }
    return hi;
  },

  // Adds CO2 to the sky between ticks (pulses). Open water takes its share at once.
  add(world, co2) {
    const c = world.carbon, ex = Carbon.exchange(world);
    const total = world.atmo.pCO2 + c.ocean + co2;
    const air = Carbon.solve((a) => a + Carbon.oceanAfter(a, c.ocean, ex) - total, total);
    c.ocean = total - air;
    world.atmo.pCO2 = air;
    c.pulsed += co2;
  },

  // How much surface there is for rain to work on, relative to a full-ocean planet:
  // more land helps, but land only weathers if oceans supply rain. This is the global moisture-supply
  // term; Breeze's rain map then says where on that land it counts (world.breeze.weatherFactor).
  weatheringArea(oceanFraction) {
    const m = Config.MAX_OCEAN_FRACTION;
    const wet = Math.min(1, oceanFraction / m);
    return ((1 - oceanFraction) * wet) / (1 - m);
  },

  // Fills `out` with the flows (bar per million years) and temperature for a trial amount of
  // CO2 `p` in the air, given everything else about the world this tick.
  flows(out, p, ctx) {
    const forcing = Atmosphere.forcingCO2(p) + ctx.ch4Forcing + ctx.pulseForcing;
    const t = Atmosphere.meanSeaLevelTemp(ctx.solarConstant, ctx.albedo, forcing) + ctx.coreTemp;

    let weathering = 0;
    if (p > 0 && ctx.area > 0) {
      const heat = Math.min(Config.WEATHERING_MAX_BOOST,
                            Math.exp((t - Config.WEATHERING_REF_TEMP) / Config.WEATHERING_TEMP_SCALE));
      weathering = Config.VOLCANIC_CO2 * ctx.area * heat *
                   Math.pow(p / Config.WEATHERING_REF_PRESSURE, Config.WEATHERING_CO2_EXPONENT);
    }
    const burial = Config.VOLCANIC_CO2 * Config.LIFE_BURIAL * ctx.lifeShare *
                   (p / (p + Config.LIFE_BURIAL_HALF_PRESSURE));

    out.weathering = weathering;
    out.burial = burial;
    out.temp = t;
    return out;
  },
};

// Advances the carbon cycle by one tick. Call after the year has advanced and before
// updateClimate, so the temperature that follows matches the CO2 that is left.
function updateCarbon(world) {
  const c = world.carbon;
  const dt = Config.YEARS_PER_TICK / 1e6; // million years
  const oceanCells = world.oceanFraction * world.w * world.h;
  // The deep sea warms and cools slowly. Without that lag, a brief chill has cold water gulp CO2,
  // which deepens the chill, and the ice keeps what it gained. With no sea it just tracks the surface.
  world.seaTemp += (world.meanTemp - world.seaTemp) * (world.seaLevel < 0 ? 1 : Config.OCEAN_TEMP_RELAX);
  const ex = Carbon.exchange(world);

  const ctx = {
    area: Carbon.weatheringArea(world.oceanFraction) * (1 - world.iceFraction) * world.breeze.weatherFactor, // Downpour: rain distribution
    lifeShare: oceanCells > 0 ? clamp(world.seaLifeCount / oceanCells, 0, 1) : 0,
    solarConstant: Config.SOLAR_CONSTANT * Atmosphere.luminosity(world.year),
    albedo: world.planetaryAlbedo, // from the last climate solve; the ice-albedo feedback is not part of this solve
    ch4Forcing: Atmosphere.forcingCH4(world.atmo.pCH4),
    pulseForcing: world.pulse.forcing, // the veil of aerosols and dust cools the weathering too (see pulse.js)
    coreTemp: coreTemperature(world),
  };

  // Find the end-of-tick air CO2 where
  //   air + ocean(air)  =  old air + old ocean + dt * (outgassing - sinks(air)).
  // The left side rises with the air and the sinks only grow with it, so there is exactly one root.
  const out = {};
  const supply = Config.VOLCANIC_CO2;
  const before = world.atmo.pCO2 + c.ocean;
  const g = (air) => {
    Carbon.flows(out, air, ctx);
    return air + Carbon.oceanAfter(air, c.ocean, ex) - before - dt * (supply - out.weathering - out.burial);
  };
  const air = Carbon.solve(g, before + dt * supply); // the sinks can't make carbon
  Carbon.flows(out, air, ctx);

  c.ocean = Carbon.oceanAfter(air, c.ocean, ex);
  c.openSea = ex.open;
  c.exchange = ex.rate;
  c.outgassing = supply;
  c.weathering = out.weathering;
  c.burial = out.burial;
  c.buriedCarbonate += out.weathering * dt;
  c.buriedOrganic += out.burial * dt;
  world.atmo.pCO2 = air;
}
