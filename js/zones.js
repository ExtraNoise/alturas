// Zones: biomes. Pure functions, no drawing and no DOM.
//
// A biome is DERIVED from the climate every time it is asked for (temperature, ice, rain, depth) and never
// stored, so it cannot go stale and a seed and ticks still reproduce the same history. The one number it needs
// from the past is the year the oceans first formed (world.oceanYear), which starts the weathering clock.
// Nothing in the climate reads biomes yet; later steps can (land life feeding back into albedo, Lineage).
//
// Rudimentary on purpose. Each type carries a flat color. The Biome view (tilt.js) takes its art from a
// spritesheet with one column per type, in TYPES order, and falls back to these colors.
//
// The rules, first match wins:
//   1. Hotter than ZONE_MOLTEN_TEMP     -> molten (the young planet; mountains, cooled by altitude, crust over first)
//   2. Frozen (sea ice or snow)         -> ice
//   3. Under water                      -> shallow, open or deep water by depth below sea level
//   4. Land not yet weathered           -> rock. Cooled magma is bare rock. Wind and rain wear it down, but only
//                                          once the planet has weather (the clock starts when oceans first form) and
//                                          high ground takes longer; the highest peaks stay bare for good
//   5. Weathered land with little rain  -> sand (a planet that lost its oceans gets no rain: Arrakis)
//   6. Any other weathered land         -> plain
// Erosion proper (Erode) will replace the clock in rule 4 with real wear on the height map.

const Zones = {
  MOLTEN: 0, ROCK: 1, ICE: 2, SAND: 3, PLAIN: 4, SHALLOW: 5, OPEN: 6, DEEP: 7, // indexes into TYPES

  TYPES: [
    { id: 'molten',  name: 'Molten',        color: [214, 74, 28] },
    { id: 'rock',    name: 'Rock',          color: [128, 119, 111] },
    { id: 'ice',     name: 'Ice',           color: ICE_COLOR },
    { id: 'sand',    name: 'Sand',          color: [224, 190, 117] },
    { id: 'plain',   name: 'Plain',         color: [118, 150, 84] },
    { id: 'shallow', name: 'Shallow water', color: [98, 170, 220] },
    { id: 'open',    name: 'Open water',    color: [48, 112, 186] },
    { id: 'deep',    name: 'Deep water',    color: [20, 52, 122] },
  ],

  // The biome of cell i (an index into TYPES).
  biome(world, i) {
    if (world.temp[i] > Config.ZONE_MOLTEN_TEMP) return Zones.MOLTEN;
    if (world.ice[i]) return Zones.ICE;
    const depth = world.seaLevel - world.height[i];     // below sea level when >= 0 (and there is a sea)
    if (world.seaLevel >= 0 && depth >= 0) {
      return depth <= Config.ZONE_SHALLOW_DEPTH ? Zones.SHALLOW : depth <= Config.ZONE_OPEN_DEPTH ? Zones.OPEN : Zones.DEEP;
    }
    if (!Zones.weathered(world, i)) return Zones.ROCK;
    return Breeze.mmPerYear(world, i) < Config.ZONE_SAND_RAIN ? Zones.SAND : Zones.PLAIN;
  },

  // Has the land in cell i been worn down from bare rock yet? Weather (and so the clock) starts when the oceans
  // first form. The lowest ground needs ZONE_ROCK_YEARS; every ZONE_ROCK_HARDNESS of height above sea level adds
  // another share of that, and ground above ZONE_ROCK_PEAK never weathers. Height is measured from the highest
  // sea level the planet ever had, so a planet that boils its oceans away keeps the ground it had already weathered.
  weathered(world, i) {
    if (world.oceanYear < 0) return false;
    const above = world.height[i] - world.oceanSea;
    if (above > Config.ZONE_ROCK_PEAK) return false;
    const need = Config.ZONE_ROCK_YEARS * (1 + Math.max(0, above) / Config.ZONE_ROCK_HARDNESS);
    return world.year - world.oceanYear >= need;
  },

  // ---------- Hillshade (Biome view) ----------
  // A fixed light shines on the height map, so land looks lit on the slopes that face it and dark on the ones that
  // turn away. Each cell's slope comes from the heights either side of it (central differences, east-west
  // wrapping), is tilted into a surface normal, and Lambert shading gives how much light it catches. Flat ground
  // catches exactly what a level surface does and returns 1, so only relief changes a color. This is the idea
  // of comparing a cell with the one to its north-west, done in both directions at once, which also lights ridges
  // that run toward the light. Water is left flat (it has depth tiers instead).

  // Multiplier for the color of cell i, around 1 (below 1 = in shade, above 1 = lit). 1 over water.
  shade(world, i) {
    const L = Zones.light || (Zones.light = Zones.lightVector());
    if (world.seaLevel >= 0 && world.height[i] <= world.seaLevel) return 1; // under water (this includes sea ice)
    const { w, h, height } = world;
    const x = i % w, y = (i / w) | 0;
    const gx = (height[y * w + (x + 1) % w] - height[y * w + (x + w - 1) % w]) / 2;          // height gained going east
    const gy = (height[Math.min(h - 1, y + 1) * w + x] - height[Math.max(0, y - 1) * w + x]) / 2; // going south (down the screen)
    const k = Config.ZONE_RELIEF;
    const lit = (-k * gx * L.x - k * gy * L.y + L.z) / Math.sqrt(1 + k * k * (gx * gx + gy * gy)); // normal . light
    const m = 1 + Config.ZONE_SHADE_STRENGTH * (lit - L.z) / L.z;                              // flat ground: lit == L.z, so 1
    return m < 0.6 ? 0.6 : m > 1.5 ? 1.5 : m;
  },

  // The direction the light comes from as a unit vector: x east, y south (down the screen), z up.
  lightVector() {
    const a = Config.ZONE_LIGHT_ANGLE * Math.PI / 180, e = Config.ZONE_LIGHT_ELEVATION * Math.PI / 180;
    return { x: Math.cos(a) * Math.cos(e), y: -Math.sin(a) * Math.cos(e), z: Math.sin(e) };
  },
};
