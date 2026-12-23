import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { read } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { controls } from './competition-evidence.mjs';
import { backends, chrome, evidence, served, verified } from './competition-proof.mjs';
import { archive, manifest as previous, roads } from './legends-proof.mjs';

const source = (name) => packed('docs/data/competition/' + name + '.json.gz');
const old = packed(join(archive, 'interface.json.gz'));
assert.equal(old.zip, previous.zip);
const previousMenus = source('selection'),
  ghosts = source('ghosts'),
  live = source('live');
const events = source('events'),
  grids = source('grids');
const delayed = ['menu', 'stylesheet', 'preview', 'body', 'course', 'reference'];
const matrix = ['filter', 'live', 'battle', 'race', 'grid', 'events'];
function list(dir, sub) {
  const entries = {};
  for (const name of readdirSync(join(dir, sub))
    .filter((f) => f.endsWith('.json'))
    .sort())
    entries[name] = read(dir, sub, name);
  return entries;
}
function collect(dir) {
  return {
    competitions: list(dir, 'controls'),
    menu: list(dir, 'menu'),
    connections: list(dir, 'reconnect'),
    devices: list(dir, 'circuit-controls'),
  };
}

// Wall time, render counters and the running clock during asynchronous
// storage differ between executions. Keep them in the archive, and compare
// the actual controls, labels, race outcomes and records in full.
function stable(row) {
  return JSON.parse(
    JSON.stringify(row, (key, v) => {
      if (['revision', 'candidate', 'chrome'].includes(key)) return undefined;
      // The menu intentionally draws a new grid position on each visit.
      // The seeded headless matrix checks the exact draw for each seed.
      if (v?.position === 'draw' && 'place' in v) {
        assert(Number.isInteger(v.place) && v.place >= 1 && v.place <= v.count);
        return { ...v, place: undefined };
      }
      if (v && typeof v === 'object' && 'frames' in v && 'calls' in v && 'seconds' in v) {
        assert(v.calls > 0 && v.calls <= 100 && v.seconds > 0 && v.frames > 0);
        return { ...v, calls: undefined, seconds: undefined };
      }
      if (key === 'notice' && typeof v === 'string') {
        const [lap, clock, label, best, s1, s2, s3, delta, ...message] = v.split('\n');
        assert.match(clock, /^\d+:\d\d\.\d{3}$/);
        assert.match(delta, /^Δ [+-]\d+\.\d{3}$/);
        return [lap, label, best, s1, s2, s3, ...message];
      }
      return v;
    }),
  );
}
function compare(row, ref) {
  const clean = stable(row);
  for (const [key, value] of Object.entries(stable(ref))) assert.deepEqual(clean[key], value, key);
}

function check({ competitions, menu, connections, devices }, manifest) {
  assert.equal(Object.keys(competitions).length, 26);
  assert.equal(Object.keys(menu).length, 14);
  assert.equal(Object.keys(devices).length, 2);
  assert.equal(Object.keys(connections).length, 12);
  for (const backend of backends) {
    const get = (k) => {
      const row = competitions[backend + '-' + k + '.json'];
      assert.equal(row.backend, backend);
      assert.equal(row.chrome, chrome);
      if (matrix.includes(k)) {
        controls(row.rows);
        for (const r of row.rows) served(r.candidate, manifest);
      } else verified(row, manifest);
      return row;
    };
    const selection = get('selection');
    compare(selection, previousMenus[backend + '-selection.json']);
    assert.equal(selection.rows.length, 117);
    assert.equal(selection.rows.filter((r) => r.target).length, 5);
    assert.equal(new Set(selection.rows.map((r) => [r.car, r.id, r.mode].join('/'))).size, 117);
    const upgrade = get('upgrade');
    compare(upgrade, previousMenus[backend + '-upgrade.json']);
    assert.equal(upgrade.zip, previous.zip);
    served(
      {
        ...upgrade.original,
        zip: previous.zip,
        revision: previous.revision,
        version: previous.version,
      },
      previous,
    );
    assert.equal(upgrade.rounds, 2);
    assert.deepEqual(upgrade.isolation, competitions['webgpu-upgrade.json'].isolation);
    assert.equal(upgrade.isolation.heat.times[0], 'retire');
    assert.equal(upgrade.isolation.heat.ranks[0], 0);
    assert.match(upgrade.isolation.key, /:3:ff_exec:/);
    assert.match(upgrade.isolation.third, /^[a-f0-9]{64}$/);
    for (const name of ['filter', 'ghosts', 'faults'])
      compare(get(name), ghosts[backend + '-' + name + '.json']);
    compare(get('live'), live[backend + '-live']);
    for (const name of ['battle', 'grid', 'race'])
      compare(get(name), events['regression/' + backend + '-' + name]);
    for (const name of ['finish', 'mixed-finish']) compare(get(name), grids[backend + '-' + name]);
    for (const name of ['events', 'tour']) compare(get(name), events[backend + '-' + name]);
    const test = devices[backend === 'webgpu' ? 'gpu.json' : 'gl.json'];
    verified(test, manifest);
    served(test.audio, manifest);
    assert.equal(test.backend, backend);
    assert.deepEqual(test.tuned, roads);
    const recovered = menu[backend + '-storage.json'];
    verified(recovered, manifest, ['circuits/gp.json', 'circuits/ghosts/gp-evo.bin']);
    compare(recovered, previousMenus[backend + '-storage.json']);
    for (const name of delayed) {
      const row = connections[backend + '-' + name + '.json'];
      verified(row, manifest, [row.name, 'circuits/gp.json', 'circuits/ghosts/gp-gt2.bin']);
      assert.equal(row.test, name);
      assert.equal(row.backend, backend);
      assert.equal(row.target, 'Game AI · 2:15.469');
      assert(row.refused > 0 && row.refused === row.failures.length);
      assert(row.failures.every((f) => f === 'net::ERR_INTERNET_DISCONNECTED'));
      const alert = name === 'menu' || name === 'stylesheet';
      assert.deepEqual(row.alerts, alert ? ['Could not load circuit menu.'] : []);
      if (name === 'reference') assert.equal(row.retry, 'running session');
      else if (name === 'course') assert.equal(row.retry, 'same menu');
      else if (name === 'body') assert(['same menu', 'reload'].includes(row.retry));
      else assert.equal(row.retry, 'reload');
    }
  }
  for (const ref of old.results.menus) {
    const { backend, language, id, car, device } = ref;
    const name = [backend, language, id, car, device].join('-') + '.json';
    const row = menu[name];
    verified(row, manifest, [
      'circuits/' + id + '.json',
      'circuits/ghosts/' + id + '-' + car + '.bin',
    ]);
    compare(row, previousMenus[name]);
    assert.equal(row.drills.length, 2);
  }
  console.log(
    'Backends',
    backends,
    'selections',
    234,
    'menu paths',
    matrix.length * 12,
    'ghosts',
    78,
    'migration',
    2,
    'drills',
    24,
    'reconnect',
    12,
  );
}

evidence('interface', collect, check);
