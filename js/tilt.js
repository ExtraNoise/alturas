// Tilt: the dimetric map. Drawing only; the simulation still sees a plain rectangular grid.
//
// Layout. Every cell is one 2:1 diamond. Column x sits TILE_W / 2 further right than the last, odd columns
// sit TILE_H / 2 lower, and rows are TILE_H apart, so each simulation row is a zigzag and the rows interlock
// with no gaps. With an even WIDTH the zigzag meets itself cleanly at the east-west seam.
//
// Which tiles count as neighbors is in grid.js.
//
// Spritesheet (Config.SPRITESHEET): biomes are a row of 32x32 frames at SHEET_BIOME_Y, one per Zones.TYPES
// entry, the diamond filling the bottom TILE_H rows. Lifeforms sit wherever the catalog says (flora 32x32,
// fauna 32x64), bottom-aligned with the tile. Each tile draws biome, then flora, then fauna, in one back to
// front pass, so tall art overlaps what is behind it.

const Tilt = {
  // Top-left corner of a cell's diamond in world pixels. Its center lines up with the flat views' column.
  tileX(x) { return x * Config.TILE_W / 2 + Config.TILE_W / 4 - Config.TILE_W / 2; },
  tileY(x, y) { return Tilt.top() + y * Config.TILE_H + (x & 1) * Config.TILE_H / 2; },

  // Space above the first row, so the lowest tile ends flush with the bottom of the canvas.
  top() { return Config.VIEW_H - (Config.HEIGHT * Config.TILE_H + Config.TILE_H / 2); },

  // Half the width of the diamond on pixel row r (0..TILE_H-1). Rows are 2, 6, 10 ... 30, 30 ... 6, 2 pixels
  // wide, which tiles exactly: no gaps and no overlaps.
  halfWidth(r) { return 2 * Math.min(r, Config.TILE_H - 1 - r) + 1; },

  // Height of a species' frame on the sheet: flora 32x32, fauna 32x64.
  frameHeight(s) { return s.kind === 'flora' ? Config.SPRITE_H : Config.SPRITE_H * 2; },

  // Is pixel (px, py), measured from a diamond's top-left corner, inside it?
  inside(px, py) {
    if (py < 0 || py >= Config.TILE_H) return false;
    const half = Tilt.halfWidth(Math.floor(py)), mid = Config.TILE_W / 2;
    return px >= mid - half && px < mid + half;
  },
};

// Hillshade is rounded to steps this big, so each lit version of a tile is made once and reused.
const SHADE_STEP = 0.05;

class TiltView {
  constructor(onLoad) {
    this.cache = new Map();   // "biome,shade" -> canvas
    this.sheet = null;        // the loaded spritesheet, if any
    this.glow = null;         // molten glow layer, made on first use
    this.look = new Int16Array(Config.WIDTH * Config.HEIGHT); // what each cell should show: biome and light level
    this.shown = new Int16Array(this.look.length);            // ...and what the layer shows now (-1 = nothing)
    this.lifeLook = new Int32Array(this.look.length);         // the same pair for the lifeforms on top
    this.lifeShown = new Int32Array(this.look.length);
    this.paintedAt = 0;       // when the map was last repainted
    this.waiting = false;     // is a lifeform repaint being held back?
    this.forget();
    if (Config.SPRITESHEET) {
      const img = new Image();
      img.onload = () => { this.sheet = img; this.cache.clear(); this.forget(); onLoad(); };
      img.onerror = () => console.warn('No spritesheet at ' + Config.SPRITESHEET + '; using placeholder colors.');
      img.src = Config.SPRITESHEET;
    }
  }

