import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { read, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { courses, inputs, roads, legends, manifest, evidence } from './legends-proof.mjs';

const names = [
  'license',
  'journeys',
  'queues',
  'conflicts',
  'continuity',
  'density',
  'variety',
  'contacts',
  'mcp',
];
function capture(dir) {
  const { zip, tools, rows } = packed(join(dir, 'replayed.json.gz'));
  assert.equal(zip, manifest.zip);
  const legacy = [];
  for (const id of courses)
    for (const device of inputs) {
      const location = join(dir, 'legacy', id + '-' + device);
      const runs = read(location, 'results.json');
      assert.equal(runs.length, 48);
      for (const r of runs) {
        assert.equal(r.id, id);
        assert.equal(r.device, device);
        const key = [r.car, r.mode, Number(r.tuned)].join('-');
        assert.deepEqual(r, read(location, key + '.json'));
        const bytes = readFileSync(join(location, key + '.f64'));
        assert.equal(bytes.length, 8 * r.ticks * (device === 'mouse' ? 4 : 3));
        const { telemetry, ...summary } = r;
        legacy.push({
          ...summary,
          input: sha(bytes),
          missing: telemetry.missing,
          metrics: sha(JSON.stringify(telemetry)),
        });
      }
    }
  const city = {};
  for (const name of names) city[name] = readFileSync(join(dir, 'logs', name + '.log'), 'utf8');
  return { tools, rows, legacy, city };
}

function checkRace(r) {
  const { car, match, ...physical } = r;
  const attempt = r.seed !== 731;
  const dir = join('docs/data/legends', car);
  const previous = attempt ? read(dir, 'runs.json') : read(dir, 'endurance.json').runs;
  const model = previous.find((p) => p.id === r.id && p.device === r.device && p.seed === r.seed);
  assert.deepEqual(physical, model);
  assert.equal(r.valid, attempt ? 1 : 5);
  assert.equal(r.results.length, r.valid);
  assert(!r.fault && !r.collisions && !r.revisions && !r.speed && !r.vertical && !r.angular);
  for (const lap of r.results) {
    assert(!lap.fault && lap.time > 0 && lap.splits.length === 3);
    assert(Math.abs(lap.splits.reduce((a, b) => a + b, 0) - lap.time) < 1e-6);
  }
  if (attempt) {
    assert.match(match.telemetry, /^[a-f0-9]{64}$/);
    assert.equal(r.id, 'north');
    const fixed = read(dir, 'holdout.json').runs.find((p) => p.seed === r.seed);
    assert(fixed.pass && fixed.time === r.results[0].time);
  } else {
    assert.equal(r.pace, 0.8);
    assert(match.same);
    assert.equal(r.poses, match.poses);
    assert.equal(r.ticks, match.ticks);
    assert.equal(r.trace, match.trace);
    assert.deepEqual(
      r.results.map((x) => x.time),
      match.times,
    );
  }
}

function check({ rows, legacy, city }) {
  const ids = new Set();
  for (const r of rows) {
    checkRace(r);
    ids.add([r.car, r.id, r.device, r.seed].join('/'));
  }
  for (const car of legends) {
    for (const id of courses)
      for (const device of inputs) assert(ids.has([car, id, device, 731].join('/')));
    for (const seed of [14729, 58313, 91009])
      assert(ids.has([car, 'north', 'analog', seed].join('/')));
  }
  assert.equal(ids.size, 60);
  assert.equal(rows.length, 60);
  const variants = new Set();
  for (const r of legacy) {
    assert(r.status === 'pass' && r.valid === 1 && !r.reason && !r.missing);
    assert.equal(r.seed, 71);
    assert.equal(r.physics, 3);
    assert.equal(r.pack, 1);
    assert(r.best > 0 && Math.abs(r.sectors.reduce((a, b) => a + b, 0) - r.best) < 1e-6);
    assert(!r.limits.speed && !r.limits.vertical);
    assert([manifest.revision, '42d59958ce7b98eaa052ee52be604a1527f5cd49'].includes(r.revision));
    assert.match(r.input, /^[a-f0-9]{64}$/);
    variants.add([r.car, r.id, r.device, r.mode, r.tuned].join('/'));
  }
  for (const car of roads)
    for (const id of courses)
      for (const device of inputs)
        for (const mode of ['Comfort', 'Sport', 'Drift'])
          for (const tuned of [true, false])
            assert(variants.has([car, id, device, mode, tuned].join('/')));
  assert.equal(variants.size, 432);
  assert.equal(legacy.length, 432);
  for (const name of names) {
    assert(city[name].includes('redline-fare@' + manifest.version + ' '));
    assert(!/AssertionError|uncaughtException|npm error/i.test(city[name]));
  }
  assert.match(city.license, /Skills 100 Road 100 First trip 20279 ticks 162 USD/);
  assert.equal(city.continuity.match(/0 overlaps in 500 starts/g)?.length, 4);
  assert.match(city.queues, /192 starts, 0 with collisions/);
  assert.match(city.density, /samples: 230400/);
  assert.match(city.variety, /120 rides 117 unique pairs/);
  assert.match(city.mcp, /9 stdio tools passed/);
  const ticks = (arr) => arr.reduce((s, x) => s + x.ticks, 0);
  const drives = rows.filter((r) => r.seed === 731);
  console.log({
    races: drives.length,
    laps: drives.reduce((s, x) => s + x.valid, 0),
    ticks: ticks(drives),
    validation: ticks(rows) - ticks(drives),
    legacy: legacy.length,
    roadTicks: ticks(legacy),
    checks: names.length,
  });
}

evidence(argv[2], 'headless', capture, check);
