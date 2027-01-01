// Calibration guard: runs the simulation headless over several seeds and compares the result with a
// saved baseline, so a new step cannot quietly shift the tuned climate.
//
//   node tools/calibrate.js                 8 seeds to 4.5 Gy, compare with tools/baseline.json
//   node tools/calibrate.js --save          write the result as the new baseline (do this on purpose)
//   node tools/calibrate.js --seeds 4 --gy 2   a quicker look (only compared if the baseline matches)
//   node tools/calibrate.js --jobs 2        run seeds in parallel (default: all but one core)
//
// It loads the scripts listed in index.html (minus the drawing and window code), in the same order
// the browser does, so a new file only has to be added to index.html. No dependencies.
// Exit code 1 means the numbers drifted past the tolerances below.

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const ROOT = path.join(__dirname, '..');
const BASELINE = path.join(__dirname, 'baseline.json');
const UI_SCRIPTS = new Set(['tilt.js', 'render.js', 'modal.js', 'atmosphere-ui.js', 'main.js']); // need a browser
const CHECKPOINTS_GY = [0.5, 1, 1.5, 2, 3, 4, 4.5];

// How far a number may move before it counts as drift.
const TOLERANCE = { mean: 0.5, equator: 0.7, pole: 0.7, ice: 0.03, co2: 0.15 /* relative */ };

function scriptPaths() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  return [...html.matchAll(/<script src="(js\/[^"]+)"/g)]
    .map((m) => m[1])
    .filter((p) => !UI_SCRIPTS.has(path.basename(p)));
}

// Runs the given seeds and returns one record per seed.
function runSeeds(seedIds, endGy) {
  const source = scriptPaths().map((p) => fs.readFileSync(path.join(ROOT, p), 'utf8')).join('\n') + `
    const out = [];
    for (const s of ${JSON.stringify(seedIds)}) {
      const w = new World('seed' + s);
      const total = Math.round(${endGy} * 1e9 / Config.YEARS_PER_TICK);
      const marks = ${JSON.stringify(CHECKPOINTS_GY)}.map((g) => Math.round(g * 1e9 / Config.YEARS_PER_TICK));
      const rec = { seed: s, cp: {}, peakIce: 0, snowball: false, deaths: 0 };
      const t0 = Date.now();
      for (let t = 1; t <= total; t++) {
        stepWorld(w);
        if (w.iceFraction > rec.peakIce) rec.peakIce = w.iceFraction;
        if (w.snowball) rec.snowball = true;
        const k = marks.indexOf(t);
        if (k >= 0) rec.cp[${JSON.stringify(CHECKPOINTS_GY)}[k]] = {
          mean: w.meanTemp, equator: w.equatorTemp, pole: w.poleTemp, ice: w.iceFraction,
          co2: w.atmo.pCO2 * 1000, life: w.lifeCount };
      }
      rec.ms = Date.now() - t0;
      rec.ticks = total;
      rec.deaths = w.events.filter((e) => /All life has died/.test(e.text)).length;
      out.push(rec);
    }
    out;`;
  return vm.runInNewContext(source, {});
}

if (!isMainThread) {
  parentPort.postMessage(runSeeds(workerData.seeds, workerData.gy));
  return;
}

// ---------- Main thread ----------
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : fallback; };
const nSeeds = +opt('seeds', 8);
const gy = +opt('gy', 4.5);
const jobs = Math.max(1, +opt('jobs', Math.max(1, os.cpus().length - 1)));
const save = args.includes('--save');

function average(list) { return list.reduce((a, b) => a + b, 0) / list.length; }

function summarise(records) {
  const keys = Object.keys(records[0].cp);
  const checkpoints = {};
  for (const k of keys) {
    const c = records.map((r) => r.cp[k]);
    checkpoints[k] = {};
    for (const f of ['mean', 'equator', 'pole', 'ice', 'co2', 'life']) checkpoints[k][f] = average(c.map((x) => x[f]));
  }
  return {
    seeds: records.length, gy,
    snowballs: records.filter((r) => r.snowball).length,
    lifeDeaths: records.reduce((a, r) => a + r.deaths, 0),
    peakIce: average(records.map((r) => r.peakIce)),
    msPerTick: records.reduce((a, r) => a + r.ms, 0) / records.reduce((a, r) => a + r.ticks, 0),
    checkpoints,
  };
}

function show(s) {
  const f = (v, d = 1) => (+v).toFixed(d).padStart(7);
  console.log(`${s.seeds} seeds to ${s.gy} Gy: ${s.snowballs} snowballs, ${s.lifeDeaths} "all life died" events, average peak ice ${s.peakIce.toFixed(2)}, ${(s.msPerTick * 1000).toFixed(0)} microseconds per tick (rough: workers share the machine)`);
  console.log('   Gy    mean     eq.    pole     ice  CO2 mbar    life');
  for (const [k, c] of Object.entries(s.checkpoints).sort((a, b) => a[0] - b[0])) {
    console.log(`${String(k).padStart(5)}${f(c.mean)}${f(c.equator)}${f(c.pole)}${f(c.ice, 3)}${f(c.co2, 2)}${f(c.life, 0)}`);
  }
}

function compare(now, then) {
  const drift = [];
  if (now.seeds !== then.seeds || now.gy !== then.gy) {
    console.log(`(baseline was ${then.seeds} seeds to ${then.gy} Gy; run the same settings to compare)`);
    return null;
  }
  if (now.snowballs !== then.snowballs) drift.push(`snowballs ${then.snowballs} -> ${now.snowballs}`);
  if (now.lifeDeaths > then.lifeDeaths) drift.push(`life deaths ${then.lifeDeaths} -> ${now.lifeDeaths}`);
  for (const k of Object.keys(now.checkpoints)) {
    const a = now.checkpoints[k], b = then.checkpoints[k];
    for (const f of ['mean', 'equator', 'pole', 'ice']) {
      if (Math.abs(a[f] - b[f]) > TOLERANCE[f]) drift.push(`${k} Gy ${f}: ${b[f].toFixed(2)} -> ${a[f].toFixed(2)}`);
    }
    if (b.co2 > 0.01 && Math.abs(a.co2 - b.co2) / b.co2 > TOLERANCE.co2) drift.push(`${k} Gy CO2: ${b.co2.toFixed(2)} -> ${a.co2.toFixed(2)} mbar`);
  }
  return drift;
}

async function main() {
  const seeds = Array.from({ length: nSeeds }, (_, i) => i);
  const groups = Array.from({ length: Math.min(jobs, nSeeds) }, (_, j) => seeds.filter((s) => s % Math.min(jobs, nSeeds) === j));
  const parts = await Promise.all(groups.map((g) => new Promise((resolve, reject) => {
    const w = new Worker(__filename, { workerData: { seeds: g, gy } });
    w.once('message', resolve);
    w.once('error', reject);
  })));
  const records = parts.flat().sort((a, b) => a.seed - b.seed);
  const summary = summarise(records);
  show(summary);

  if (save) {
    fs.writeFileSync(BASELINE, JSON.stringify(summary, null, 1) + '\n');
    console.log(`\nBaseline saved to tools/baseline.json`);
    return;
  }
  if (!fs.existsSync(BASELINE)) { console.log('\nNo baseline yet. Run with --save to create one.'); return; }
  const drift = compare(summary, JSON.parse(fs.readFileSync(BASELINE, 'utf8')));
  if (drift === null) return;
  if (drift.length === 0) { console.log('\nOK: within tolerance of the baseline.'); return; }
  console.log('\nDRIFT from the baseline:');
  for (const d of drift) console.log('  ' + d);
  process.exitCode = 1;
}
main();
