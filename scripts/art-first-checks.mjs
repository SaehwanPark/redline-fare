import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { backends, file, read } from './art-camera-views.mjs';
import { measure, decode } from './art-skyline-mask.mjs';
import { frame } from './art-sheets.mjs';
import { packed, save } from './art-water-strikes.mjs';

const root = process.argv[2];
const version = '1.37.0';
const archive = 'docs/metrics/' + version + '-first-checks.json.gz';
const scenes = ['broad', 'merge', 'parkway', 'old-city', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6'];

function capture(dir) {
  const manifest = read(dir, 'candidate.json');
  assert.equal(file(dir, 'sample.zip'), manifest.zip);
  const logs = Object.fromEntries(
    ['first', 'credits', 'cold'].map((name) => [
      name,
      readFileSync(join(dir, name + '.log'), 'utf8'),
    ]),
  );
  const views = backends.flatMap((backend) =>
    scenes.map((name) => {
      const id = name + '-' + backend;
      const sources = ['', 'mesh', 'drs-1'];
      const { build, state } = read(dir, id + '.trace.json');
      for (const folder of sources.slice(1)) {
        const other = read(dir, folder, id + '.trace.json');
        assert.deepEqual(other.build, build);
        for (const k of ['input', 'trajectory', 'camera'])
          assert.deepEqual(other.state[k], state[k]);
      }
      const paths = sources.map((s) => join(dir, s, id + '.png'));
      const [a, b, c] = paths.map((f) => frame(f, 'null'));
      return {
        id,
        build,
        files: paths.map((f) => file(f)),
        baseline: measure(a, b, 1),
        native: measure(b, c, 1),
      };
    }),
  );
  return {
    manifest,
    logs,
    views,
    idle: backends.map((k) => read(dir, 'idle', k + '.json')),
    profiles: backends.map((k) => read(dir, 'alloc', k + '.json')),
  };
}

const preflight = process.argv.includes('--preflight');
assert(!preflight || root);
const data = root ? capture(root) : packed(archive);
const {
  manifest: { revision, zip },
  views,
  logs,
  profiles,
  idle,
} = data;
assert.equal(data.manifest.version, version);
assert.equal(views.length, scenes.length * 2);
const build = { version, revision, zip };
if (!preflight) assert.deepEqual(build, packed('docs/metrics/' + version + '-art.json.gz').build);
for (const [i, backend] of backends.entries()) {
  const m = idle[i],
    p = profiles[i];
  assert.equal(p.backend, backend);
  assert.equal(m.backend, backend);
  assert.equal(p.chrome, m.version);
  assert.equal(p.frames, 2422);
  assert.equal(p.interval, 4096);
  assert(p.categories.renderer > 0 && p.bytesPerFrame > p.categories.renderer);
  assert(m.unchanged);
  assert.deepEqual(m.errors, []);
  for (const [state, frames] of [
    ['pause', 120],
    ['reduced', 120],
    ['resized', 24],
    ['modal', 60],
    ['controls', 30],
  ])
    assert.deepEqual(m[state], { frames, updates: 0, draws: 0, peak: 0 });
  assert.equal(m.resumed.frames, 60);
  assert.equal(m.resumed.updates, 60);
  assert(m.resumed.draws > 0 && m.resumed.peak <= 100);
  const api = i === 0 ? 'WebGPU' : 'WebGL2';
  assert(logs.cold.includes(api + ' 9 responses, '));
  assert(logs.first.includes("backend: '" + api + "'"));
  assert(logs.credits.includes("backend: '" + backend + "'"));
  console.log(api, p.frames, p.bytesPerFrame, p.categories.renderer);
}
for (const { id, build: stamp, files, baseline, native } of views) {
  assert.deepEqual(stamp, build);
  for (const [i, v] of [baseline, native].entries()) {
    const n = decode(v, 1).count;
    assert.equal(n, v.changed);
    assert.equal(files[i] === files[i + 1], n === 0);
    assert(n <= 128 && v.peak <= 1, id);
    if (n) console.log(id, i ? 'native' : 'baseline', n, v.peak);
  }
}
assert.deepEqual(
  views.map((v) => v.id),
  backends.flatMap((k) => scenes.map((s) => s + '-' + k)),
);
for (const k of ['first', 'credits']) assert.equal(logs[k].match(/errors: \[\]/g)?.length, 2);
const waits = [...logs.first.matchAll(/waitedMs: (\d+)/g)];
assert(waits.length === 2 && waits.every((m) => +m[1] >= 26000));
assert.equal(logs.first.match(/offer: '\$133'/g)?.length, 2);
assert.equal(logs.credits.match(/assets: 111/g)?.length, 2);
const transfers = [...logs.cold.matchAll(/(\d+) wire bytes/g)];
assert(transfers.length === 2 && transfers.every((m) => +m[1] > 0 && +m[1] <= 20000000));
if (root && !preflight) save(archive, data);
