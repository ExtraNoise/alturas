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
//   Buffer:  the ocean holds far more CO2 than the air. The model keeps one number, the
//            "mobile carbon" (air + ocean together), and splits it by how much ocean there is.
//
// Units: carbon is counted as the pressure of CO2 it would make if it were all in the air (bar).
// A tick is 100,000 years, far longer than the air and ocean take to settle, and weathering can
// swing by factors of hundreds with temperature. So each tick solves for the end-of-tick state
// directly (an "implicit" step) instead of nudging it forward, which cannot overshoot or flip-flop.

const Carbon = {
  // Fraction of the mobile carbon that sits in the air.
  atmosphereShare(oceanFraction) {
    return 1 / (1 + Config.OCEAN_CARBON_RATIO * oceanFraction / Config.MAX_OCEAN_FRACTION);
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
  // mobile carbon `x`, given everything else about the world this tick.
  flows(out, x, ctx) {
    const p = ctx.share * x; // CO2 in the air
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
  const cells = world.w * world.h;
  const oceanCells = world.oceanFraction * cells;

  const ctx = {
    share: Carbon.atmosphereShare(world.oceanFraction),
    area: Carbon.weatheringArea(world.oceanFraction) * (1 - world.iceFraction) * world.breeze.weatherFactor, // Downpour: rain distribution
    lifeShare: oceanCells > 0 ? clamp(world.lifeCount / oceanCells, 0, 1) : 0,
    solarConstant: Config.SOLAR_CONSTANT * Atmosphere.luminosity(world.year),
    albedo: world.planetaryAlbedo, // from the last climate solve; the ice-albedo feedback is not part of this solve
    ch4Forcing: Atmosphere.forcingCH4(world.atmo.pCH4),
    pulseForcing: world.pulse.forcing, // the veil of aerosols and dust cools the weathering too (see pulse.js)
    coreTemp: coreTemperature(world),
  };

  // Find the end-of-tick mobile carbon x where   x = x_old + dt * (outgassing - sinks(x)).
  // Sinks only grow as x grows, so the difference g(x) rises steadily and has exactly one root.
  // Bisect it, halving the ratio between the bounds each time so it works from 1e-12 to 100 bar.
  const out = {};
  const supply = Config.VOLCANIC_CO2;
  const xOld = c.mobile;
  let lo = 1e-12;
  let hi = xOld + dt * supply; // the sinks can't make carbon, so x can never end above this
  const g = (x) => {
    Carbon.flows(out, x, ctx);
    return x - xOld - dt * (supply - out.weathering - out.burial);
  };
  if (hi > lo) {
    for (let i = 0; i < 80; i++) {
      const mid = Math.sqrt(lo * hi);
      if (g(mid) < 0) lo = mid; else hi = mid;
    }
  }
  const x = hi;
  Carbon.flows(out, x, ctx);

  c.mobile = x;
  c.outgassing = supply;
  c.weathering = out.weathering;
  c.burial = out.burial;
  c.buriedCarbonate += out.weathering * dt;
  c.buriedOrganic += out.burial * dt;
  world.atmo.pCO2 = ctx.share * x;
}
