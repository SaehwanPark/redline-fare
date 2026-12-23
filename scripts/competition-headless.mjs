import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { read, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { evidence, revision, zip } from './competition-proof.mjs';
import { raceLog, laps } from './competition-results.mjs';
import { manifest as previous, archive as legends } from './legends-proof.mjs';

const source = (name) => packed('docs/data/competition/' + name + '.json.gz');
const prior = packed(join(legends, 'headless.json.gz'));
assert.equal(prior.zip, previous.zip);

// The final runs use the latest report schema that was independently checked
// at each gate. Bind the entire row, including inputs, gate ticks and contacts,
// without storing a second copy of several megabytes of matching history.
function references(control) {
  const rows = {};
  function add(name, r) {
    assert(!Object.hasOwn(rows, name), name);
    assert.match(r.revision, /^[a-f0-9]{40}$/);
    rows[name] = { ...r, revision };
  }
  for (const [key, r] of Object.entries(source('events'))) {
    if (/^regression\/(races|battles|grids)\//.test(key)) add(key.slice(11), r);
    if (/^(crown-|rivals-|scores$|withdraw$)/.test(key)) add(key, r);
  }
  for (const [key, r] of Object.entries(source('grids'))) {
    if (/^(limits\/|levels\/|extra-|mixed$)/.test(key)) add(key, r);
  }
  for (const [key, r] of Object.entries(source('races'))) {
    if (/^adjacent\/(moves|swaps)$/.test(key)) add(key.slice(9), r);
    // Phase 31 added start positions to the Phase 30 five-lap report.
    // The standing grid uses the same slots as the regular one-make race.
    if (key.startsWith('energy/')) {
      const launch = rows['races/' + r.model + '-' + r.id + '-26001'].launch;
      add(key, { ...r, launch });
    }
  }
  for (const [key, r] of Object.entries(source('live')))
    if (key.startsWith('pairs/') || key === 'incidents') add(key, r);
  for (const [key, r] of Object.entries(source('passing-after'))) add('passing/' + key, r);
  // The calibration archive predates logging the release point. All solo
  // trials start at rest at the same station, independently of the car.
  for (const r of source('classes')) {
    const launch = rows['levels/ff_compact-' + r.id + '-' + r.level + '-26001'].launch;
    add('calibration/' + [r.model, r.id, r.level, r.seed].join('-'), { ...r, launch });
  }
  assert.equal(Object.keys(rows).length, 1092);
  // Changes since the original Phase 30/31 trials include passing logic
  // and zero input after the player finishes. Use the immediately preceding
  // game's independently rerun reports for these two groups. Preserve and
  // check all historical differences, including hashes after the finish.
  const names = Object.keys(rows).filter((k) => /^(energy|passing)\//.test(k));
  assert.equal(names.length, 45);
  if (!control) return names;
  assert.deepEqual(Object.keys(control).sort(), names.sort());
  let input = 0,
    history = 0;
  const changed = [];
  for (const name of names) {
    const entry = control[name],
      old = rows[name];
    assert.equal(entry.revision, '97fb02f9faefe548598b533e4b3720c498f6f114');
    const r = { ...entry, revision };
    if (name.startsWith('energy/')) {
      raceLog(r, old.id, 5, 71, 4);
      assert.equal(r.model, old.model);
      assert.deepEqual(r.launch, old.launch);
      if (!isDeepStrictEqual(old, r)) changed.push(name);
    } else {
      raceLog(r, old.id, laps[old.id], old.seed, 6);
      assert.deepEqual(r, { ...old, input: r.input, history: r.history }, name);
      if (r.input !== old.input) input++;
      if (r.history !== old.history) history++;
    }
    rows[name] = r;
  }
  assert.deepEqual(changed, ['energy/evo-gp-71', 'energy/idr-gp-71', 'energy/one-gp-71']);
  assert.deepEqual([input, history], [26, 1]);
  return rows;
}

function catalog() {
  return {
    roads: read('src/data/generated/road-references.json'),
    legends: read('src/data/generated/legend-references.json'),
  };
}
function collect(dir) {
  const control = Object.fromEntries(
    references().map((key) => [key, read(dir, 'check1470', key + '.json')]),
  );
  const rows = references(control);
  const area = join(dir, 'headless');
  const hashes = {};
  const paths = readdirSync(area, { recursive: true }).filter((path) => path.endsWith('.json'));
  assert.deepEqual(
    paths.sort(),
    Object.keys(rows)
      .map((k) => k + '.json')
      .sort(),
  );
  for (const [name, expected] of Object.entries(rows)) {
    const received = read(area, name + '.json');
    assert.deepEqual(received, expected, name);
    hashes[name] = sha(JSON.stringify(expected));
  }
  const logged = (name) =>
    Object.fromEntries(
      readFileSync(join(dir, 'logs', name + '-ghosts.log'), 'utf8')
        .trim()
        .split('\n')
        .map((line) => {
          const [key, time, stamp, bytes] = line.split(' ');
          return [key, { time: Number(time), stamp: Number(stamp), bytes: Number(bytes) }];
        }),
    );
  return {
    control,
    hashes,
    references: catalog(),
    roads: logged('road'),
    legends: logged('legend'),
    laps: packed(join(dir, 'replayed.json.gz')),
  };
}

function check(data, manifest) {
  const rows = references(data.control);
  const keys = Object.keys(rows);
  assert.deepEqual(Object.keys(data.hashes).sort(), keys.sort());
  for (const [key, row] of Object.entries(rows))
    assert.equal(sha(JSON.stringify(row)), data.hashes[key], key);
  const counts = {};
  for (const name of keys) {
    const group = name.split(/[/-]/)[0];
    counts[group] = (counts[group] ?? 0) + 1;
  }
  assert.deepEqual(counts, {
    battles: 72,
    calibration: 468,
    crown: 6,
    energy: 9,
    extra: 3,
    grids: 144,
    incidents: 1,
    levels: 72,
    limits: 39,
    mixed: 1,
    moves: 1,
    pairs: 117,
    passing: 36,
    races: 117,
    rivals: 3,
    scores: 1,
    swaps: 1,
    withdraw: 1,
  });
  assert.equal(rows.scores.total, 3375000);
  assert.equal(rows.mixed.rows.length, 240);
  assert.equal(rows.moves.reports.length, 12);
  assert.equal(rows.incidents.reports.length, 21);
  assert.equal(rows.swaps.rounds.length, 100);
  for (const group of ['roads', 'legends']) {
    const table = data.references[group];
    assert.equal(Object.keys(table).length, group === 'roads' ? 24 : 15);
    assert.deepEqual(Object.keys(data[group]).sort(), Object.keys(table).sort());
    for (const [key, ref] of Object.entries(table)) {
      const { time, stamp, bytes } = data[group][key];
      const entry = manifest.files['circuits/ghosts/' + ref.file];
      assert.equal(entry.sha256, ref.sha256);
      assert.equal(time, ref.time);
      assert.equal(bytes, entry.bytes);
      if (group === 'legends') assert.equal(stamp, ref.seed);
      else assert(stamp >= 120 * time && ref.seed === 71);
    }
  }
  const { tools, zip: archive, rows: laps } = data.laps;
  assert.equal(tools, revision);
  assert.equal(archive, zip);
  assert.deepEqual(laps, prior.results.rows);
  assert.equal(laps.length, 60);
  const total = (limit) =>
    laps.filter((r) => (r.seed !== 731) === limit).reduce((n, r) => n + r.valid, 0);
  assert.equal(total(false), 225);
  assert.equal(total(true), 15);
  console.log('Competition reports', keys.length, counts);
  console.log('Matched Legends laps', total(false), 'independent laps', total(true), 'ghosts', 39);
}

evidence('headless', collect, check);
