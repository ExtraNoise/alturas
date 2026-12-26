// Atmosphere physics. Pure functions plus one small state object; no drawing and no DOM.
//
// The planet's temperature comes from a classic zonal energy-balance model (North, Budyko):
//
//   absorbed sunlight  =  outgoing heat  +  heat carried toward the poles
//   Q(lat) * (1 - albedo(lat))  =  (A + B*T - greenhouse forcing)  -  D * (spread of T over latitude)
//
// Q is the sunlight reaching each latitude band averaged over a year (it depends on Sol's
// brightness and the axial tilt). Each band has its own albedo (see albedo.js: it depends on
// how much of the band is land, sea or ice). A + B*T is the heat the planet radiates; A and B already
// include today's greenhouse, so the greenhouse "forcing" here is only the CHANGE from
// today's gas levels. D moves heat between latitude bands (the air and sea carrying warmth
// poleward). One tick is 100,000 years, far longer than the atmosphere takes to settle, so
// each tick solves for the steady state directly instead of stepping it slowly.
//
// Composition is kept as partial pressures in bar. Players never edit it directly.

const Atmosphere = {
  // ---------- Composition ----------
  initialState() {
    const a = Config.INITIAL_ATMOSPHERE;
    return { pN2: a.N2, pO2: a.O2, pCO2: a.CO2, pCH4: a.CH4 };
  },

  totalPressure(s) {
    return s.pN2 + s.pO2 + s.pCO2 + s.pCH4;
  },

  // ---------- Greenhouse ----------
  // Extra heat trapped compared with the reference atmosphere, in W/m^2 (positive = warmer).
  // Both gases are measured by how much of them there is (partial pressure), not by their
  // share of the air, so a thick CO2 atmosphere keeps trapping more heat.
  forcingCO2(pBar) {
    // Myhre et al. (1998): a logarithm, so each doubling adds the same heat.
    let f = pBar > 0 ? 5.35 * Math.log(pBar / Config.CO2_REF_PRESSURE) : -Infinity;
    // That law was fitted for thin skies and falls far short in thick ones (pressure broadens
    // the absorption bands). This extra term is what lets a snowball's CO2 pile-up break the ice.
    if (pBar > Config.CO2_THICK_PRESSURE) f += Config.CO2_THICK_FORCING * Math.log(pBar / Config.CO2_THICK_PRESSURE);
    return Math.max(f, -Config.MAX_GREENHOUSE_LOSS); // a nearly empty sky isn't infinitely cold
  },

  forcingCH4(pBar) {
    // Myhre et al. (1998): square-root law (methane saturates more slowly than CO2).
    // 1 bar = 1e9 nanobar, and the law's constants are per ppb of a one-bar atmosphere.
    return 0.036 * (Math.sqrt(Math.max(pBar, 0) * 1e9) - Math.sqrt(Config.CH4_REF_PRESSURE * 1e9));
  },

  forcing(s) {
    const co2 = Atmosphere.forcingCO2(s.pCO2);
    const ch4 = Atmosphere.forcingCH4(s.pCH4);
    return { co2, ch4, total: co2 + ch4 };
  },

  // ---------- Sunlight ----------
  // Sol's brightness relative to today, `year` years after the planet formed. The Sun was
  // about 70% as bright when the Earth was young and has brightened since (Gough 1981).
  luminosity(year) {
    const denom = 1 + 0.4 * (1 - year / Config.SOL_AGE_NOW);
    return 1 / Math.max(denom, 0.1);
  },

  // Second Legendre coefficient of the yearly-average sunlight distribution. Tilt 23.5 gives
  // about -0.476 (tropics get more than poles); a planet tipped on its side would flip sign.
  insolationS2(tiltDeg) {
    const c = Math.cos(tiltDeg * Math.PI / 180);
    return -(5 / 8) * (3 * c * c - 1) / 2;
  },

  // ---------- Latitude bands ----------
  // Geometry for h bands of equal latitude height, row 0 at the north pole.
  // Cached because it only depends on h.
  _geom: null,
  geometry(h) {
    if (Atmosphere._geom && Atmosphere._geom.h === h) return Atmosphere._geom;
    const cosCenter = new Float64Array(h);  // cos(latitude) at each band's center = its relative area
    const sinCenter = new Float64Array(h);  // sin(latitude) at each band's center
    const cosFace = new Float64Array(h);    // cos(latitude) at the border below band y (0 at the south pole)
    for (let y = 0; y < h; y++) {
      const lat = Math.PI / 2 - Math.PI * (y + 0.5) / h;
      cosCenter[y] = Math.cos(lat);
      sinCenter[y] = Math.sin(lat);
      cosFace[y] = y === h - 1 ? 0 : Math.sin(Math.PI * (y + 1) / h);
    }
    let areaSum = 0;
    for (let y = 0; y < h; y++) areaSum += cosCenter[y];
    Atmosphere._geom = {
      h, cosCenter, sinCenter, cosFace, areaSum,
      sun: new Float64Array(h),
      lo: new Float64Array(h), di: new Float64Array(h), up: new Float64Array(h), rhs: new Float64Array(h),
    };
    return Atmosphere._geom;
  },

  // Fills `out[y]` with the yearly-average sunlight reaching each latitude band, in W/m^2.
  bandSunlight(out, h, solarConstant, tilt) {
    const { sinCenter } = Atmosphere.geometry(h);
    const s2 = Atmosphere.insolationS2(tilt);
    for (let y = 0; y < h; y++) {
      const x = sinCenter[y];
      const p2 = (3 * x * x - 1) / 2;                              // second Legendre polynomial of sin(latitude)
      out[y] = (solarConstant / 4) * (1 + s2 * p2);
    }
    return out;
  },

  // Fills `out[y]` with each band's sea-level temperature in degrees C.
  // `p` = { solarConstant (W/m^2), albedo (one value per band, 0..1), tilt (degrees), forcing (W/m^2) }.
  solveBandTemps(out, h, p) {
    const g = Atmosphere.geometry(h);
    const { A, B, D } = { A: Config.OLR_A, B: Config.OLR_B, D: Config.HEAT_DIFFUSION };
    const dLat = Math.PI / h;
    const { sun, lo, di, up, rhs, cosCenter, cosFace } = g;
    Atmosphere.bandSunlight(sun, h, p.solarConstant, p.tilt);

    for (let y = 0; y < h; y++) {
      rhs[y] = sun[y] * (1 - p.albedo[y]) - A + p.forcing;

      // Heat flowing across the borders above and below this band (finite-volume Laplacian).
      const k = D / (cosCenter[y] * dLat * dLat);
      const above = y === 0 ? 0 : k * cosFace[y - 1];
      const below = k * cosFace[y];
      lo[y] = -above;
      up[y] = -below;
      di[y] = B + above + below;
    }

    // Tridiagonal solve (Thomas algorithm). The matrix is strictly diagonally dominant,
    // so this is stable without any pivoting.
    for (let y = 1; y < h; y++) {
      const m = lo[y] / di[y - 1];
      di[y] -= m * up[y - 1];
      rhs[y] -= m * rhs[y - 1];
    }
    out[h - 1] = rhs[h - 1] / di[h - 1];
    for (let y = h - 2; y >= 0; y--) out[y] = (rhs[y] - up[y] * out[y + 1]) / di[y];
  },

  // The global-mean sea-level temperature (area-weighted), in degrees C, before core heat is
  // added. Heat moving between latitudes cannot change the average, so this is exact and needs
  // no solve: sunlight absorbed = heat radiated. `albedo` is the planet-wide effective value
  // (world.planetaryAlbedo: the sunlight-weighted average of the bands).
  meanSeaLevelTemp(solarConstant, albedo, forcing) {
    return (solarConstant / 4 * (1 - albedo) - Config.OLR_A + forcing) / Config.OLR_B;
  },
};
