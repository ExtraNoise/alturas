// Breeze: wind, moisture and rainfall. Pure functions plus some state on the World; no drawing and no DOM.
//
// Breeze reads the climate (temperatures, sea level, ice) and fills in maps of wind and rainfall. Temperature
// do not read the wind or rain back. Downpour lets the carbon cycle read WHERE it rains: each ice-free land cell
// gets a weathering weight (see updateWeathering). Overcast lets the albedo read WHERE the air is humid: each
// cell gets a cloud albedo (see updateClouds).
//
// A tick is 100,000 years, so everything here is an annual-mean climatology: the winds are a fixed pattern
// by latitude, and the moisture field is the steady state that pattern settles into, not a weather forecast.
//
// How it works, in one paragraph. Each cell holds a moisture amount q (in units where the air at 15 C is
// full at 1). Moisture is carried along the wind (upwind steps, so it can't overshoot), picks up more from
// open water (faster when the air is dry and the wind blows), dries out where air sinks (the subtropics) and
// RAINS wherever the air is too humid for its latitude. How much air can hold falls steeply with temperature
// (about 7% per degree), so air cooled by climbing a mountain rains on the windward slope and arrives on the
// far side dry: that is the rain shadow. Land gives back a share of what falls on it (evaporation from soil
// and plants), so wet coasts feed damper interiors. The moisture is relaxed toward its steady state with a
// number of iterations per update; the last one is the rainfall rate of that update.
//
// Drizzle (what makes the rain map gradual). Rain switches on softly as the air nears its limit (a softplus, not a
// step), so humid air drizzles a little before it pours and no cell is exactly dry. And the belts (winds, drying,
// rain limit) are swung a few degrees north and south from one update to the next, as the seasons would, and the
// rainfall map is the running average of the updates. With fixed belts and a hard limit the bands came out razor
// sharp: on an Earth-like planet 47% of ocean and 68% of land cells read exactly zero.

