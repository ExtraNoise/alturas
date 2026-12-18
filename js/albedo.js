// Albedo: how much sunlight each cell reflects, and where the ice is. Pure functions that read
// and write the World's layers; no drawing and no DOM.
//
// What a cell reflects depends on what is on it:
//
//   bare land      Config.SURFACE_ALBEDO (also the default of the player's control)
//   open water     Config.OCEAN_ALBEDO (dark)
//   sea ice        Config.SEA_ICE_ALBEDO     ice over water
//   snow           Config.SNOW_ALBEDO        ice over land
//
// ...all seen through a cloud deck that reflects some light on the way in and bounces some of
// the surface's light back down. Its average is Config.CLOUD_ALBEDO. Where there is moisture (Breeze)
// each cell has its own cloud albedo, world.breeze.cloud (Overcast); with no ocean the deck is uniform.
//
// The player's control is one number, the albedo of bare land. Moving it moves every surface
// type together (see `controlled`), so one slider can darken or whiten the whole planet,
// ice included.
//
// ICE is the one piece of climate that remembers. A cell freezes when it is colder than
// ICE_FORM_TEMP and thaws when it is warmer than ICE_MELT_TEMP; in between it stays as it was
// (hysteresis). Ice changes the albedo, which changes the temperature, which changes the ice,
// so each tick the model solves for the ice that agrees with the temperatures it produces
// (see updateClimate in sim.js) instead of stepping it forward. That is also what lets a
// snowball planet stay frozen while the same sunlight would keep a warm planet warm.

const Albedo = {
  // Moves a surface's albedo with the player's control. `base` is the albedo of that surface at
  // the control's default setting. Below the default everything darkens in proportion; above it
  // everything brightens toward pure white, so no value ever leaves 0..1.
  controlled(base, control) {
    const d = Config.SURFACE_ALBEDO;
    return control <= d ? base * (control / d) : base + (1 - base) * (control - d) / (1 - d);
  },

  // What a patch of ground reflects as seen from space under a cloud of albedo `c`. The standard
  // one-layer sum: the cloud reflects `c`, the rest passes down, the ground reflects some of
  // it, and some of that is reflected by the cloud again, and so on.
  underCloud(c, surface) {
    return c + ((1 - c) * (1 - c) * surface) / (1 - c * surface);
  },

  // The same under the average deck. Used for the uniform case and for the reference state (wetAlbedo).
  underClouds(surface) {
    return Albedo.underCloud(Config.CLOUD_ALBEDO, surface);
  },

  // Works out this tick's albedo for each kind of ground from the player's control:
  //   world.albedoSurfaces  what the ground itself reflects
  //   world.albedoPatches   what it reflects as seen from space (clouds included)
  refresh(world) {
    const control = world.surfaceAlbedo;
    const s = world.albedoSurfaces, p = world.albedoPatches;
    s.land = Albedo.controlled(Config.SURFACE_ALBEDO, control);
    s.ocean = Albedo.controlled(Config.OCEAN_ALBEDO, control);
    s.seaIce = Albedo.controlled(Config.SEA_ICE_ALBEDO, control);
    s.snow = Albedo.controlled(Config.SNOW_ALBEDO, control);
    p.land = Albedo.underClouds(s.land);
    p.ocean = Albedo.underClouds(s.ocean);
    p.seaIce = Albedo.underClouds(s.seaIce);
    p.snow = Albedo.underClouds(s.snow);
  },

  // The albedo of the whole planet if it had its full ocean and no ice. This, not the current
  // albedo, decides whether the oceans can survive the Sun (the runaway greenhouse check in
  // updateOceans): whether a planet *could* hold an ocean must not flip just because losing
  // the ocean made it brighter.
  wetAlbedo(world) {
    const m = Config.MAX_OCEAN_FRACTION;
    const p = world.albedoPatches;
    return m * p.ocean + (1 - m) * p.land;
  },

  // Fills world.bandAlbedo, the average albedo of each latitude row, from the ice we have now.
  // (Every cell in a row covers the same area, so a plain average is right.)
  bandAlbedos(world) {
    const { w, h, height, ice, bandAlbedo, seaLevel } = world;
    const { land, ocean, seaIce, snow } = world.albedoPatches;
    const sf = world.albedoSurfaces, cloud = world.breeze.cloudy ? world.breeze.cloud : null;
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let i = y * w, end = i + w; i < end; i++) {
        const wet = seaLevel >= 0 && height[i] <= seaLevel;
        sum += cloud ? Albedo.underCloud(cloud[i], wet ? (ice[i] ? sf.seaIce : sf.ocean) : (ice[i] ? sf.snow : sf.land))
                     : wet ? (ice[i] ? seaIce : ocean) : (ice[i] ? snow : land);
      }
      bandAlbedo[y] = sum / w;
    }
  },

  // One pass over the cells. From the band temperatures (already solved) it works out each
  // cell's own temperature (cooler with altitude, plus leftover core heat) and then which cells
  // are icy. It also leaves behind what the next solve needs:
  //   world.nextBandAlbedo   each row's albedo with the new ice
  //   world.rowTemp          the sum of the cell temperatures in each row
  //   world.rowIce           the number of icy cells in each row
  //
  // `mode` keeps the search for the consistent ice from ever going back and forth:
  //    0  ice may form or melt (the first pass)
  //   +1  ice may only form      -1  ice may only melt
  //    2  leave the ice alone (just fill in the temperatures)
  // The rule is monotone: more ice makes every cell colder, so once a pass has moved the ice one
  // way, the next passes can only carry it further the same way.
  //
  // Returns how many cells froze and how many thawed.
  step(world, coreTemp, seaFloor, mode) {
    const { w, h, height, temp, bandTemp, ice, iceStart, nextBandAlbedo, rowTemp, rowIce, seaLevel } = world;
    const { land, ocean, seaIce, snow } = world.albedoPatches;
    const sf = world.albedoSurfaces, cloud = world.breeze.cloudy ? world.breeze.cloud : null;
    const form = Config.ICE_FORM_TEMP, melt = Config.ICE_MELT_TEMP;
    const lapse = Config.LAPSE_TEMP / 255;
    let gained = 0, lost = 0;

    for (let y = 0; y < h; y++) {
      const rowBase = bandTemp[y] + coreTemp;
      let tempSum = 0, iceCount = 0, albedoSum = 0;
      for (let i = y * w, end = i + w; i < end; i++) {
        const above = height[i] - seaFloor;
        const t = above > 0 ? rowBase - above * lapse : rowBase;
        temp[i] = t;
        tempSum += t;

        let iced = ice[i];
        if (mode !== 2) {
          // Colder than the freezing line: ice. Warmer than the melting line: none. In between,
          // whatever this cell was at the start of the tick.
          const want = t < form ? 1 : t > melt ? 0 : iceStart[i];
          if (want !== iced && (mode === 0 || (want === 1) === (mode > 0))) {
            iced = want;
            ice[i] = want;
            if (want) gained++; else lost++;
          }
        }
        iceCount += iced;
        const wet = seaLevel >= 0 && height[i] <= seaLevel;
        albedoSum += cloud ? Albedo.underCloud(cloud[i], wet ? (iced ? sf.seaIce : sf.ocean) : (iced ? sf.snow : sf.land))
                           : wet ? (iced ? seaIce : ocean) : (iced ? snow : land);
      }
      rowTemp[y] = tempSum;
      rowIce[y] = iceCount;
      nextBandAlbedo[y] = albedoSum / w;
    }
    return { gained, lost };
  },
};