  // One frame of one biome at one light level.
  tile(biome, level) {
    const key = biome + ',' + level;
    let c = this.cache.get(key);
    if (c) return c;
    const { TILE_W: w, TILE_H: h, SPRITE_H: sh } = Config;
    c = makeCanvas(w, sh);
    const ctx = c.getContext('2d');
    const lit = level * SHADE_STEP;
    if (this.sheet) {
      ctx.drawImage(this.sheet, biome * w, Config.SHEET_BIOME_Y, w, sh, 0, 0, w, sh);
      if (lit !== 1) {  // tint only the art's own pixels (works for images loaded from file://, unlike reading them)
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = lit < 1 ? `rgba(0,0,0,${1 - lit})` : `rgba(255,255,255,${(lit - 1) * 0.45})`;
        ctx.fillRect(0, 0, w, sh);
      }
    } else {
      const rgb = Zones.TYPES[biome].color.map((v) => Math.min(255, Math.round(v * lit)));
      for (let r = 0; r < h; r++) {
        const half = Tilt.halfWidth(r);
        ctx.fillStyle = `rgb(${rgb})`;
        ctx.fillRect(w / 2 - half, sh - h + r, half * 2, 1);
        if (r >= h / 2) {  // a faint lower edge, so single tiles can be told apart
          ctx.fillStyle = 'rgba(0,0,0,0.14)';
          ctx.fillRect(w / 2 - half, sh - h + r, 2, 1);
          ctx.fillRect(w / 2 + half - 2, sh - h + r, 2, 1);
        }
      }
    }
    this.cache.set(key, c);
    return c;
  }

  // Call when the layer has been used for something else, so the next update repaints.
  forget() { this.shown.fill(-1); }

  // Works out every cell's look and repaints only if something is different. Most frames of a running planet
  // change nothing you can see, and comparing is far cheaper than drawing 4800 tiles.
  update(ctx, world) {
    const look = this.look;
    let ground = false, life = false;
    for (let i = 0; i < look.length; i++) {
      const biome = Zones.biome(world, i);
      let lit = Zones.shade(world, i);                        // light from the upper left (land only)
      if (biome === Zones.MOLTEN) lit = Math.max(0.82, lit);  // lava stays bright on the shaded side
      look[i] = biome * 64 + Math.round(lit / SHADE_STEP);
      this.lifeLook[i] = world.bio.topFlora[i] * 65536 + world.bio.topFauna[i];
      if (look[i] !== this.shown[i]) ground = true;
      if (this.lifeLook[i] !== this.lifeShown[i]) life = true;
    }
    // Lifeforms change nearly every tick, and repainting that often costs frames. Let them wait a moment;
    // `waiting` asks the renderer to come back.
    const now = performance.now();
    this.waiting = !ground && life && now - this.paintedAt < Config.LIFE_REDRAW_MS;
    if (this.waiting || (!ground && !life)) return;
    this.paintedAt = now;
    this.shown.set(look);
    this.lifeShown.set(this.lifeLook);
    ctx.clearRect(0, 0, Config.VIEW_W, Config.VIEW_H);
    this.paint(ctx, world);
  }

