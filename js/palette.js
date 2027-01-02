// Color ramps. Everything here returns plain [r, g, b] numbers (0-255).

// Linear interpolation along a list of [value, [r, g, b]] stops (values ascending).
function rampColor(stops, v) {
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [v0, c0] = stops[i - 1];
      const [v1, c1] = stops[i];
      const t = (v - v0) / (v1 - v0);
      return [c0[0] + (c1[0] - c0[0]) * t,
              c0[1] + (c1[1] - c0[1]) * t,
              c0[2] + (c1[2] - c0[2]) * t];
    }
  }
  return stops[stops.length - 1][1];
}

// Height ramp: near-black low -> brown middle -> near-white high.
const ELEVATION_STOPS = [
  [0,   [14, 14, 15]],
  [85,  [57, 51, 47]],
  [170, [156, 146, 135]],
  [255, [246, 244, 240]],
];

// Temperature ramp, currently in degrees C.
// Note: 0 acts as freezing point, 100 acts as boiling point.
const TEMP_MIN = -60;
const TEMP_MAX = 160;
const TEMP_STOPS = [
  [-60, [55, 13, 142]],
  [-1, [136, 27, 158]],
  [1,  [233, 81, 131]],
  [30,  [255, 133, 69]],
  [99,  [255, 183, 27]],
  [101, [255, 238, 145]],
  [160, [255, 255, 255]],
];

// Rainfall ramp, in mm per year: dry sand -> green -> blue -> violet. Everything at or above RAIN_MAX is the last color.
const RAIN_MAX = 3000;
const RAIN_STOPS = [
  [0,    [232, 214, 160]],
  [50,   [224, 214, 120]], // Hyper-arid
  [250,  [170, 200, 110]], // Below this is a desert
  [600,  [80, 170, 100]],  // It's, like, California
  [1600, [30, 130, 130]],
  [2700, [30, 90, 170]],
  [3000, [60, 50, 150]],
];

const SHALLOW_WATER = [60, 130, 200];
const DEEP_WATER = [8, 24, 90];
const ICE_COLOR = [236, 244, 250];
const LIFE_COLOR = [90, 230, 110];
// Life view: one color per branch of the tree (others get LIFE_COLOR).
const BRANCH_COLORS = { domn: [90, 215, 235], euky: [150, 235, 120], arpl: [40, 170, 70], meta: [240, 130, 150] };

// Precomputed lookup tables so drawing is just array reads.
const Palette = {
  elevation: new Uint8ClampedArray(256 * 3),                      // index = height 0..255
  temperature: new Uint8ClampedArray((TEMP_MAX - TEMP_MIN + 1) * 3), // index = degrees C - TEMP_MIN
  rain: new Uint8ClampedArray(256 * 3),                           // index = rainfall scaled to 0..255 over 0..RAIN_MAX

  tempIndex(t) {
    const i = Math.round(t) - TEMP_MIN;
    return (i < 0 ? 0 : i > TEMP_MAX - TEMP_MIN ? TEMP_MAX - TEMP_MIN : i) * 3;
  },

  rainIndex(mm) {
    const i = Math.round(mm / RAIN_MAX * 255);
    return (i < 0 ? 0 : i > 255 ? 255 : i) * 3;
  },
};

for (let h = 0; h < 256; h++) {
  const c = rampColor(ELEVATION_STOPS, h);
  Palette.elevation.set(c, h * 3);
}
for (let t = TEMP_MIN; t <= TEMP_MAX; t++) {
  const c = rampColor(TEMP_STOPS, t);
  Palette.temperature.set(c, (t - TEMP_MIN) * 3);
}
for (let i = 0; i < 256; i++) {
  Palette.rain.set(rampColor(RAIN_STOPS, i / 255 * RAIN_MAX), i * 3);
}
