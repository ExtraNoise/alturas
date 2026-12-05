# Planet Sim (working title)

A tiny SimEarth-style planet simulator. 96x48 cells, 100,000 years per tick.

## Run it

Double-click `index.html`. No build step, no server. Edit any file, save, refresh.

## What it does so far

- Generates a height map (0-255) that wraps east-west, drawn near-black -> brown -> near-white
- Core heat decays over time and the planet cools
- Below ~100 C mean temperature, water condenses and the sea level rises
- Once oceans cover 20% of the map, life can emerge in warm water and spread
- Views: Elevation, Temperature, Life. Hover the map to inspect a cell.

Same seed = same planet, same history.

## Layout

    index.html        menu + game markup
    css/style.css
    js/config.js      every tunable number (map size, time scale, temperatures, rates)
    js/rng.js         seeded random numbers
    js/noise.js       3D Perlin noise
    js/palette.js     color ramps
    js/world.js       World class: per-cell arrays + planet state + terrain generation
    js/sim.js         stepWorld(): climate -> oceans -> life. Add new systems here.
    js/render.js      draws the World to a canvas
    js/main.js        menu, controls, game loop

## Adding a system

1. Add a layer (e.g. `rain = new Float32Array(n)`) in the World constructor.
2. Write `updateRain(world)` in sim.js.
3. Call it from `stepWorld()`.
4. Add a view for it in render.js and a `<option>` in index.html.

## Notes

- Scripts are plain `<script>` tags, not ES modules, because browsers block module imports
  from `file://`. If you later use a dev server (or a bundler), converting to modules is easy.
- Publishing on itch.io: zip the folder contents so `index.html` is at the zip's root,
  upload it, and tick "This file will be played in the browser".
- Controls to add later: `world.albedo` is already used by the climate model; wire a slider
  to it. `Config.CORE_HEAT_TEMP` / `CORE_HEAT_TIME_CONSTANT` are the knobs for core heat.
