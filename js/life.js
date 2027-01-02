// Lineage: the lifeforms of the catalog (catalog.js) living on the map. Pure simulation, no drawing, no DOM.
//
// Every tile has FLORA slots and FAUNA slots (Config.LIFE_*_SLOTS), each holding one species or nothing.
// One tick, in order:
//   1. Each resident copes. The wrong medium (land flooded, water gone) kills at once. A tile that is otherwise
//      unfit (temperature, rain, depth, no longer coast) stresses it: it survives with its STRESS_SURVIVAL.
//   2. A comfortable resident may spread to one of the eight tiles it touches on screen. The chance is its
//      SPREAD_CHANCE, highest at TEMP_OPT and tapering toward MIN and MAX. The new tile must be fit for it and
//      hold what it needs (PREQ_FLORA / PREQ_FAUNA). A few (LIFE_DRIFT_CHANCE) drift anywhere on the planet,
//      which is how life reaches other continents and wet pockets.
//   3. A species that is extinct while its parent (PREQ_EVOL) lives may evolve beside a parent. The root of the
//      tree has no parent: it emerges from the sea on its own.
// PREQ_FLORA / PREQ_FAUNA: needed to appear and to spread, not to stay alive. "A,B" means either. A branch
// also means anything descended from it, and a species never counts toward its own needs.
// All rolls come from world.lifeRand, so a seed and a number of ticks always give the same history.

