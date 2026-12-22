// Six independent Chrome profiles per route and backend. The first
// pair is also in the normal acceptance run. The two extra pairs run
// in opposite build order. Compare sources as well as renderer totals.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { argv } from 'node:process';
import { keys } from './art-zip-replay.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';
import { file as hash, read, sha } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';

const file = 'docs/metrics/1.39.0-motion/allocations.json.gz';
const builds = ['before', 'after'];
const backends = ['webgpu', 'webgl2'];
const routes = {
  city: {
    folder: 'city-allocations',
    section: 'browsers',
    source: 'road-light-pools',
    frames: 2422,
  },
  circuit: { folder: 'allocations', section: 'checks', source: 'shadow-decal', frames: 3920 },
};
const before = {
  revision: '31f17fa300db2cb86ab7d351d50038f8f52573f5',
  version: '1.39.0',
  zip: '5f0326d6620c32aefb7c43467ce566b41730f735bcb9ee2d6f61d93346b998f8',
};

function comparison(previous, dir) {
  return Object.fromEntries(
    keys.map((key) => {
      const oldFile = join(previous, key + '.png');
      const newFile = join(dir, key + '.png');
      const png = hash(oldFile);
      const next = hash(newFile);
      const trace = read(previous, key + '.trace.json');
      const sight = read(previous, key + '.sight.json');
      const { result } = read(previous, key + '.json');
      const changes = png === next ? [] : differences(oldFile, newFile);
      return [key, { trace, sight, result, png, next, changes }];
    }),
  );
}

function verifyScenes(scenes) {
  const final = packed('docs/metrics/1.39.0-release-views.json.gz').after;
  assert.deepEqual(Object.keys(scenes), keys);
  let points = 0,
    identical = 0;
  for (const key of keys) {
    const { trace, sight, result, png, next, changes } = scenes[key];
    const row = final.rows[key];
    assert.deepEqual(trace.build, before);
    assert.deepEqual({ ...trace, build: row.trace.build }, row.trace);
    assert.deepEqual(sight, row.sight);
    assert.deepEqual(result, row.result);
    assert.match(png, /^[0-9a-f]{64}$/);
    assert.equal(next, row.png);
    assert.equal(changes.length === 0, png === next);
    verifyOutside(changes);
    points += changes.length;
    if (png === next) identical++;
  }
  console.log(
    'Same poses and controls',
    keys.length,
    'identical PNGs',
    identical,
    'other pixels',
    points,
  );
}

function record(dir, previous) {
  const profiles = {};
  for (const [name, { folder }] of Object.entries(routes)) {
    profiles[name] = builds.map((role, i) => {
      const root = i ? dir : previous;
      const { revision, version, zip } = read(root, 'candidate.json');
      const data = [
        join(root, folder),
        ...[1, 2].map((pass) => join(dir, 'heap', role, String(pass), name)),
      ];
      const runs = data.map((where) => backends.map((key) => read(where, key + '.json')));
      const result = { build: { revision, version, zip }, runs };
      if (name === 'city')
        result.segments = [1, 2, 3].map((pass) =>
          backends.map((key) =>
            read(dir, 'heap', role, String(pass), name, key + '-segments.json'),
          ),
        );
      return result;
    });
  }
  const scenes = comparison(previous, dir);
  const [origin, current] = [previous, dir].map((folder) =>
    packed(join(folder, 'shadow-proof', 'shadow-road.json.gz')),
  );
  assert.equal(origin.revision, before.revision);
  assert.equal(current.revision, profiles.circuit[1].build.revision);
  assert.deepEqual(origin.courses, current.courses);
  const shadow = sha(JSON.stringify(origin.courses));
  return { profiles, scenes, shadow, digest: sha(JSON.stringify([profiles, scenes, shadow])) };
}

function cost(run, baseline, { source, frames }) {
  const { backend, route, chrome } = baseline;
  const { sites, categories, bytesPerFrame, ...drive } = run;
  assert.deepEqual(
    { ...drive, route: drive.route },
    { backend, route, chrome, frames, startFrame: 1000, interval: 4096 },
  );
  return estimate({ sites, categories, bytesPerFrame }, source);
}

