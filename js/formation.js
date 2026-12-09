// Formation: what the birth of the planet hands over to the world.
//
// This is the "seam" between the formation sandbox (Proto-Earth meets Theia, still to come)
// and everything that happens afterwards. For now it just returns an Earth-like answer from
// Config. When the real giant-impact simulation exists, it will return an object of this same
// shape, and `new World(seed, formation)` will use it without any other code changing.
//
// Units are Earth-relative so they are easy to read:
//   mass      Earth masses
//   radius    Earth radii
//   coreHeat  temp = degrees C added to every cell while core heat is at 100%
//             timeConstant = years; core heat decays as exp(-year / timeConstant)
//   moons     one entry per moon: mass in Earth masses, distance in Earth radii

function defaultFormation() {
  return {
    mass: Config.FORMATION_MASS,
    radius: Config.FORMATION_RADIUS,
    coreHeat: {
      temp: Config.CORE_HEAT_TEMP,
      timeConstant: Config.CORE_HEAT_TIME_CONSTANT,
    },
    moons: [
      { mass: Config.MOON_MASS, distance: Config.MOON_DISTANCE },
    ],
  };
}