const Life = {
  FLORA: 0, FAUNA: 0, SLOTS: 0, // slots per tile: flora first, then fauna
  species: [null],              // by index; 0 means an empty slot
  near: null,                   // the eight screen neighbors of every cell (-1 = past a pole)

  // Builds the lookup tables from the catalog. Called once, on the first World.
  prepare() {
    if (Life.near) return;
    Life.FLORA = Config.LIFE_FLORA_SLOTS;
    Life.FAUNA = Config.LIFE_FAUNA_SLOTS;
    Life.SLOTS = Life.FLORA + Life.FAUNA;

    const indexOf = new Map(Catalog.species.map((s, i) => [s.id, i + 1]));
    const list = Catalog.species.map((s, i) => ({
      ...s,
      index: i + 1,
      name: `${s.group} ${String(s.num).padStart(2, '0')}`, // what the player sees
      parentIndex: s.parent ? indexOf.get(s.parent) || -1 : 0, // 0 = root, -1 = parent has no art yet
    }));
    Life.species = [null, ...list];

    // The branches each species counts as: its own and every ancestor's.
    for (const s of list) {
      s.counts = new Set();
      for (let a = s; a; a = Life.species[a.parentIndex > 0 ? a.parentIndex : 0]) s.counts.add(a.branch);
    }
    // For each species, which others satisfy its needs: needsFlora[other] = 1.
    const feeders = (s, branches, kind) => {
      if (!branches.length) return null;
      const t = new Uint8Array(list.length + 1);
      for (const o of list) if (o !== s && o.kind === kind && branches.some((b) => o.counts.has(b))) t[o.index] = 1;
      return t;
    };
    for (const s of list) {
      s.needsFlora = feeders(s, s.preqFlora, 'flora');
      s.needsFauna = feeders(s, s.preqFauna, 'fauna');
    }
    // How "advanced": steps from the root, ties to the higher ID number. The top rank is drawn on the tile.
    [...list].sort((a, b) => a.depth - b.depth || a.num - b.num || a.index - b.index).forEach((s, r) => { s.rank = r + 1; });

    const n = Config.WIDTH * Config.HEIGHT;
    Life.near = new Int32Array(n * 8);
    for (let i = 0; i < n; i++) Grid.DIRS.forEach((dir, d) => { Life.near[i * 8 + d] = Grid.neighbor(i, dir); });
  },

  // The per-planet layers.
  initialState(n) {
    Life.prepare();
    const count = Life.species.length;
    return {
      slots: new Uint16Array(n * Life.SLOTS),
      next: new Uint16Array(n * Life.SLOTS),  // scratch: updates are written here so cell order doesn't matter
      water: new Uint8Array(n),
      coast: new Uint8Array(n),
      topFlora: new Uint16Array(n),           // the most advanced of each kind in a tile (0 = none)
      topFauna: new Uint16Array(n),
      pop: new Uint32Array(count),            // tiles holding each species
      seen: new Uint8Array(count),            // has it ever appeared (event log)
      established: new Uint8Array(count),     // has it spread enough that losing it is news
      lost: new Uint8Array(count),            // died out after being established
      kinds: 0,                               // species alive right now
    };
  },

  // ---------- The tile a species is looking at ----------
  // Which cells are water, and which touch the other medium (coast: both sides of the shoreline).
  survey(world) {
    const { water, coast } = world.bio, near = Life.near, n = water.length;
    for (let i = 0; i < n; i++) water[i] = isWater(world, i) ? 1 : 0;
    for (let i = 0; i < n; i++) {
      let c = 0;
      for (let d = 0; d < 8; d++) {
        const j = near[i * 8 + d];
        if (j >= 0 && water[j] !== water[i]) { c = 1; break; }
      }
      coast[i] = c;
    }
  },

  // The medium itself is wrong: a land species under water, or a sea species left dry.
  wrongMedium(world, s, i) {
    if (s.habitat === 'coast') return false;
    return (s.habitat === 'land') === (world.bio.water[i] === 1);
  },

  // Is cell i somewhere species s can live without stress?
  comfortable(world, s, i) {
    const t = world.temp[i], water = world.bio.water[i] === 1;
    if (t < s.temp[0] || t > s.temp[2]) return false;
    switch (s.habitat) {
      case 'sea': if (!water) return false; break;
      case 'seashal': if (!water || world.seaLevel - world.height[i] > Config.ZONE_OPEN_DEPTH) return false; break;
      case 'seadeep': if (!water || world.seaLevel - world.height[i] <= Config.ZONE_OPEN_DEPTH) return false; break;
      case 'land': if (water) return false; break;
      case 'coast': if (!world.bio.coast[i]) return false; break;
    }
    // Rain limits only matter on land (a plant in the water doesn't care), once there is a rain map.
    if (!water && world.breeze.updated >= 0) {
      const [lo, hi] = s.rain;
      if (lo !== null || hi !== null) {
        const mm = Breeze.mmPerYear(world, i);
        if ((lo !== null && mm < lo) || (hi !== null && mm > hi)) return false;
      }
    }
    return true;
  },

  // Spread multiplier for temperature: 1 at OPT, LIFE_EDGE_SPREAD at MIN and MAX, a bell curve between.
  warmth(s, t) {
    const [min, opt, max] = s.temp;
    const d = t < opt ? (opt - t) / (opt - min) : (t - opt) / (max - opt);
    return Math.pow(Config.LIFE_EDGE_SPREAD, d * d);
  },

  // Does cell i or a neighbor hold what s needs?
  supplied(slots, s, i) {
    return Life.found(slots, s.needsFlora, i) && Life.found(slots, s.needsFauna, i);
  },

  found(slots, wanted, i) {
    if (!wanted) return true;
    for (let d = -1; d < 8; d++) {
      const j = d < 0 ? i : Life.near[i * 8 + d];
      if (j < 0) continue;
      for (let k = j * Life.SLOTS, end = k + Life.SLOTS; k < end; k++) if (wanted[slots[k]]) return true;
    }
    return false;
  },

  // ---------- Slots ----------
  // The slot index holding species `index` in cell i, or -1.
  slotOf(slots, i, index) {
    for (let k = i * Life.SLOTS, end = k + Life.SLOTS; k < end; k++) if (slots[k] === index) return k;
    return -1;
  },

  remove(slots, i, index) {
    const k = Life.slotOf(slots, i, index);
    if (k >= 0) slots[k] = 0;
  },

  // Puts species s into cell i. A full tile gives way only to something more advanced, which bumps the least
  // advanced resident that no one else there depends on. Returns whether s got in.
  settle(slots, i, s) {
    const base = i * Life.SLOTS;
    const from = base + (s.kind === 'flora' ? 0 : Life.FLORA);
    const to = base + (s.kind === 'flora' ? Life.FLORA : Life.SLOTS);
    for (let k = from; k < to; k++) if (slots[k] === 0) { slots[k] = s.index; return true; }
    let victim = -1, lowest = s.rank;
    for (let k = from; k < to; k++) {
      const r = Life.species[slots[k]].rank;
      if (r < lowest && !Life.dependedOn(slots, i, slots[k], s)) { lowest = r; victim = k; }
    }
    if (victim < 0) return false;
    slots[victim] = s.index;
    return true;
  },

  // Would anyone in cell i (or the newcomer) be left without what they need if `index` moved out?
  dependedOn(slots, i, index, newcomer) {
    const here = [newcomer.index];
    for (let k = i * Life.SLOTS, end = k + Life.SLOTS; k < end; k++) if (slots[k]) here.push(slots[k]);
    return here.some((y) => {
      const s = Life.species[y];
      return [s.needsFlora, s.needsFauna].some((wanted) =>
        wanted && wanted[index] && !here.some((z) => z !== index && wanted[z]));
    });
  },

  // ---------- One tick ----------
  step(world) {
    const bio = world.bio, rand = world.lifeRand, S = Life.SLOTS;
    Life.survey(world);
    const { slots, next } = bio;
    next.set(slots);
    for (let i = 0; i < world.life.length; i++) {
      if (!world.life[i]) continue;
      for (let k = i * S, end = k + S; k < end; k++) {
        const index = slots[k];
        if (!index) continue;
        const s = Life.species[index];
        if (Life.wrongMedium(world, s, i)) { Life.remove(next, i, index); continue; }
        if (!Life.comfortable(world, s, i)) { // stressed: may hold on, but does not spread
          if (rand() >= s.survival) Life.remove(next, i, index);
          continue;
        }
        const roll = rand(), chance = s.spread * Config.LIFE_SPREAD_SCALE;
        if (roll >= chance || roll >= chance * Life.warmth(s, world.temp[i])) continue; // the curve only when it can matter
        // Usually next door; now and then a spore or larva rides the water cycle to anywhere on the planet.
        const j = rand() < Config.LIFE_DRIFT_CHANCE
          ? Math.floor(rand() * world.life.length)
          : Life.near[i * 8 + Math.floor(rand() * 8)];
        if (j < 0 || Life.slotOf(next, j, index) >= 0) continue;
        if (Life.comfortable(world, s, j) && Life.supplied(slots, s, j)) Life.settle(next, j, s);
      }
    }
    bio.slots = next;
    bio.next = slots;
    Life.census(world);
    Life.evolve(world);
  },

  // Brings back extinct species whose time has come. Runs on an up-to-date census.
  evolve(world) {
    const bio = world.bio, rand = world.lifeRand;
    let changed = false;
    for (let index = 1; index < Life.species.length; index++) {
      const s = Life.species[index];
      if (bio.pop[index] > 0 || s.parentIndex < 0) continue;
      if (s.parentIndex === 0) {
        if (world.oceanFraction < Config.LIFE_MIN_OCEAN || rand() >= Config.LIFE_EMERGE_CHANCE) continue;
      } else if (!bio.pop[s.parentIndex] || rand() >= Config.LIFE_EVOLVE_CHANCE) continue;

      const places = [];
      const consider = (j) => {
        if (j >= 0 && Life.comfortable(world, s, j) && Life.supplied(bio.slots, s, j)) places.push(j);
      };
      for (let i = 0; i < world.life.length; i++) {
        if (s.parentIndex === 0) consider(i);
        else if (Life.slotOf(bio.slots, i, s.parentIndex) >= 0) {
          consider(i);
          for (let d = 0; d < 8; d++) consider(Life.near[i * 8 + d]);
        }
      }
      // A few tries, in case the first tile picked is full of its betters.
      for (let tries = 0; tries < 8 && places.length; tries++) {
        if (Life.settle(bio.slots, places[Math.floor(rand() * places.length)], s)) { changed = true; break; }
      }
    }
    if (changed) Life.census(world);
  },

  // Counts who lives where, picks what each tile shows, and notes the news.
  census(world) {
    const bio = world.bio, { slots, pop, topFlora, topFauna, water } = bio, S = Life.SLOTS;
    const before = world.lifeCount;
    let count = 0, sea = 0;
    pop.fill(0);
    for (let i = 0; i < world.life.length; i++) {
      let flora = 0, fauna = 0, floraRank = 0, faunaRank = 0;
      for (let k = 0; k < S; k++) {
        const index = slots[i * S + k];
        if (!index) continue;
        pop[index]++;
        const rank = Life.species[index].rank;
        if (k < Life.FLORA) { if (rank > floraRank) { floraRank = rank; flora = index; } }
        else if (rank > faunaRank) { faunaRank = rank; fauna = index; }
      }
      topFlora[i] = flora;
      topFauna[i] = fauna;
      const alive = flora || fauna ? 1 : 0;
      world.life[i] = alive;
      count += alive;
      if (water[i]) sea += alive;
    }
    world.lifeCount = count;
    world.seaLifeCount = sea; // what the carbon cycle's burial reads

    bio.kinds = 0;
    for (let index = 1; index < Life.species.length; index++) {
      const s = Life.species[index], n = pop[index];
      if (n > 0) {
        bio.kinds++;
        if (!bio.seen[index]) {
          bio.seen[index] = 1;
          world.logEvent(s.parentIndex === 0 ? `Life emerges: ${s.name}.` : `A new lifeform appears: ${s.name}.`);
        }
        if (n >= Config.LIFE_NEWS_TILES) {
          if (bio.lost[index]) world.logEvent(`${s.name} has returned.`);
          bio.lost[index] = 0;
          bio.established[index] = 1;
        }
      } else if (bio.established[index]) {
        bio.established[index] = 0;
        bio.lost[index] = 1;
        world.logEvent(`${s.name} has died out.`);
      }
    }
    if (before > 0 && count === 0) world.logEvent('All life has died out.');
  },

  // Everyone in cell i, most advanced first, split by kind.
  residents(world, i) {
    const out = { flora: [], fauna: [] };
    for (let k = i * Life.SLOTS, end = k + Life.SLOTS; k < end; k++) {
      const s = Life.species[world.bio.slots[k]];
      if (s) out[s.kind].push(s);
    }
    for (const list of Object.values(out)) list.sort((a, b) => b.rank - a.rank);
    return out;
  },
};
