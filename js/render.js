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
    this.glowBuffer = document.createElement('canvas');
    this.glowBuffer.width = Config.WIDTH;
    this.glowBuffer.height = Config.HEIGHT;
    this.glowCtx = this.glowBuffer.getContext('2d');
    this.glowImage = this.glowCtx.createImageData(Config.WIDTH, Config.HEIGHT);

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
    if (view === 'biome') this.glowImage.data.fill(0);

    for (let i = 0; i < n; i++) {
      if (view === 'temperature') {
        const k = Palette.tempIndex(world.temp[i]);
        rgb[0] = Palette.temperature[k];
        rgb[1] = Palette.temperature[k + 1];
        rgb[2] = Palette.temperature[k + 2];
      } else if (view === 'biome') {
        const biome = Zones.biome(world, i);
        const c = Zones.TYPES[biome].color;                 // flat biome colors...
        let lit = Zones.shade(world, i);                    // ...lit by a fixed light from the upper left (land only)
        if (biome === Zones.MOLTEN) {
          lit = Math.max(0.82, lit);                         // lava stays bright even on the shaded side
          const g = this.glowImage.data, o = i * 4;
          g[o] = 255; g[o + 1] = 82; g[o + 2] = 16; g[o + 3] = 190;
        }
        rgb[0] = Math.min(255, c[0] * lit); rgb[1] = Math.min(255, c[1] * lit); rgb[2] = Math.min(255, c[2] * lit);
      } else if (view === 'rainfall' || view === 'wind') {
        const k = Palette.rainIndex(Breeze.mmPerYear(world, i));
        rgb[0] = Palette.rain[k]; rgb[1] = Palette.rain[k + 1]; rgb[2] = Palette.rain[k + 2];
        if (isWater(world, i)) { rgb[0] *= 0.72; rgb[1] *= 0.72; rgb[2] *= 0.72; } // the sea is a shade darker, so the coastlines show
      } else if (view === 'atmosphere') {
        terrainColor(world, i, rgb);
        rgb[0] *= 0.45; rgb[1] *= 0.45; rgb[2] *= 0.45;
        const cover = world.breeze.cover[i];
        const cloud = [224, 235, 248];
        mix(rgb, cloud, 0.88 * cover);
      } else {
        terrainColor(world, i, rgb);
        if (view === 'life') {
          // Dim the terrain so life stands out.
          rgb[0] *= 0.35; rgb[1] *= 0.35; rgb[2] *= 0.35;
          if (world.life[i]) mix(rgb, LIFE_COLOR, 1);
        } else {
          if (view !== 'elevation' && world.ice[i]) mix(rgb, ICE_COLOR, 0.85); // ice overlay on other terrain views
          if (view !== 'elevation' && world.life[i]) mix(rgb, LIFE_COLOR, 0.55); // faint green tint on other terrain views
        }
      }
      const o = i * 4;
      px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = 255;
    }

    this.bufferCtx.putImageData(this.image, 0, 0);
    if (view === 'biome') this.glowCtx.putImageData(this.glowImage, 0, 0);
    // Draw the planet twice, side by side, so the part that scrolls off one edge
    // reappears on the other.
    const cw = this.canvas.width;
    const shift = (((this.spin % world.w) + world.w) % world.w) * (cw / world.w);
    this.ctx.drawImage(this.buffer, shift, 0, cw, this.canvas.height);
    this.ctx.drawImage(this.buffer, shift - cw, 0, cw, this.canvas.height);
    if (view === 'biome') this.drawMagmaGlow(shift, cw);
    if (view === 'wind') this.drawWind(world, shift);
  }

  drawMagmaGlow(shift, width) {
    const ctx = this.ctx, blur = (width / Config.WIDTH) * 2.2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.42;
    ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(this.glowBuffer, shift, 0, width, this.canvas.height);
    ctx.drawImage(this.glowBuffer, shift - width, 0, width, this.canvas.height);
    ctx.restore();
  }

  // Arrows for each cell's own wind (Gust): the belt wind of its latitude, slowed and bent by the terrain, so
  // arrows shrink and turn along mountain ranges. Drawn on a sparse grid. North-south winds are weak next to
  // east-west ones, so their share of the arrow is stretched to be visible.
  drawWind(world, shift) {
    const ctx = this.ctx, cw = this.canvas.width, cell = cw / world.w;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    for (let y = 1; y < world.h; y += 2) {
      const cy = (y + 0.5) * cell;
      for (let x = 1; x < world.w; x += 3) {
        const i = y * world.w + x;
        const [u, v, speed] = windAt(world, i);
        if (speed < 0.12) continue;                     // calm air gets no arrow
        const temp = Palette.temperature, ti = Palette.tempIndex(world.temp[i]);
        ctx.strokeStyle = `rgb(${temp[ti]},${temp[ti + 1]},${temp[ti + 2]})`;
        const dx = u, dy = -v * 2.5;                    // screen y points south
        const norm = Math.hypot(dx, dy);
        const len = cell * (0.4 + 2.8 * Math.min(1, speed)); // stronger wind, longer arrow
        const ex = dx / norm * len / 2, ey = dy / norm * len / 2;
        for (const off of [shift, shift - cw]) {
          const cx = (x + 0.5) * cell + off;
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
    } else if (view === 'rainfall' || view === 'wind') {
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