  // The data views: one flat diamond per cell, colored by `colorOf(i, rgb)`. Colors vary continuously, so
  // the pixels are written directly instead of caching a tile for every color.
  paintData(ctx, colorOf) {
    const { WIDTH, HEIGHT, TILE_W, TILE_H, VIEW_W, VIEW_H } = Config;
    if (!this.data) this.data = ctx.createImageData(VIEW_W, VIEW_H);
    const px = this.data.data, rgb = [0, 0, 0];
    px.fill(0);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        colorOf(y * WIDTH + x, rgb);
        const left = Tilt.tileX(x), top = Tilt.tileY(x, y);
        for (let r = 0; r < TILE_H; r++) {
          const half = Tilt.halfWidth(r), from = left + TILE_W / 2 - half, to = from + half * 2;
          for (let p = from; p < to; p++) {
            const edge = r >= TILE_H / 2 && (p < from + 2 || p >= to - 2) ? 0.86 : 1; // the same faint edge as the biome tiles
            const o = ((top + r) * VIEW_W + (p + VIEW_W) % VIEW_W) * 4;           // wraps across the seam
            px[o] = rgb[0] * edge; px[o + 1] = rgb[1] * edge; px[o + 2] = rgb[2] * edge; px[o + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(this.data, 0, 0);
  }

  // Paints the whole planet. Back to front: north to south, and within a row the even columns (which sit
  // higher) before the odd ones, so tall art overlaps what is behind it.
  paint(ctx, world) {
    const { TILE_W, TILE_H, SPRITE_H, VIEW_W } = Config;
    const lift = SPRITE_H - TILE_H;
    const molten = [];
    ctx.imageSmoothingEnabled = false;

    for (let y = 0; y < world.h; y++) {
      for (let odd = 0; odd < 2; odd++) {
        for (let x = odd; x < world.w; x += 2) {
          const i = y * world.w + x;
          const biome = this.look[i] >> 6;
          const img = this.tile(biome, this.look[i] & 63);
          const px = Tilt.tileX(x), py = Tilt.tileY(x, y);
          ctx.drawImage(img, px, py - lift);
          if (px < 0) ctx.drawImage(img, px + VIEW_W, py - lift);                // the seam: the other half
          if (px + TILE_W > VIEW_W) ctx.drawImage(img, px - VIEW_W, py - lift);
          if (biome === Zones.MOLTEN) molten.push(px, py);
          if (this.sheet) {
            this.paintLifeform(ctx, world.bio.topFlora[i], px, py);
            this.paintLifeform(ctx, world.bio.topFauna[i], px, py);
          }
        }
      }
    }
    if (molten.length) this.paintGlow(ctx, molten);
  }

  // One lifeform standing on the tile whose diamond starts at (px, py).
  paintLifeform(ctx, index, px, py) {
    if (!index) return;
    const { TILE_W: w, TILE_H, VIEW_W } = Config;
    const img = this.sprite(index), top = py + TILE_H - img.height;
    ctx.drawImage(img, px, top);
    if (px < 0) ctx.drawImage(img, px + VIEW_W, top);
    if (px + w > VIEW_W) ctx.drawImage(img, px - VIEW_W, top);
  }

  // A species' frame cut from the sheet once: copying a small canvas is much cheaper than reaching into the sheet.
  sprite(index) {
    let c = this.cache.get(index);
    if (c) return c;
    const s = Life.species[index], w = Config.TILE_W, h = Tilt.frameHeight(s);
    c = makeCanvas(w, h);
    c.getContext('2d').drawImage(this.sheet, s.x, s.y, w, h, 0, 0, w, h);
    this.cache.set(index, c);
    return c;
  }

  paintGlow(ctx, molten) {
    const { TILE_W, TILE_H, VIEW_W, VIEW_H } = Config;
    if (!this.glow) this.glow = makeCanvas(VIEW_W, VIEW_H);
    const g = this.glow.getContext('2d');
    g.clearRect(0, 0, VIEW_W, VIEW_H);
    g.fillStyle = 'rgb(255,82,16)';
    g.beginPath();
    for (let k = 0; k < molten.length; k += 2) {
      for (const off of [0, VIEW_W, -VIEW_W]) {
        const x = molten[k] + off, y = molten[k + 1];
        if (x + TILE_W < 0 || x > VIEW_W) continue;
        g.moveTo(x + TILE_W / 2, y);
        g.lineTo(x + TILE_W, y + TILE_H / 2);
        g.lineTo(x + TILE_W / 2, y + TILE_H);
        g.lineTo(x, y + TILE_H / 2);
        g.closePath();
      }
    }
    g.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.32;
    ctx.filter = 'blur(32px)';
    ctx.drawImage(this.glow, 0, 0);
    ctx.restore();
  }

  // The cell under world pixel (wx, wy), 0 <= wx < VIEW_W, or null for empty space. Tries the columns whose
  // diamonds can reach wx and tests each diamond's own shape.
  pick(wx, wy) {
    const near = Math.floor(wx / (Config.TILE_W / 2));
    for (let x = near - 1; x <= near + 1; x++) {
      const y = Math.floor((wy - Tilt.tileY(x & 1, 0)) / Config.TILE_H);
      if (y < 0 || y >= Config.HEIGHT) continue;
      if (Tilt.inside(wx - Tilt.tileX(x), wy - Tilt.tileY(x & 1, y))) {
        return { x: (x + Config.WIDTH) % Config.WIDTH, y };
      }
    }
    return null;
  }
}