const Breeze = {
  // ---------- Prescribed winds ----------
  // Tables of [|latitude| in degrees, value], blended linearly. They describe the northern hemisphere and
  // are mirrored for the southern one. Speeds are relative (1 = the strongest, in the trade and westerly belts).
  //
  //   U: eastward wind. Trades (easterly, negative) in the tropics, westerlies in mid-latitudes, polar
  //      easterlies near the poles; calm in the doldrums, the horse latitudes and at the poles.
  //   V: northward wind. Surface air flows toward the equator in the trades, poleward in the westerlies and
  //      toward the equator again in the polar easterlies (odd across the equator: flip sign in the south).
  U: [[0, -0.3], [10, -0.8], [20, -1.0], [30, -0.3], [35, 0], [45, 1.0], [55, 0.8], [62, 0], [70, -0.6], [80, -0.5], [90, -0.2]],
  V: [[0, 0], [10, -0.2], [20, -0.2], [30, -0.1], [35, 0.1], [45, 0.3], [55, 0.3], [62, 0], [70, -0.2], [90, -0.2]],

  // Where air sinks (the subtropical highs and the poles) it dries: this share of the moisture is lost
  // each iteration without raining out.
  // (Updraft: weaker than before, 0.032 at the peak instead of 0.08. The belts used to swing 7 degrees, which smeared
  // this band; fixed in place, the full strength left the subtropical sea nearly rainless.)
  SUBSIDENCE: [[0, 0], [10, 0], [20, 0.02], [28, 0.032], [35, 0.012], [45, 0.004], [55, 0], [65, 0.008], [90, 0.02]],

  // How humid the air (as a share of full) has to be before it rains at this latitude. Lower where air is
  // pushed upward (the equatorial convergence, the mid-latitude storm tracks), higher where it sinks.
  RH_CRIT: [[0, 0.7], [10, 0.75], [20, 0.8], [30, 0.8], [40, 0.65], [55, 0.55], [70, 0.7], [90, 0.9]],

  interp(table, lat) {
    if (lat <= table[0][0]) return table[0][1];
    for (let i = 1; i < table.length; i++) {
      if (lat <= table[i][0]) {
        const [l0, v0] = table[i - 1], [l1, v1] = table[i];
        return v0 + (v1 - v0) * (lat - l0) / (l1 - l0);
      }
    }
    return table[table.length - 1][1];
  },

  // Updraft: where the belts are. The tables above are written for an Earth-like planet, with the thermal
  // equator at 0, the edge of the Hadley cell (the subtropical dry belt) at 32 degrees and the storm track at 50.
  // Each update works out where those three sit on the actual planet from the band temperatures (see belts()), and
  // the tables are read through a piecewise-linear warp that maps the planet's anchors onto the tables' marks, so
  // an Earth-like planet keeps these belts and a very cold or very contrasty one moves them. Anchors are signed
  // latitudes (north positive), per hemisphere.
  TABLE_MARKS: [0, 32, 50, 90],
  DEFAULT_BELTS: { itcz: 0, hcN: 32, hcS: -32, stN: 50, stS: -50 },

  // Belt anchors from the climate: the thermal equator is the centroid of the warmest rows (a little off the equator
  // when one hemisphere is warmer); the Hadley edge widens with the equator-to-pole contrast (Held and Hou: the cell
  // reaches as far as angular momentum conservation lets the air go, which grows with the square root of the
  // contrast); the storm track sits where the temperature drops fastest toward the pole (that is where the
  // weather systems feed). Rounded to a quarter degree so the row tables can be cached.
  belts(world) {
    const { h, bandTemp } = world;
    const lat = y => 90 - 180 * (y + 0.5) / h, T = bandTemp;
    let tmax = -1e9, sw = 0, sl = 0;
    for (let y = 0; y < h; y++) if (Math.abs(lat(y)) < 35 && T[y] > tmax) tmax = T[y];
    for (let y = 0; y < h; y++) if (Math.abs(lat(y)) < 35) { const wgt = Math.exp((T[y] - tmax) / 3); sw += wgt; sl += wgt * lat(y); }
    const itcz = Math.max(-10, Math.min(10, sl / sw));
    const out = { itcz };
    for (const sgn of [1, -1]) {                         // hemisphere: +1 north, -1 south
      let teq = 0, neq = 0, tpole = 0, npole = 0, gw = 0, gl = 0;
      for (let y = 0; y < h; y++) {
        const l = lat(y) * sgn;
        if (l < 0) continue;
        if (l < 15) { teq += T[y]; neq++; } else if (l > 75) { tpole += T[y]; npole++; }
        const ny = y - sgn;                              // the row poleward of this one
        if (ny < 0 || ny >= h) continue;
        const lm = (l + lat(ny) * sgn) / 2;
        if (lm < 30 || lm > 85) continue;
        const g = (T[y] - T[ny]) / (180 / h);
        gw += g * g; gl += lm * g * g;
      }
      const contrast = Math.max(5, teq / neq - tpole / npole);
      const hc = Math.max(15, Math.min(45, Config.BREEZE_HADLEY_EDGE * Math.sqrt(contrast / Config.BREEZE_HADLEY_CONTRAST)));
      let st = gw > 0 ? gl / gw : 50;
      st = Math.max(hc + 8, Math.min(75, st));
      out[sgn > 0 ? 'hcN' : 'hcS'] = sgn * hc;
      out[sgn > 0 ? 'stN' : 'stS'] = sgn * st;
    }
    for (const k in out) out[k] = Math.round(out[k] * 4) / 4;
    return out;
  },

  // Signed latitude -> the tables' latitude (signed), through the anchors in `belts`.
  warp(lat, belts) {
    const north = lat >= belts.itcz, marks = Breeze.TABLE_MARKS;
    const anchors = north ? [belts.itcz, belts.hcN, belts.stN, 90] : [belts.itcz, belts.hcS, belts.stS, -90];
    const d = Math.abs(lat - belts.itcz);
    for (let j = 1; j < 4; j++) {
      const d0 = Math.abs(anchors[j - 1] - belts.itcz), d1 = Math.abs(anchors[j] - belts.itcz);
      if (d <= d1) { const t = marks[j - 1] + (marks[j] - marks[j - 1]) * (d - d0) / (d1 - d0); return north ? t : -t; }
    }
    return north ? 90 : -90;
  },

  // Per-row numbers for h latitude bands, row 0 at the north pole, with the belts where `belts` puts them.
  // Cached (a small map) because they only depend on h and the anchors.
  _rows: new Map(),
  rows(h, belts = Breeze.DEFAULT_BELTS) {
    const key = h + '|' + belts.itcz + ',' + belts.hcN + ',' + belts.hcS + ',' + belts.stN + ',' + belts.stS;
    const cached = Breeze._rows.get(key);
    if (cached) return cached;
    if (Breeze._rows.size > 200) Breeze._rows.clear();
    const r = { h, u: new Float64Array(h), v: new Float64Array(h), speed: new Float64Array(h),
                stepX: new Float64Array(h), stepY: new Float64Array(h), sub: new Float64Array(h), rhCrit: new Float64Array(h) };
    for (let y = 0; y < h; y++) {
      const lat = 90 - 180 * (y + 0.5) / h;           // degrees, north positive
      const beltLat = Breeze.warp(lat, belts);        // where this row sits relative to the belts, in the tables' terms
      const a = Math.abs(beltLat), sign = beltLat >= 0 ? 1 : -1;
      const u = Breeze.interp(Breeze.U, a), v = sign * Breeze.interp(Breeze.V, a);
      const cosLat = Math.max(Math.cos(lat * Math.PI / 180), 0.3); // cells get narrower toward the poles
      r.u[y] = u; r.v[y] = v; r.speed[y] = Math.hypot(u, v);
      // Cells moved per iteration (positive = east, or toward higher row numbers = south). Kept under 1
      // so the upwind step is a plain blend of two cells.
      r.stepX[y] = Math.max(-0.95, Math.min(0.95, Config.BREEZE_COURANT_X * u / cosLat));
      r.stepY[y] = Math.max(-0.95, Math.min(0.95, -Config.BREEZE_COURANT_Y * v));
      r.sub[y] = Breeze.interp(Breeze.SUBSIDENCE, a);
      r.rhCrit[y] = Breeze.interp(Breeze.RH_CRIT, a);
    }
    Breeze._rows.set(key, r);
    return r;
  },

  // ---------- State ----------
  initialState(w, h) {
    const n = w * h;
    return {
      q: new Float32Array(n),        // moisture, in units where air at 15 C is full
      next: new Float32Array(n),     // scratch for the upwind steps
      rain: new Float32Array(n),     // the rainfall map: running average of the updates' rainfall rates (units per iteration)
      belts: null,                   // Updraft: the belt anchors of the latest update (see belts())
      fall: new Float32Array(n),     // rainfall rate of the latest iteration of the current update (what land gives back to the air)
      rainInit: false,               // has `rain` been seeded from an update yet?
      full: new Float32Array(n),     // what the air in each cell can hold at its temperature
      windU: new Float32Array(n),    // Gust: each cell's wind, east component (belt wind slowed and bent by the terrain), relative units
      windV: new Float32Array(n),    // Gust: north component
      speed: new Float32Array(n),    // Gust: wind strength per cell
      fx: new Float32Array(n),       // Gust: moisture moved across each cell's east face per iteration, as a share of the donor cell (signed)
      fy: new Float32Array((h + 1) * w), // Gust: the same across the north face of each cell (row y's north face is index y*w+x; the last row is the south edge)
      el: new Float32Array(n),       // Gust: scratch, height above sea level (0 on water)
      scale: new Float32Array(Math.max(w, h)), // Gust: scratch for the outflow guard
      water: new Uint8Array(n),      // 1 where the cell is open water this update
      spun: false,                   // has the first long spin-up run yet?
      weather: new Float32Array(n),  // Downpour: weathering weight per cell (0 on water and ice; 1 = the land average of a default planet)
      weatherFactor: 1,              // Downpour: area-weighted mean of `weather` over ice-free land; scales the carbon cycle's weathering
      cover: new Float32Array(n),    // Overcast: how cloudy the sky is, 0..1, from humidity (display; nothing in the climate reads it)
      cloud: new Float32Array(n),    // Overcast: the albedo of the clouds in each cell (what albedo.js reads; each row's albedo matches the even deck)
      cloudy: false,                 // Overcast: false while there is no moisture; albedo then uses the uniform deck
      cloudMin: 0, cloudMax: 0,      // Overcast: range of `cloud`, for the readout
      cloudScale: 1,                 // Overcast: average scale applied to the patchy deck to keep each row's albedo (just under 1)
      surf: new Float64Array(w),     // Overcast: scratch, surface albedo of each cell in the row being scaled
      meanRain: 0,                   // global mean rainfall, mm per year
      landRain: 0,                   // mean over land, mm per year
      updated: -1,                   // the tick of the last update
    };
  },

  // Rainfall in mm per year for a cell. (The model works in relative units; BREEZE_RAIN_UNIT turns them
  // into millimetres so that an Earth-like planet averages about a metre a year.)
  mmPerYear(world, i) {
    return world.breeze.rain[i] * Config.BREEZE_RAIN_UNIT;
  },

  // A short name for the wind belt at a latitude row, for the hover text.
  beltName(world, y) {
    const lat = Math.abs(90 - 180 * (y + 0.5) / world.h);
    return lat < 30 ? 'trade winds' : lat < 62 ? 'westerlies' : 'polar easterlies';
  },

  // Gust: each cell's own wind. The belt wind of its row is slowed where it climbs a slope and bent along the
  // contour (the part of the wind pushing into the hill is removed, in proportion to how steep the climb is),
  // then the moisture steps are worked out from it as fluxes across cell faces. Computed in every update
  // from the current heights, so drifting plates change the winds by themselves.
  updateWind(world, rows) {
    const { w, h, height, seaLevel } = world, b = world.breeze, n = w * h;
    const el = b.el, U = b.windU, V = b.windV, S = b.speed, water = b.water;
    const power = Config.BREEZE_BLOCK_POWER, drag = Config.BREEZE_LAND_DRAG, mix = Config.BREEZE_EDDY_MIX, lim = 0.95 - 2 * mix;
    const rise = Config.BREEZE_BLOCK_RISE, cx = Config.BREEZE_COURANT_X, cy = Config.BREEZE_COURANT_Y;
    for (let i = 0; i < n; i++) el[i] = height[i] > seaLevel ? height[i] - seaLevel : 0;
    const { cosCenter } = Atmosphere.geometry(h);
    for (let y = 0; y < h; y++) {
      const row = y * w, north = (y > 0 ? y - 1 : y) * w, south = (y < h - 1 ? y + 1 : y) * w;
      const ub = rows.u[y], vb = rows.v[y], dyb = -vb;          // grid direction: south (row numbers up) is -north
      const bs = Math.sqrt(ub * ub + vb * vb);
      for (let x = 0; x < w; x++) {
        const i = row + x;
        let u = ub, dy = dyb;
        if (bs > 1e-6) {
          const gx = (el[row + (x === w - 1 ? 0 : x + 1)] - el[row + (x === 0 ? w - 1 : x - 1)]) * 0.5;
          const gy = (el[south + x] - el[north + x]) * 0.5;      // height gain per cell going south
          if (gx !== 0 || gy !== 0) {                            // (open water and flat ground keep the belt wind)
            const g = Math.sqrt(gx * gx + gy * gy), vn = (ub * gx + dyb * gy) / g; // wind speed into the slope
            if (vn > 0) {
              const x1 = Math.min(1, (vn / bs) * g / rise);      // rise per cell along the flow, over the full-block rise
              const blocked = power === 2 ? x1 * x1 : Math.pow(x1, power); // hills barely matter, ranges block hard
              const k = blocked * vn / g;
              u = ub - k * gx; dy = dyb - k * gy;
            }
          }
          if (!water[i]) { u *= drag; dy *= drag; }              // the ground slows the air before terrain does anything
        }
        U[i] = u; V[i] = -dy; S[i] = Math.sqrt(u * u + dy * dy);
      }
    }
    // Moisture fluxes. A face's speed is the mean of its two cells; the upwind cell gives. A cell can't give away
    // more than 95% in one step (converging winds would otherwise empty it twice over).
    const fx = b.fx, fy = b.fy, sc = b.scale;
    for (let y = 0; y < h; y++) {
      const row = y * w, k = cx / (cosCenter[y] > 0.3 ? cosCenter[y] : 0.3);
      for (let x = 0; x < w; x++) {                              // fx[i]: east face of cell i; first the cell's own step
        let c = k * U[row + x];
        sc[x] = c > 0.95 ? 0.95 : c < -0.95 ? -0.95 : c;
      }
      for (let x = 0; x < w; x++) fx[row + x] = 0.5 * (sc[x] + sc[x === w - 1 ? 0 : x + 1]);
      for (let x = 0; x < w; x++) {
        const f = fx[row + x], fw = fx[row + (x === 0 ? w - 1 : x - 1)];
        const out = (f > 0 ? f : 0) + (fw < 0 ? -fw : 0);
        sc[x] = out > lim ? lim / out : 1;
      }
      for (let x = 0; x < w; x++) {                              // fold the donor's guard into the face
        const f = fx[row + x];
        fx[row + x] = f > 0 ? f * sc[x] : f * sc[x === w - 1 ? 0 : x + 1];
      }
    }
    // North-south: fy[y*w+x] is the flux across the north face of row y, positive = southward (from row y-1).
    // Poles are walls.
    for (let x = 0; x < w; x++) { fy[x] = 0; fy[h * w + x] = 0; }
    for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) { const a = -cy * V[(y - 1) * w + x], c = -cy * V[y * w + x]; fy[y * w + x] = 0.5 * ((a > 0.95 ? 0.95 : a < -0.95 ? -0.95 : a) + (c > 0.95 ? 0.95 : c < -0.95 ? -0.95 : c)); }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, fn = fy[i], fs = fy[i + w];       // north face, south face
        const out = (fs > 0 ? fs : 0) + (fn < 0 ? -fn : 0);
        b.next[i] = out > lim ? lim / out : 1;                // guard per cell (next is free until the iterations start)
      }
    }
    for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, f = fy[i];
      fy[i] = f > 0 ? f * b.next[i - w] : f * b.next[i];
    }
  },

  // softplus(x) = ln(1 + e^x) for x in [-8, 8] in steps of 1/32, read by linear interpolation (the exp and log
  // would otherwise cost more than the rest of the update).
  _soft: null,
  softTable() {
    if (!Breeze._soft) {
      const t = new Float64Array(8 * 2 * 32 + 2);
      for (let k = 0; k < t.length; k++) t[k] = Math.log(1 + Math.exp(k / 32 - 8));
      Breeze._soft = t;
    }
    return Breeze._soft;
  },

  // ---------- The update ----------
  // Runs every BREEZE_STRIDE ticks (it is the costliest thing in the tick, and the climate it reads barely
  // moves in a million years). Reads world.temp, sea level and ice; writes only world.breeze.
  step(world) {
    const tick = Math.round(world.year / Config.YEARS_PER_TICK);
    const b = world.breeze;
    if (tick % Config.BREEZE_STRIDE !== 0) return;
    b.updated = tick;

    const { w, h, height, temp, ice, seaLevel } = world;
    const n = w * h;

    if (seaLevel < 0) {                   // no oceans: nothing to evaporate, so no air moisture and no rain
      b.q.fill(0); b.rain.fill(0); b.fall.fill(0); b.cover.fill(0); b.rainInit = false; b.belts = null; b.weather.fill(0); b.weatherFactor = 1; b.cloudy = false; b.meanRain = 0; b.landRain = 0; b.spun = false;
      return;
    }

    // What the air can hold, and where there is open water. Both only change between updates.
    const cc = Config.BREEZE_CC, full = b.full, water = b.water;
    for (let i = 0; i < n; i++) {
      const t = temp[i] < -60 ? -60 : temp[i] > 80 ? 80 : temp[i];
      full[i] = Math.exp(cc * (t - 15));
      water[i] = height[i] <= seaLevel ? 1 : 0;
    }

    // The belts follow the climate with a little inertia (the air takes a few million years to rearrange after an
    // ice edge jumps a row), so they glide to their new places instead of snapping.
    const target = Breeze.belts(world);
    if (!b.belts) b.belts = target;
    else { const r = Config.BREEZE_BELT_RELAX, cur = b.belts, nb = {}; for (const k in target) nb[k] = Math.round((cur[k] + r * (target[k] - cur[k])) * 4) / 4; b.belts = nb; }
    const belts = b.belts, rows = Breeze.rows(h, belts);
    Breeze.updateWind(world, rows);
    const iterations = b.spun ? Config.BREEZE_ITERATIONS : Config.BREEZE_SPINUP_ITERATIONS;
    b.spun = true;
    const evap = Config.BREEZE_EVAPORATION, rate = Config.BREEZE_RAIN_RATE;
    const recycle = Config.BREEZE_LAND_RECYCLE, iceEvap = Config.BREEZE_ICE_EVAPORATION;
    let q = b.q, next = b.next;
    const fx = b.fx, fy = b.fy, mix = Config.BREEZE_EDDY_MIX;
    const S = b.speed, fallMap = b.fall, soft = Config.BREEZE_RAIN_SOFTNESS, table = Breeze.softTable();

    for (let it = 0; it < iterations; it++) {
      // Carry moisture east or west, then north or south, as fluxes across cell faces (conserves moisture; where the
      // wind slows, moisture piles up).
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x, e = row + (x === w - 1 ? 0 : x + 1), wi = row + (x === 0 ? w - 1 : x - 1);
          const fe = fx[i], fw = fx[wi];
          next[i] = q[i] - (fe > 0 ? fe * q[i] : fe * q[e]) + (fw > 0 ? fw * q[wi] : fw * q[i]) + mix * (q[e] + q[wi] - 2 * q[i]);
        }
      }
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x, fn = fy[i], fs = fy[i + w];
          const nn = y > 0 ? next[i - w] : next[i], ns = y < h - 1 ? next[i + w] : next[i]; // poles are walls
          q[i] = next[i] - (fs > 0 ? fs * next[i] : y < h - 1 ? fs * next[i + w] : 0) + (fn > 0 ? (y > 0 ? fn * next[i - w] : 0) : fn * next[i]) + mix * (nn + ns - 2 * next[i]);
        }
      }

      // Evaporation, drying and rain in each cell.
      for (let y = 0; y < h; y++) {
        const row = y * w, keep = 1 - rows.sub[y], crit = rows.rhCrit[y];
        for (let x = 0; x < w; x++) {
          const i = row + x;
          let m = q[i] > 0 ? q[i] : 0;                                  // (the flux steps can leave rounding dust below zero)
          const cap = full[i];
          if (water[i]) {
            if (m < cap) m += S[i] * evap * (cap - m) * (ice[i] ? iceEvap : 1); // wind over open water picks up the deficit
          } else {
            m += recycle * fallMap[i];                                     // land gives back some of what fell
          }
          m *= keep;
          const limit = crit * cap;
          let fall = 0;
          if (soft > 0) {
            // Softplus of the excess in units of soft x cap: about the excess itself well above the limit, a small
            // tail below it, so humid air drizzles before it pours.
            const unit = soft * cap, ex = (m - limit) / unit;
            if (ex > -8) {
              let sp;
              if (ex >= 8) sp = ex;
              else { const f = (ex + 8) * 32, k = f | 0; sp = table[k] + (table[k + 1] - table[k]) * (f - k); }
              fall = rate * unit * sp;
            }
          } else if (m > limit) {
            fall = rate * (m - limit);
          }
          if (fall > 0) {
            if (m - fall > cap) fall = m - cap;                           // air can never stay oversaturated
            if (fall > m) fall = m;
            if (fall < 0) fall = 0;
            m -= fall;
          }
          fallMap[i] = fall;
          q[i] = m;
        }
      }
    }

    // The map is the running average of the last few updates (steadies it while the climate drifts).
    const rain = b.rain;
    if (!b.rainInit || iterations === Config.BREEZE_SPINUP_ITERATIONS) { rain.set(fallMap); b.rainInit = true; }
    else { const a = 1 / Config.BREEZE_RAIN_AVERAGING; for (let i = 0; i < n; i++) rain[i] += a * (fallMap[i] - rain[i]); }

    // Global means (area-weighted: a row near the pole is smaller).
    const { cosCenter, areaSum } = Atmosphere.geometry(h);
    let all = 0, land = 0, landArea = 0;
    for (let y = 0; y < h; y++) {
      let rowSum = 0, rowLand = 0, landCells = 0;
      for (let i = y * w, end = i + w; i < end; i++) {
        rowSum += rain[i];
        if (!water[i]) { rowLand += rain[i]; landCells++; }
      }
      all += (rowSum / w) * cosCenter[y];
      land += (rowLand / w) * cosCenter[y];
      landArea += (landCells / w) * cosCenter[y];
    }
    b.meanRain = (all / areaSum) * Config.BREEZE_RAIN_UNIT;
    b.landRain = landArea > 0 ? (land / landArea) * Config.BREEZE_RAIN_UNIT : 0;
    Breeze.updateWeathering(world);
    Breeze.updateClouds(world);
  },

  // Overcast: clouds from humidity. Two maps come out of one calculation.
  //   cover  how cloudy the sky is, 0..1: `clamp((RH - CLOUD_RH_MIN) / (1 - CLOUD_RH_MIN))` with RH = moisture over what
  //          the air can hold there. Raining air is humid, so cover follows the rain, but it is smooth where the rain
  //          map is sparse. It keeps the full pattern (wet tropics, clear subtropics, storm tracks, windward coasts,
  //          dry interiors) and is what a cloud view or the later cutaway should draw. Nothing in the climate reads it.
  //   cloud  the albedo of the clouds in each cell, which is what albedo.js reads. Within a latitude row it follows
  //          cover (CLOUD_LOCAL_CONTRAST: 0 = even, 1 = in proportion), then each row is scaled so that the row's albedo
  //          comes out exactly as under the even CLOUD_ALBEDO deck on the same surfaces (a patchy deck reflects slightly
  //          more than an even one, because a cloud's reflection is convex in its thickness, so the scale is a few
  //          percent below 1).
  // Why the climate must not feel the pattern. The energy balance is by latitude and has no cloud longwave effect,
  // which in reality cancels most of what tropical clouds do to sunlight, so letting cover move row albedos would
  // cool the tropics by degrees and undo the pole-to-equator gap that HEAT_DIFFUSION was tuned for. Holding each
  // row's albedo also keeps the global mean and the ice calibrations exactly where they were (a first version that
  // only matched the planet-wide albedo let the ice ratchet and drifted the young planet 0.6 C cooler). So the
  // tuned clouds (0.23), the runaway onset and the ice thresholds hold at every update, and the albedo only feels
  // clouds through the ice and surface mix that follows from them. A row with few humid cells would push them past
  // CLOUD_MAX_ALBEDO, so that row's local contrast is eased (never raised). With no moisture the deck is uniform.
  updateClouds(world) {
    const b = world.breeze, { w, h, height, ice, seaLevel } = world, q = b.q, full = b.full, cover = b.cover, cloud = b.cloud;
    const sf = world.albedoSurfaces;
    const r0 = Config.CLOUD_RH_MIN, inv = 1 / (1 - r0);
    const base = Config.CLOUD_ALBEDO, kl = Config.CLOUD_LOCAL_CONTRAST, cap = Config.CLOUD_MAX_ALBEDO;
    let any = 0;
    for (let i = 0, n = w * h; i < n; i++) {
      const g = (q[i] / full[i] - r0) * inv;
      cover[i] = g < 0 ? 0 : g > 1 ? 1 : g;
      any += cover[i];
    }
    if (!(any > 1e-6)) { b.cloudy = false; return; }

    let lo = 1, hi = 0, scaleSum = 0;
    for (let y = 0; y < h; y++) {
      const row = y * w, end = row + w;
      let rowCover = 0, top = 0;
      for (let i = row; i < end; i++) { rowCover += cover[i]; if (cover[i] > top) top = cover[i]; }
      rowCover /= w;
      // Shape within the row: 1 on average, more where cover is above the row's mean.
      let k = 0;
      if (rowCover > 1e-9) {
        k = kl;
        const spread = top / rowCover;
        if (spread > 1) k = Math.min(k, Math.max(0, (cap / base - 1) / (spread - 1)));
      }
      for (let i = row; i < end; i++) cloud[i] = k > 0 ? 1 + k * (cover[i] / rowCover - 1) : 1;

      // The albedo this row would have under the even deck, then the scale that gives it under the patchy one.
      let target = 0;
      const surf = b.surf;
      for (let i = row; i < end; i++) {
        const wet = seaLevel >= 0 && height[i] <= seaLevel;
        const sv = wet ? (ice[i] ? sf.seaIce : sf.ocean) : (ice[i] ? sf.snow : sf.land);
        surf[i - row] = sv;
        target += Albedo.underCloud(base, sv);
      }
      let a = 0.3, z = 1.3;
      for (let it = 0; it < 8; it++) {
        const mid = (a + z) / 2;
        let sum = 0;
        for (let i = row, j = 0; i < end; i++, j++) sum += Albedo.underCloud(base * mid * cloud[i], surf[j]);
        if (sum > target) z = mid; else a = mid;
      }
      const beta = (a + z) / 2;
      scaleSum += beta;
      for (let i = row; i < end; i++) {
        const c = Math.min(base * beta * cloud[i], cap);
        cloud[i] = c;
        if (c < lo) lo = c;
        if (c > hi) hi = c;
      }
    }
    b.cloudy = true; b.cloudMin = lo; b.cloudMax = hi; b.cloudScale = scaleSum / h;
  },

  // Downpour: where rain falls decides where rock weathers. Only the DISTRIBUTION is used, never the amount:
  // the carbon cycle's temperature law already says "warmer means wetter", and feeding absolute rain in as well
  // would count that twice and move the tuned thermostat. So each ice-free land cell's rain is taken relative to
  // the mean over ice-free land (x, mean 1) and passed through a saturating curve, x / (x + S), scaled to
  // 1 at x = 1. A wet coast gains less than a dry interior loses, so a planet with a big dry interior weathers
  // a little less in total. Dry land keeps WEATHERING_DRY_FLOOR of the rate (Breeze's last iteration rains on only
  // about a third of ice-free land, so a hard zero would make most rock inert). WEATHERING_RAIN_NORM sets default
  // planets to average 1. Ground under ice or water does not weather (weight 0), as before. If it rains
  // nowhere the weights fall back to uniform.
  updateWeathering(world) {
    const b = world.breeze, { w, h, ice } = world, water = b.water, rain = b.rain, wt = b.weather;
    const { cosCenter } = Atmosphere.geometry(h);
    let sum = 0, area = 0;
    for (let y = 0; y < h; y++) {
      for (let i = y * w, end = i + w; i < end; i++) {
        if (water[i] || ice[i]) continue;
        sum += rain[i] * cosCenter[y]; area += cosCenter[y];
      }
    }
    wt.fill(0);
    b.weatherFactor = 1;
    if (area <= 0) return;
    const S = Config.WEATHERING_RAIN_HALF, F = Config.WEATHERING_DRY_FLOOR, norm = Config.WEATHERING_RAIN_NORM, mean = sum / area;
    let total = 0;
    for (let y = 0; y < h; y++) {
      for (let i = y * w, end = i + w; i < end; i++) {
        if (water[i] || ice[i]) continue;
        const x = mean > 0 ? rain[i] / mean : 1;
        const v = mean > 0 ? (F + (1 - F) * (1 + S) * x / (x + S)) / norm : 1 / norm;
        wt[i] = v; total += v * cosCenter[y];
      }
    }
    b.weatherFactor = total / area;
  },
};

function updateBreeze(world) {
  Breeze.step(world);
}
