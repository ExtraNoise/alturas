// Draws a World onto a <canvas>.
//
// We write one pixel per cell into a tiny off-screen image, then stretch it onto
// the visible canvas with smoothing turned off, so every cell becomes a crisp square.

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    canvas.width = Config.WIDTH * Config.CELL_SIZE;
    canvas.height = Config.HEIGHT * Config.CELL_SIZE;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false; // must come after setting width/height (that resets it)

    this.buffer = document.createElement('canvas');
    this.buffer.width = Config.WIDTH;
    this.buffer.height = Config.HEIGHT;
    this.bufferCtx = this.buffer.getContext('2d');
    this.image = this.bufferCtx.createImageData(Config.WIDTH, Config.HEIGHT);

    // How far the planet has been spun, in cells (view only; the simulation never sees it).
    // Positive = surface shifted right. The map wraps east-west, so any value is valid.
    this.spin = 0;
  }

  // Converts a screen column (0..w, fractional) to the world column it is showing.
  screenToWorldX(sx, w) {
    return (((Math.floor(sx - this.spin)) % w) + w) % w;
  }

  draw(world, view) {
    const px = this.image.data;
    const n = world.w * world.h;
    const rgb = [0, 0, 0];

    for (let i = 0; i < n; i++) {
      if (view === 'temperature') {
        const k = Palette.tempIndex(world.temp[i]);
        rgb[0] = Palette.temperature[k];
        rgb[1] = Palette.temperature[k + 1];
        rgb[2] = Palette.temperature[k + 2];
      } else if (view === 'rainfall') {
        const k = Palette.rainIndex(Breeze.mmPerYear(world, i));
        rgb[0] = Palette.rain[k]; rgb[1] = Palette.rain[k + 1]; rgb[2] = Palette.rain[k + 2];
        if (isWater(world, i)) { rgb[0] *= 0.72; rgb[1] *= 0.72; rgb[2] *= 0.72; } // the sea is a shade darker, so the coastlines show
      } else {
        terrainColor(world, i, rgb);
        if (view === 'wind') {
          // Dim the terrain; the arrows (drawn below) carry the message. Rows with stronger wind glow faintly.
          const gust = Breeze.rows(world.h).speed[(i / world.w) | 0];
          rgb[0] *= 0.55; rgb[1] *= 0.55; rgb[2] *= 0.55;
          mix(rgb, WIND_COLOR, 0.35 * gust);
        } else if (view === 'life') {
          // Dim the terrain so life stands out.
          rgb[0] *= 0.35; rgb[1] *= 0.35; rgb[2] *= 0.35;
          if (world.life[i]) mix(rgb, LIFE_COLOR, 1);
        } else {
          if (world.ice[i]) mix(rgb, ICE_COLOR, 0.85);  // sea ice and snow
          if (world.life[i]) mix(rgb, LIFE_COLOR, 0.55); // faint green tint on the main map
        }
      }
      const o = i * 4;
      px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = 255;
    }

    this.bufferCtx.putImageData(this.image, 0, 0);
    // Draw the planet twice, side by side, so the part that scrolls off one edge
    // reappears on the other.
    const cw = this.canvas.width;
    const shift = (((this.spin % world.w) + world.w) % world.w) * (cw / world.w);
    this.ctx.drawImage(this.buffer, shift, 0, cw, this.canvas.height);
    this.ctx.drawImage(this.buffer, shift - cw, 0, cw, this.canvas.height);
    if (view === 'wind') this.drawWind(world, shift);
  }

  // Arrows for the prescribed winds, on a sparse grid. Winds depend only on latitude (see breeze.js), so each
  // row's arrow is the same all the way round. North-south winds are weak next to east-west ones, so their
  // share of the arrow is stretched to be visible.
  drawWind(world, shift) {
    const ctx = this.ctx, cw = this.canvas.width, cell = cw / world.w;
    const rows = Breeze.rows(world.h);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (let y = 1; y < world.h; y += 3) {
      const u = rows.u[y], v = rows.v[y];
      const speed = Math.hypot(u, v);
      if (speed < 0.12) continue;                       // calm belts get no arrow
      const dx = u, dy = -v * 2.5;                      // screen y points south
      const norm = Math.hypot(dx, dy);
      const len = cell * (1.6 + 2.8 * Math.min(1, speed)); // stronger wind, longer arrow
      const ex = dx / norm * len / 2, ey = dy / norm * len / 2;
      const cy = (y + 0.5) * cell;
      for (let x = 2; x < world.w; x += 4) {
        for (const off of [shift, shift - cw]) {
          const cx = (x + 0.5) * cell + off;
          if (cx < -len || cx > cw + len) continue;
          ctx.beginPath();
          ctx.moveTo(cx - ex, cy - ey);
          ctx.lineTo(cx + ex, cy + ey);
          const ang = Math.atan2(ey, ex), head = cell * 0.55;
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

const WIND_COLOR = [150, 200, 240];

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
    } else if (view === 'rainfall') {
      c = [Palette.rain[x * 3], Palette.rain[x * 3 + 1], Palette.rain[x * 3 + 2]];
    } else if (view === 'wind') {
      const t = x / 255;
      c = [40 + (WIND_COLOR[0] - 40) * t, 50 + (WIND_COLOR[1] - 50) * t, 70 + (WIND_COLOR[2] - 70) * t];
    } else if (view === 'life') {
      c = x < 128 ? [20, 20, 25] : LIFE_COLOR;
    } else {
      c = [Palette.elevation[x * 3], Palette.elevation[x * 3 + 1], Palette.elevation[x * 3 + 2]];
    }
    img.data.set([c[0], c[1], c[2], 255], x * 4);
  }
  ctx.putImageData(img, 0, 0);
}