function estimate({ sites, categories, bytesPerFrame }, source) {
  const entries = Object.entries(sites);
  for (const x of [...Object.values(categories), ...Object.values(sites)])
    assert(Number.isSafeInteger(x) && x >= 0);
  for (const table of [categories, sites]) {
    // Each entry is independently rounded to the nearest byte.
    const values = Object.values(table);
    const total = values.reduce((a, b) => a + b, 0);
    assert(Math.abs(total - bytesPerFrame) <= (values.length + 1) / 2);
  }
  const renderer = entries.filter(([key]) => key.startsWith('renderer/'));
  const sum = (rows) => rows.reduce((total, [, value]) => total + value, 0);
  assert(categories.renderer > 0);
  assert(Math.abs(sum(renderer) - categories.renderer) <= (renderer.length + 1) / 2);
  const layer = sum(renderer.filter(([key]) => key.startsWith('renderer/' + source + '.ts:')));
  return { layer, renderer: categories.renderer, total: bytesPerFrame };
}

function peaks(pair, baseline, index) {
  const { backend, chrome } = baseline;
  const maxima = pair.map(({ segments }) => {
    assert.equal(segments.length, 3);
    return segments.map((runs) => {
      assert.equal(runs.length, 2);
      const { parts, ...meta } = runs[index];
      assert.deepEqual(meta, { backend, chrome, interval: 2048, startFrame: 1000, end: 3422 });
      assert.equal(parts.length, 7);
      const layers = parts.map(({ first, last, ...sample }, k) => {
        assert.equal(first, meta.startFrame + k * 400);
        assert.equal(last, Math.min(first + 400, meta.end));
        return estimate(sample, routes.city.source).layer;
      });
      // Check and retain the final 22 frames but compare only equal durations.
      console.log(backend, 'lamp windows', layers.join('/'));
      return Math.max(...layers.slice(0, 6));
    });
  });
  assert(Math.max(...maxima[1]) < Math.min(...maxima[0]));
}

function review({ profiles, scenes, shadow, digest }) {
  assert.equal(sha(JSON.stringify([profiles, scenes, shadow])), digest);
  const road = packed('docs/metrics/1.39.0-motion/shadow.json.gz');
  assert.equal(road.revision, profiles.circuit[1].build.revision);
  assert.equal(sha(JSON.stringify(road.courses)), shadow);
  verifyScenes(scenes);
  for (const [key, spec] of Object.entries(routes)) {
    const current = packed('docs/metrics/1.39.0-' + key + '-checks.json.gz');
    const prior = packed('docs/metrics/1.38.0-' + key + '-checks.json.gz');
    const pair = profiles[key];
    assert.deepEqual(
      pair.map((p) => p.build),
      [before, current.build],
    );
    assert.notEqual(current.build.zip, before.zip);
    assert.deepEqual(
      pair[1].runs[0],
      current[spec.section].map((row) => row.allocation),
    );
    for (const [i, backend] of backends.entries()) {
      const baseline = prior[spec.section][i].allocation;
      assert.equal(baseline.backend, backend);
      if (key === 'city') peaks(pair, baseline, i);
      const [a, b] = pair.map(({ runs }) => {
        assert.equal(runs.length, 3);
        return runs.map((run) => {
          assert.equal(run.length, backends.length);
          return cost(run[i], baseline, spec);
        });
      });
      const sites = (rows) => rows.map((r) => r.layer);
      assert(Math.max(...sites(b)) < Math.min(...sites(a)), 'Target allocation ranges overlap');
      if (key === 'circuit')
        assert(Math.max(...b.map((r) => r.renderer)) < Math.min(...a.map((r) => r.renderer)));
      console.log(key, backend, spec.source, { before: a, after: b });
    }
  }
}
const [dir, previous] = argv.slice(2);
const profile = dir ? record(dir, previous) : packed(file);
review(profile);
if (dir) save(file, profile);
