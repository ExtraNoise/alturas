// Pulse: one mechanism for everything that suddenly changes the sky.
//
// A pulse puts something into the atmosphere, and then the sinks take it back out:
//
//   CO2       joins the carbon cycle's mobile carbon (world.carbon.mobile). The same sinks that
//             handle volcanic outgassing (ocean dissolution, rock weathering, life burial; see
//             carbon.js) pull it down again, so a big dump is a spike followed by a long recovery.
//   aerosols  a sulfate haze, held as optical depth (how opaque the veil is). It cools the planet
//             and fades with Config.AEROSOL_LIFETIME.
//   dust      thrown up by impacts. It blocks more sunlight than haze, but settles faster
//             (Config.DUST_LIFETIME).
//
// Everything goes through Pulse.emit(). Natural volcanoes and meteors, the player's spawn buttons,
// and later wildfires (once there are large plants to burn) and industry (Smokestack) all just
// describe what they added; none of them touch the atmosphere themselves.
//
// The veil is a negative forcing in W/m^2, added to the greenhouse forcing in updateClimate and in
// the carbon cycle, so it chills the air and sea like a CO2 drop would. Ice is the exception: it feels
// only Config.PULSE_ICE_RESPONSE of the veil (0 by default), so a short chill cannot lock in a snowball.
//
// Natural events use their own seeded random stream (world.pulseRand), and always draw the same
// number of values per tick, so the same seed and ticks give the same history, and adding or
// switching off natural events never disturbs the terrain or life.

const Pulse = {
  initialState() {
    return { aerosol: 0, dust: 0, forcing: 0 };
  },

  // The sentence that goes in the event log for each class.
  TEXT: {
    eruption: 'A large eruption fills the sky with ash and sulfur haze.',
    super: 'A supervolcano erupts. Ash and sulfur haze dim the sky.',
    flood: 'Flood basalts pour across the land, venting CO₂ and sulfur for ages.',
    small: 'A small meteor strikes, throwing up a veil of dust.',
    large: 'A large impact blasts dust and vapour into the sky.',
    huge: 'A mass-extinction impact. The sky goes dark with dust.',
  },

  // Cooling (negative W/m^2) from the veil of aerosols and dust. Small veils cool in proportion;
  // big ones saturate at Config.PULSE_MAX_COOLING (a veil that clears within a few ticks never
  // lets the oceans respond fully).
  veilForcing(aerosol, dust) {
    const raw = Config.AEROSOL_FORCING * aerosol + Config.DUST_FORCING * dust;
    const max = Config.PULSE_MAX_COOLING;
    return -max * (1 - Math.exp(-raw / max));
  },

  refreshForcing(world) {
    const p = world.pulse;
    p.forcing = Pulse.veilForcing(p.aerosol, p.dust);
  },

  // The one doorway. `what` = { source, label, co2, aerosol, dust, text, mark, size }:
  //   source  who did it ('volcano', 'impact', later 'wildfire', 'industry'...)
  //   co2     bar of CO2 added to the mobile carbon
  //   aerosol, dust   optical depth added to the veil
  //   text    log line (omit for none)
  //   mark    put a marker on the history graphs
  emit(world, what) {
    const co2 = what.co2 || 0, aerosol = what.aerosol || 0, dust = what.dust || 0;
    if (co2 > 0) {
      const c = world.carbon;
      c.mobile += co2;
      c.pulsed += co2;
      world.atmo.pCO2 = Carbon.atmosphereShare(world.oceanFraction) * c.mobile;
    }
    world.pulse.aerosol += aerosol;
    world.pulse.dust += dust;
    Pulse.refreshForcing(world);
    if (what.text) world.logEvent(what.text);
    if (what.mark) world.pulses.push({ year: world.year, source: what.source, label: what.label || '', co2, aerosol, dust });
  },

  // Called once per tick, first thing after the year advances: the veil fades, then any natural
  // event of this tick arrives (at full strength, so the climate of this tick feels all of it).
  step(world) {
    const p = world.pulse;
    p.aerosol = Pulse.fade(p.aerosol, Config.AEROSOL_LIFETIME);
    p.dust = Pulse.fade(p.dust, Config.DUST_LIFETIME);

    // Always four draws, whether or not anything happens (and whether or not natural events are on).
    const r = world.pulseRand;
    const uVolcano = r(), jVolcano = r(), uImpact = r(), jImpact = r();
    if (world.naturalPulses) {
      Pulse.natural(world, 'volcano', Config.VOLCANO_CLASSES, uVolcano, jVolcano);
      Pulse.natural(world, 'impact', Config.IMPACT_CLASSES, uImpact, jImpact);
    }
    Pulse.refreshForcing(world);
  },

  fade(optical, lifetimeTicks) {
    const v = optical * Math.exp(-1 / lifetimeTicks);
    return v < Config.PULSE_FLOOR ? 0 : v;
  },

  // One roll for one kind of natural event. `u` picks the class (each class owns a slice of 0..1
  // as wide as its rate), `j` jitters its size.
  natural(world, source, classes, u, j) {
    let edge = 0;
    for (const cls of classes) {
      edge += cls.rate;
      if (u < edge) {
        const scale = 1 + (j - 0.5) * 2 * Config.PULSE_SIZE_JITTER;
        Pulse.emitClass(world, source, cls, scale, false);
        return;
      }
    }
  },

  emitClass(world, source, cls, scale, byPlayer) {
    const text = Pulse.TEXT[cls.id];
    Pulse.emit(world, {
      source,
      label: cls.name,
      co2: (cls.co2 || 0) * scale,
      aerosol: (cls.aerosol || 0) * scale,
      dust: (cls.dust || 0) * scale,
      text: byPlayer ? 'You set it off. ' + text : (cls.log ? text : null),
      mark: byPlayer || cls.log,
    });
  },

  // The player sets one off. `source` is 'volcano' or 'impact'; `classId` one of its classes.
  // The climate answers at once, even while the game is paused.
  spawn(world, source, classId) {
    const classes = source === 'volcano' ? Config.VOLCANO_CLASSES : Config.IMPACT_CLASSES;
    const cls = classes.find((c) => c.id === classId);
    if (!cls) return null;
    Pulse.emitClass(world, source, cls, 1, true);
    updateClimate(world);
    updateIceEvents(world);
    noteHistory(world);
    return cls;
  },

  // Player-triggered events use the same relative rates as natural events.
  spawnRandom(world, source) {
    const classes = source === 'volcano' ? Config.VOLCANO_CLASSES : Config.IMPACT_CLASSES;
    const total = classes.reduce((sum, cls) => sum + cls.rate, 0);
    let roll = Math.random() * total;
    for (const cls of classes) {
      roll -= cls.rate;
      if (roll < 0) return Pulse.spawn(world, source, cls.id);
    }
    return Pulse.spawn(world, source, classes[classes.length - 1].id);
  },
};
