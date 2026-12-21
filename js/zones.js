// Zones: biomes. Pure functions, no drawing and no DOM.
//
// A biome is DERIVED from the climate every time it is asked for (temperature, ice, rain) and never stored,
// so it cannot go stale, needs no saving, and a seed and ticks still reproduce the same history. Nothing in
// the climate reads biomes yet; later steps can (land life feeding back into albedo, Lineage's land colonisation).
//
// Rudimentary on purpose: molten, ocean, ice, sand and plain. Each type carries a flat color for now. When sprites
// exist, add a `sprite` field to TYPES and let the renderer prefer it; nothing else has to change.
//
// The rules, first match wins:
//   1. Hotter than ZONE_MOLTEN_TEMP          -> molten (the young planet, and any scorched one). Altitude cools a cell,
//                                               so mountains crust over first.
//   2. Frozen (sea ice or snow)              -> ice
//   3. Under water                           -> ocean
//   4. Land with too little rain             -> sand (Arrakis: a planet that lost its oceans gets no rain, so all sand)
//   5. Any other land                        -> plain

const Zones = {
  MOLTEN: 0, OCEAN: 1, ICE: 2, SAND: 3, PLAIN: 4, // indexes into TYPES

  TYPES: [
    { id: 'molten', name: 'Molten', color: [214, 74, 28] },
    { id: 'ocean',  name: 'Ocean',  color: [38, 96, 168] },
    { id: 'ice',    name: 'Ice',    color: ICE_COLOR },
    { id: 'sand',   name: 'Sand',   color: [224, 190, 117] },
    { id: 'plain',  name: 'Plain',  color: [118, 150, 84] },
  ],

  // The biome of cell i (an index into TYPES).
  biome(world, i) {
    if (world.temp[i] > Config.ZONE_MOLTEN_TEMP) return Zones.MOLTEN;
    if (world.ice[i]) return Zones.ICE;
    if (isWater(world, i)) return Zones.OCEAN;
    return Breeze.mmPerYear(world, i) < Config.ZONE_SAND_RAIN ? Zones.SAND : Zones.PLAIN;
  },
};
