import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const [base, simple, run] = process.argv.slice(2);
assert(base && simple && run, 'Pass the baseline, low-gloss FF variant, and new capture roots');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const unzip = (path) => JSON.parse(gunzipSync(readFileSync(path)));
const load = (dir, key) => read(join(dir, key + '.json'));
const trace = (dir, key) => load(dir, key + '.trace');
const build = trace(run, 'broad-webgpu').build;
const out = join('docs', 'images', 'art', build.version);
mkdirSync(out, { recursive: true });
const ff = (args, options = {}) =>
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], {
    maxBuffer: 16000000,
    ...options,
  });
function frame(file, filter) {
  return ff(['-i', file, '-vf', filter, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
}
function grid(name, paths, cols, w, h, filter) {
  const rows = paths.length / cols;
  assert(Number.isInteger(rows));
  const rgb = Buffer.alloc(3 * w * h * paths.length);
  for (const [i, file] of paths.entries()) {
    const data = frame(file, filter);
    assert.equal(data.length, w * h * 3);
    for (let y = 0; y < h; y++)
      data.copy(
        rgb,
        3 * w * ((Math.floor(i / cols) * h + y) * cols + (i % cols)),
        3 * w * y,
        3 * w * (y + 1),
      );
  }
  const temp = mkdtempSync(join(tmpdir(), 'redline-sheet-'));
  try {
    const file = join(temp, 'sheet.rgb');
    writeFileSync(file, rgb);
    ff([
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-s',
      w * cols + 'x' + h * rows,
      '-i',
      file,
      '-frames:v',
      '1',
      '-q:v',
      '2',
      join(out, name),
    ]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
const png = (dir, key) => join(dir, key + '.png');
const fleet = (dir, key) => png(join(dir, 'fleet'), key);
const cars = [
  'ff_compact',
  'ff_exec',
  'fr_coupe',
  'fr_grand',
  'awd_hatch',
  'awd_rally',
  'rr_targa',
  'rr_classic',
];
const backends = ['webgpu', 'webgl2'];
const trials = [],
  photos = [],
  events = [],
  traffic = [];
for (const scene of ['broad', 'S1', 'S5']) {
  const dirs = [base, simple, run];
  for (const backend of backends) {
    const key = scene + '-' + backend;
    const controls = trace(base, key).state;
    const sight = hash(join(base, key + '.sight.json'));
    for (const dir of dirs) {
      const data = trace(dir, key);
      assert.deepEqual(data.state, controls);
      assert.equal(hash(join(dir, key + '.sight.json')), sight);
      const { calls, triangles } = load(dir, key).result;
      assert(calls > 0 && calls <= 100 && triangles > 0);
      trials.push({
        key,
        build: data.build,
        sight,
        calls,
        triangles,
        input: controls.input,
        trajectory: controls.trajectory,
        image: hash(png(dir, key)),
      });
    }
  }
  grid(
    'draft-' + scene + '.png',
    dirs.map((d) => png(d, scene + '-webgpu')),
    3,
    264,
    240,
    'crop=264:240:508:430',
  );
}

for (const view of ['chase', 'hood']) {
  const images = [];
  for (const car of cars)
    for (const time of ['midday', 'late_night'])
      for (const backend of backends) {
        const name = [car, time, view, backend].join('-');
        const [a, b] = [base, run].map((d) => load(join(d, 'fleet'), name));
        for (const r of [a, b]) {
          assert.equal(r.result.backend.endsWith('WebGL2'), backend === 'webgl2');
          assert.equal(r.result.scale, 1);
        }
        assert.equal(b.revision, build.revision);
        assert.equal(a.sha256, hash(fleet(base, name)));
        assert.equal(b.sha256, hash(fleet(run, name)));
        assert.deepEqual(a.start, b.start);
        assert.deepEqual(a.state, b.state);
        assert.equal(b.state.vehicle.presetId, car);
        assert.equal(b.state.hood, view === 'hood');
        assert.equal(b.state.vehicle.totalCollisions, 0);
        const g = b.state.ghost;
        if (time === 'late_night')
          assert(g?.transparent && !g.depthWrite && g.opacity > 0 && g.opacity <= 0.44);
        for (const r of [a, b]) assert(r.result.calls <= 100 && r.result.calls > 0);
        photos.push({
          name,
          start: a.start,
          original: a.result,
          current: b.result,
          images: [a.sha256, b.sha256],
          state: b.state,
        });
        if (backend === 'webgpu') images.push(fleet(base, name), fleet(run, name));
      }
  if (view === 'chase') grid('fleet-chase.jpg', images, 4, 280, 260, 'crop=280:260:500:420');
  else
    grid('fleet-hood.jpg', images, 4, 320, 100, 'crop=960:300:160:420,scale=320:100:flags=lanczos');
}

for (const [motion, ticks] of Object.entries({
  brake: [18, 47, 114],
  kerb: [49, 80, 151],
  bank: [10, 62, 120],
  crest: [22, 70, 101],
})) {
  const images = [];
  for (const tick of ticks)
    for (const backend of backends) {
      const key = [motion, tick, backend].join('-');
      const pair = [base, run].map((d) => load(join(d, 'fleet'), key));
      for (const k of ['wheels', 'camera', 'position', 'brake'])
        assert.deepEqual(pair[0][k], pair[1][k]);
      assert(pair[1].error < 1e-12);
      if (motion === 'kerb' && tick === 80)
        assert(pair[1].wheels.some((w) => w.surface === 'kerb'));
      if (motion === 'crest' && tick === 70) assert(pair[1].wheels.every((w) => !w.grounded));
      if (motion === 'brake' && tick === 47) assert(pair[1].brake);
      const paths = [base, run].map((d) => fleet(d, key));
      events.push({ key, pair, images: paths.map(hash) });
      if (backend === 'webgpu') images.push(...paths);
    }
  grid('wheel-' + motion + '.jpg', images, 2, 560, 315, 'scale=560:315:flags=lanczos');
}
const npcShots = [];
for (const backend of ['WebGPU', 'WebGL2']) {
  const pair = [base, run].map((d) => load(join(d, 'npc'), backend));
  const activity = (rows) =>
    rows.map(({ peak, ...r }) => {
      assert(peak > 0 && peak <= 100);
      return r;
    });
  assert.deepEqual(activity(pair[0]), activity(pair[1]));
  assert.equal(pair[0].length, 46);
  const samples = [];
  for (const [i, row] of pair[1].entries()) {
    const name = backend + '-' + String(i).padStart(4, '0') + '.jpg';
    const paths = [base, run].map((d) => join(d, 'npc', name));
    const bytes = frame(paths[1], 'crop=40:20:460:246');
    let red = 0;
    for (let j = 0; j < bytes.length; j += 3)
      if (bytes[j] > 154 && bytes[j] - bytes[j + 2] > 75 && bytes[j] - bytes[j + 1] > 50) red++;
    assert.equal(red > 0, row.light, 'Incorrect centre stop lamp in ' + name);
    samples.push({ name, red, images: paths.map(hash) });
    if (backend === 'WebGPU' && [0, 30, 45].includes(i)) npcShots.push(...paths);
  }
  traffic.push({ backend, pair, samples });
}
grid('traffic.jpg', npcShots, 2, 420, 152, 'crop=420:152:270:180');
const handling = [];
for (const [key, infix] of [
  ['exercises', ''],
  ['holdout', 'candidate-hold-'],
]) {
  const file = join('docs', 'metrics', '1.25.0-' + infix + 'exercises.json.gz');
  const { runs, ...meta } = load(join(run, key), 'results');
  assert.equal(meta.revision, build.revision);
  assert(meta.repeat && meta.record && !meta.failed);
  assert.equal(runs.length, 720);
  assert.deepEqual(runs, unzip(file).runs);
  handling.push({ key, meta, count: runs.length, baseline: hash(file) });
}
const wheels = unzip(join(run, 'wheel-events.json.gz'));
assert.equal(wheels.length, 32);
assert(
  wheels.every(
    ({ summary: r }) =>
      r.peak < 0.002 &&
      r.minTread >= -1e-6 &&
      r.maxTread < 0.002 &&
      r.clearance > 0 &&
      !r.collisions,
  ),
);
const allocations = backends.map((backend) => {
  const [before, after] = [base, run].map((dir) => load(join(dir, 'allocations'), backend));
  for (const k of ['backend', 'chrome', 'frames', 'startFrame', 'interval'])
    assert.equal(before[k], after[k]);
  return { before, after };
});
const production = [];
for (const [folder, course, device, rates] of [
  ['refresh', 'gp', 'pad', [20, 30, 60, 120]],
  ['north', 'north', 'keyboard', [60]],
  ['south', 'south', 'mouse', [60]],
]) {
  const dir = join(run, folder);
  let reference;
  for (const hz of rates)
    for (const b of ['gpu', 'gl']) {
      const sample = load(dir, b + (rates.length > 1 ? '-' + hz + 'hz' : ''));
      assert.equal(sample.revision, build.revision);
      assert.equal(sample.backend, b === 'gpu' ? 'webgpu' : 'webgl2');
      assert.equal(sample.id, course);
      assert.equal(sample.hz, hz);
      assert.equal(sample.device, device);
      assert(sample.calls > 0 && sample.calls <= 100 && sample.ghostBytes > 0);
      assert.deepEqual(sample.errors, []);
      reference ??= sample;
      for (const k of ['car', 'key', 'best', 'splits', 'ghostBytes', 'ghostSha256', 'lapSha256'])
        assert.deepEqual(sample[k], reference[k]);
      production.push({ input: hash(join(dir, device + '.f64.gz')), sample });
    }
}
copyFileSync(
  join(run, 'wheel-events.json.gz'),
  join('docs', 'metrics', build.version + '-wheel-events.json.gz'),
);
writeFileSync(
  join('docs', 'metrics', build.version + '-vehicles.json.gz'),
  gzipSync(
    JSON.stringify({ build, trials, photos, events, traffic, handling, allocations, production }),
  ),
);
console.log(
  trials.length,
  'FF pictures,',
  photos.length,
  'player comparisons,',
  events.length,
  'wheel comparisons,',
  traffic.length,
  'NPC runs,',
  handling.length * 720,
  'matched exercises.',
);
