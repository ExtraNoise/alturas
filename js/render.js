// Draws a World onto a <canvas>.
//
// Two steps. The whole planet is painted into an off-screen `layer` as dimetric tiles (tilt.js), only when
// the world or the view changes. A camera then copies the layer to the visible canvas, so spinning, zooming
// and panning stay cheap.

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    canvas.width = Config.VIEW_W;
    canvas.height = Config.VIEW_H;
    this.ctx = canvas.getContext('2d');
    this.layer = makeCanvas(Tilt.worldW(), Tilt.worldH()); // the whole planet, art at 1:1
    this.layerCtx = this.layer.getContext('2d');
    this.tiles = new TiltView(() => { this.stale = true; this.onAssets(); });
    this.onAssets = () => {};          // main.js asks for a redraw when the spritesheet arrives

    this.stale = true;                 // does the layer need repainting?
    this.painted = null;               // which view the layer holds, and when a data view was last painted
    this.paintedAt = 0;

    // Camera (view only; the simulation never sees it).
    // spin = how far the planet has been turned, in cells (positive = surface shifted right; it wraps).
    // panY = vertical offset in world pixels, only non-zero when zoomed in.
    this.spin = 0;
    this.panY = 0;
    this.zoom = 1;
  }

  // ---------- Camera ----------
  get offsetX() { return this.spin * Config.TILE_W / 2; } // one column

  // Screen pixels per world pixel. 1x fits the whole planet (never enlarging past 1:1), 2x is 1:1, 4x is 2:1.
  get scale() {
    return this.zoom === 1 ? Math.min(1, Config.VIEW_W / Tilt.worldW(), Config.VIEW_H / Tilt.worldH()) : this.zoom / 2;
  }

  clampPan() {
    const room = Config.VIEW_H / this.scale - Tilt.worldH(); // negative when there is somewhere to pan to
    this.panY = room >= 0 ? room / 2 : Math.min(0, Math.max(room, this.panY));
  }

  resetCamera() { this.spin = 0; this.panY = 0; this.zoom = 1; this.clampPan(); }

  // Changes zoom while keeping the world point under canvas pixel (sx, sy) where it is.
  zoomAt(zoom, sx = Config.VIEW_W / 2, sy = Config.VIEW_H / 2) {
    const from = this.scale;
    const wx = sx / from - this.offsetX, wy = sy / from - this.panY;
    this.zoom = zoom;
    const to = this.scale;
    this.spin = (sx / to - wx) / (Config.TILE_W / 2);
    this.panY = sy / to - wy;
    this.clampPan();
  }

  // Drag by a distance given in canvas pixels.
  pan(dx, dy) {
    this.spin += dx / this.scale / (Config.TILE_W / 2);
    this.panY += dy / this.scale;
    this.clampPan();
  }

  // The cell under canvas pixel (sx, sy) as { x, y }, or null for empty space.
  pick(sx, sy) {
    const w = Tilt.worldW();
    const wx = (((sx / this.scale - this.offsetX) % w) + w) % w;
    return this.tiles.pick(wx, sy / this.scale - this.panY);
  }

  // ---------- Drawing ----------
  draw(world, view) {
    if (this.stale) {
      if (view === 'biome') {
        this.tiles.update(this.layerCtx, world);
        this.painted = view;
        this.stale = this.tiles.waiting;
      } else if (view !== this.painted || performance.now() - this.paintedAt >= Config.LIFE_REDRAW_MS) {
        // A data view repaints every pixel, so a running planet only gets a few a second.
        this.tiles.paintData(this.layerCtx, (i, rgb) => dataColor(world, i, view, rgb));
        this.tiles.forget();
        if (view === 'wind') this.drawWind(world);
        this.painted = view;
        this.paintedAt = performance.now();
        this.stale = false;
      }
    }
    this.present();
  }

  // Copies the layer to the screen side by side, so what scrolls off one edge reappears on the other.
  // Shrunk art is smoothed (dropping pixels would chew it up); 1:1 and larger stays crisp.
  present() {
    const ctx = this.ctx, w = Tilt.worldW(), z = this.scale;
    const shift = ((this.offsetX % w) + w) % w;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, Config.VIEW_W, Config.VIEW_H);
    ctx.imageSmoothingEnabled = z < 1;
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(z, 0, 0, z, Math.round(shift * z), Math.round(this.panY * z)); // whole screen pixels only
    for (let x = -w; x * z + shift * z < Config.VIEW_W; x += w) ctx.drawImage(this.layer, x, 0);
  }

  // Arrows for each cell's own wind (Gust): the belt wind of its latitude, slowed and bent by the terrain, so
  // arrows shrink and turn along mountain ranges. Colored by the cell's temperature. Drawn on a sparse grid. North-south winds are weak next to
  // east-west ones, so their share of the arrow is stretched to be visible.
  drawWind(world) {
    const ctx = this.layerCtx, cw = Tilt.worldW(), cell = Config.TILE_H;
    ctx.save();
    ctx.lineWidth = 2.7;
    ctx.lineCap = 'round';
    for (let y = 1; y < world.h; y += 2) {
      for (let x = 1; x < world.w; x += 4) {          // all odd columns, so each row of arrows is level
        const i = y * world.w + x;
        const cy = Tilt.tileY(x, y) + Config.TILE_H / 2;
        const [u, v, speed] = windAt(world, i);
        if (speed < 0.12) continue;                     // calm air gets no arrow
        const temp = Palette.temperature, ti = Palette.tempIndex(world.temp[i]);
        ctx.strokeStyle = `rgb(${temp[ti]},${temp[ti + 1]},${temp[ti + 2]})`;
        const dx = u, dy = -v * 2.5;                    // screen y points south
        const norm = Math.hypot(dx, dy);
        const len = cell * (0.4 + 2.8 * Math.min(1, speed)); // stronger wind, longer arrow
        const ex = dx / norm * len / 2, ey = dy / norm * len / 2;
        for (const off of [0, cw, -cw]) {                // arrows crossing the seam are drawn on both sides
          const cx = Tilt.tileX(x) + Config.TILE_W / 2 + off;
          if (cx < -len || cx > cw + len) continue;
          ctx.beginPath();
          ctx.moveTo(cx - ex, cy - ey);
          ctx.lineTo(cx + ex, cy + ey);
          const ang = Math.atan2(ey, ex), head = Math.min(cell * 0.42, len * 0.5);
          ctx.moveTo(cx + ex - head * Math.cos(ang - 0.5), cy + ey - head * Math.sin(ang - 0.5));
          ctx.lineTo(cx + ex, cy + ey);
          ctx.lineTo(cx + ex - head * Math.cos(ang + 0.5), cy + ey - head * Math.sin(ang + 0.5));
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
}

// [east, north, strength] of the wind in a cell: its own (Breeze fills it each update) once the planet has
// oceans, otherwise the plain belt wind of its row.
function windAt(world, i) {
  const b = world.breeze;
  if (b.updated >= 0 && world.seaLevel >= 0) return [b.windU[i], b.windV[i], b.speed[i]];
  const rows = Breeze.rows(world.h), y = (i / world.w) | 0;
  return [rows.u[y], rows.v[y], rows.speed[y]];
}

// The color of cell i in a data view (everything but Biome), written into rgb.
function dataColor(world, i, view, rgb) {
  if (view === 'temperature') {
    const k = Palette.tempIndex(world.temp[i]);
    rgb[0] = Palette.temperature[k]; rgb[1] = Palette.temperature[k + 1]; rgb[2] = Palette.temperature[k + 2];
  } else if (view === 'wind') {                          // the Climate view: rain colors, arrows drawn on top
    const k = Palette.rainIndex(Breeze.mmPerYear(world, i));
    rgb[0] = Palette.rain[k]; rgb[1] = Palette.rain[k + 1]; rgb[2] = Palette.rain[k + 2];
    if (isWater(world, i)) { rgb[0] *= 0.72; rgb[1] *= 0.72; rgb[2] *= 0.72; } // the sea is a shade darker, so the coastlines show
  } else if (view === 'atmosphere') {
    terrainColor(world, i, rgb);
    rgb[0] *= 0.45; rgb[1] *= 0.45; rgb[2] *= 0.45;
    mix(rgb, CLOUD_COLOR, 0.88 * world.breeze.cover[i]);
  } else {                                               // Elevation (bare terrain) and Life
    terrainColor(world, i, rgb);
    if (view === 'life') {
      rgb[0] *= 0.35; rgb[1] *= 0.35; rgb[2] *= 0.35;    // dim the terrain so life stands out
      const top = world.bio.topFlora[i] || world.bio.topFauna[i]; // plants first, then the most advanced animal
      if (top) mix(rgb, BRANCH_COLORS[Life.species[top].branch] || LIFE_COLOR, 1);
    }
  }
}

const CLOUD_COLOR = [224, 235, 248];

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Land uses the near-black -> brown -> near-white ramp; water is shaded by depth.
function terrainColor(world, i, out) {
  const h = world.height[i];
  if (isWater(world, i)) {
    const depth = (world.seaLevel - h) / Math.max(1, world.seaLevel); // 0 = shore, 1 = deepest
    out[0] = SHALLOW_WATER[0] + (DEEP_WATER[0] - SHALLOW_WATER[0]) * depth;
    out[1] = SHALLOW_WATER[1] + (DEEP_WATER[1] - SHALLOW_WATER[1]) * depth;
    out[2] = SHALLOW_WATER[2] + (DEEP_WATER[2] - SHALLOW_WATER[2]) * depth;
  } else {
    out[0] = Palette.elevation[h * 3];
    out[1] = Palette.elevation[h * 3 + 1];
    out[2] = Palette.elevation[h * 3 + 2];
  }
}

function mix(out, color, amount) {
  out[0] += (color[0] - out[0]) * amount;
  out[1] += (color[1] - out[1]) * amount;
  out[2] += (color[2] - out[2]) * amount;
}

// Fills the thin legend strip under the map to match the current view.
function drawLegend(canvas, view) {
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(256, 1);
  for (let x = 0; x < 256; x++) {
    let c;
    if (view === 'temperature') {
      const k = Palette.tempIndex(TEMP_MIN + (x / 255) * (TEMP_MAX - TEMP_MIN));
      c = [Palette.temperature[k], Palette.temperature[k + 1], Palette.temperature[k + 2]];
    } else if (view === 'wind') {
      c = [Palette.rain[x * 3], Palette.rain[x * 3 + 1], Palette.rain[x * 3 + 2]];
    } else if (view === 'atmosphere') {
      const t = x / 255;
      c = [35 + (224 - 35) * t, 42 + (235 - 42) * t, 52 + (248 - 52) * t];
    } else if (view === 'biome') {
      c = Zones.TYPES[Math.floor(x * Zones.TYPES.length / 256)].color; // one solid block per biome
    } else if (view === 'life') {
      c = x < 128 ? [20, 20, 25] : LIFE_COLOR;
    } else {
      c = [Palette.elevation[x * 3], Palette.elevation[x * 3 + 1], Palette.elevation[x * 3 + 2]];
    }
    img.data.set([c[0], c[1], c[2], 255], x * 4);
  }
  ctx.putImageData(img, 0, 0);
}
