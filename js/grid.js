// Which cells touch which. The simulation keeps a plain rectangular array, but the map is drawn as dimetric
// diamonds with odd columns half a tile lower (tilt.js), and "next to" has to mean what the player SEES.
// So anything that moves from cell to cell (life now; transitions and units later) asks here.
//
// Eight neighbors. N/S are (x, y -+ 1) and E/W are (x +- 2, y): tiles touching at corners. The diagonals
// share an edge, and which row they are in depends on whether the column is even or odd.
// (Wind and rain are not here on purpose: they are a fluid on the geographic grid, not tile-to-tile hops.)

const Grid = {
  DIRS: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],

  STEPS: {   // [dx, dy for an even column, dy for an odd column]
    N: [0, -1, -1], S: [0, 1, 1], E: [2, 0, 0], W: [-2, 0, 0],
    NE: [1, -1, 0], SE: [1, 0, 1], SW: [-1, 0, 1], NW: [-1, -1, 0],
  },

  // Index of the cell one step from cell i in direction `dir`, or -1 past a pole. East-west wraps.
  neighbor(i, dir) {
    const w = Config.WIDTH, x = i % w, y = (i / w) | 0;
    const [dx, even, odd] = Grid.STEPS[dir];
    const ny = y + (x & 1 ? odd : even);
    return ny < 0 || ny >= Config.HEIGHT ? -1 : ny * w + (x + dx + w) % w;
  },
};
