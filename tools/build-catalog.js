// Turns the Evolution Matrix into the game's lifeform catalog.
//
//   node tools/build-catalog.js            data/evolution_matrix.csv -> js/catalog.js
//
// To update the game: export the spreadsheet's "Life" sheet as CSV over data/evolution_matrix.csv, run this,
// and commit both. Never edit js/catalog.js by hand. No dependencies.
//
// Only rows that have art (COORD_X and COORD_Y) go into the game, so unfinished rows are simply waiting their
// turn. A row with art but a missing number or a broken link stops the build (exit code 1).
// NAME is never written out: species names are for the designer, and players could read the file.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'data', 'evolution_matrix.csv');
const TARGET = path.join(ROOT, 'js', 'catalog.js');

// ID prefixes that are plants (48x48 frames on spr_flora.png, flora slots). Everything else is fauna (32x64
// frames on spr_fauna.png, fauna slots). COORD_X / COORD_Y are the frame's top left corner on its own sheet.
const FLORA = new Set(['arpl', 'vasc', 'seed', 'gymn', 'conf', 'palm', 'angi', 'magn', 'monc', 'eudi', 'cact', 'astr', 'rosi']);
const HABITATS = new Set(['sea', 'seadeep', 'seashal', 'coast', 'land']);

// A small CSV reader: quoted fields, doubled quotes, commas and newlines inside quotes, and Excel's BOM.
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = text.charCodeAt(0) === 0xFEFF ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function build(text) {
  const [header, ...body] = parseCsv(text);
  const col = {};
  header.forEach((name, i) => { col[name.trim()] = i; });
  for (const name of ['Branch', 'ID', 'NAME', 'PREQ_EVOL', 'PREQ_FLORA', 'PREQ_FAUNA', 'HABITAT', 'TEMP_MIN', 'TEMP_OPT', 'TEMP_MAX',
    'RAIN_MIN', 'RAIN_MAX', 'STRESS_SURVIVAL', 'SPREAD_CHANCE', 'COORD_X', 'COORD_Y']) {
    if (!(name in col)) throw new Error(`The CSV has no "${name}" column.`);
  }

  const errors = [], warnings = [];
  const all = new Map(); // every row by ID, with or without art
  let group = '';
  for (const r of body) {
    const get = (name) => (r[col[name]] || '').trim();
    if (get('Branch')) group = get('Branch'); // merged cells export as blanks: carry the name down
    const id = get('ID');
    if (!id) continue;
    if (all.has(id)) errors.push(`${id}: duplicate ID`);
    all.set(id, { id, group, get, order: all.size });
  }
  const prefixes = new Set([...all.keys()].map((id) => id.split('_')[0]));

  const species = [];
  for (const row of all.values()) {
    const { id, get } = row;
    if (!get('COORD_X') || !get('COORD_Y')) continue; // no art yet

    const number = (name, optional) => {
      const s = get(name).replace(/,/g, '');
      if (optional && (s === '' || s === '-')) return null;
      const v = s === '' ? NaN : Number(s);
      if (!Number.isFinite(v)) errors.push(`${id}: ${name} is "${get(name)}", expected a number`);
      return v;
    };
    const list = (name) => {
      const items = get(name).split(',').map((s) => s.trim()).filter((s) => s && s !== '-');
      for (const b of items) if (!prefixes.has(b)) errors.push(`${id}: ${name} names an unknown branch "${b}"`);
      return items;
    };

    const [branch, num] = id.split('_');
    const s = {
      id, group: row.group.replace(/[\[\]]/g, ''), branch, num: Number(num),
      kind: FLORA.has(branch) ? 'flora' : 'fauna',
      parent: ['', '-'].includes(get('PREQ_EVOL')) ? null : get('PREQ_EVOL'),
      preqFlora: list('PREQ_FLORA'),
      preqFauna: list('PREQ_FAUNA'),
      habitat: get('HABITAT'),
      temp: [number('TEMP_MIN'), number('TEMP_OPT'), number('TEMP_MAX')],
      rain: [number('RAIN_MIN', true), number('RAIN_MAX', true)],
      survival: number('STRESS_SURVIVAL'),
      spread: number('SPREAD_CHANCE'),
      x: number('COORD_X'), y: number('COORD_Y'),
      fictional: get('NAME').startsWith('['),
      order: row.order,
    };
    if (!HABITATS.has(s.habitat)) errors.push(`${id}: unknown HABITAT "${s.habitat}"`);
    if (!(s.temp[0] < s.temp[1] && s.temp[1] < s.temp[2])) errors.push(`${id}: temperatures must run MIN < OPT < MAX`);
    for (const f of ['survival', 'spread']) if (s[f] < 0 || s[f] > 1) errors.push(`${id}: ${f} must be 0 to 1`);
    species.push(s);
  }

  // Parents come before children, and every species in the game can be traced back to a root.
  const byId = new Map(species.map((s) => [s.id, s]));
  for (const s of species) {
    if (s.parent && !all.has(s.parent)) errors.push(`${s.id}: PREQ_EVOL "${s.parent}" does not exist`);
    else if (s.parent && !byId.has(s.parent)) warnings.push(`${s.id}: can never evolve until ${s.parent} has art`);
  }
  for (const s of species) {
    let depth = 0;
    const seen = new Set();
    for (let p = s.parent; p && all.has(p); p = all.get(p).get('PREQ_EVOL')) {
      if (seen.has(p)) { errors.push(`${s.id}: PREQ_EVOL goes in a circle`); break; }
      seen.add(p);
      depth++;
    }
    s.depth = depth; // steps from the root: how "advanced" the species is
  }
  return { species, errors, warnings, waiting: all.size - species.length };
}

function render(species) {
  const lines = species.map(({ order, ...s }) => '    ' + JSON.stringify(s) + ',');
  return `// GENERATED by tools/build-catalog.js from data/evolution_matrix.csv. Do not edit by hand.

const Catalog = {
  species: [
${lines.join('\n')}
  ],
};
`;
}

const { species, errors, warnings, waiting } = build(fs.readFileSync(SOURCE, 'utf8'));
for (const w of warnings) console.warn('warning: ' + w);
if (errors.length) {
  for (const e of errors) console.error('error: ' + e);
  console.error(`\n${errors.length} problem(s); js/catalog.js was left alone.`);
  process.exit(1);
}
fs.writeFileSync(TARGET, render(species));
console.log(`js/catalog.js: ${species.length} species (${species.filter((s) => s.kind === 'flora').length} flora), ${waiting} rows still waiting for art.`);
