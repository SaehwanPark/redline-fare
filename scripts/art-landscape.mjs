import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { contactSheet } from './art-sheets.mjs';

const [before, after, reference] = process.argv.slice(2);
const cameraRevision = 'b086436e2ea29a263c858c8a7395071c5d54b72e';
const target = reference ? join(after, 'fixed') : after;
const inputs = [
  'gp-box',
  'north-meadow',
  'north-rise',
  'south-stand',
  'south-bales',
  'south-bridge',
];
const boards = [
  'schumacher',
  'schikane',
  'gp-s2',
  'gp-s3',
  'adenauer',
  'kallenhard',
  'karussell',
  'wippermann',
  'km7',
  'km8',
  'km12',
  'km13',
  'north-s2',
  'north-s3',
  'suedkehre',
  'muellenbach',
];
const turns = ['arena', 'hairpin', 'fast', 'bank', 'crest'];
const signals = ['sign', 'exit', 'ghost'];
const peaks = ['gp-peak', 'north-peak', 'south-peak'];
const mounts = [
  'brake-18',
  'brake-47',
  'brake-114',
  'kerb-49',
  'kerb-80',
  'kerb-151',
  'bank-10',
  'bank-62',
  'bank-120',
  'crest-22',
  'crest-70',
  'crest-101',
];
const png = (dir, k) => join(dir, k + '.png');
const load = (dir, k) => JSON.parse(readFileSync(join(dir, k + '.json'), 'utf8'));
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const zipped = (file) => JSON.parse(gunzipSync(readFileSync(file)));
const metrics = (v, k) => join('docs', 'metrics', v + '-' + k + '.json.gz');
function readCampaign(root) {
  const { build } = load(root, 'S1-webgpu.trace');
  const passages = {},
    masks = {},
    front = {},
    sites = {};
  for (const gpu of ['webgpu', 'webgl2']) {
    for (const scene of [...inputs, ...boards]) {
      const path = join(root, boards.includes(scene) ? 'boards' : 'sites');
      const k = scene + '-' + gpu;
      const trace = load(path, k + '.trace'),
        result = load(path, k).result;
      assert.deepEqual(trace.build, build);
      assert.equal(trace.state.trajectory.length, 64);
      assert.equal(
        trace.state.input,
        createHash('sha256')
          .update(gunzipSync(readFileSync(join(path, k + '.f64.gz'))))
          .digest('hex'),
      );
      assert(result.calls > 0 && result.calls <= 100 && result.tick === trace.state.vehicle.tick);
      sites[k] = { state: trace.state, result, png: sha(png(path, k)) };
    }
    const views = join(root, 'front');
    for (const scene of mounts) {
      const k = scene + '-' + gpu;
      const { stats, ...data } = load(views, k);
      assert(stats.drawCalls <= 100 && stats.backendName.toLowerCase().endsWith(gpu));
      front[k] = { data, stats, png: sha(png(views, k)) };
    }
    transitions(root, gpu, build, passages, masks);
  }
  return { build, passages, masks, sites, front };
}
function transitions(root, gpu, build, passages, masks) {
  const d = join(root, 'transitions');
  for (const id of [...turns, ...peaks, ...signals]) {
    const suffix = signals.includes(id)
      ? ['']
      : peaks.includes(id)
        ? ['-tree-in', '-tree-out']
        : ['-tree-in', '-tree-out', '-ground-in', '-ground-out'];
    for (const name of suffix) {
      const k = id + name + '-' + gpu;
      const data = load(d, k);
      assert.equal(data.revision, build.revision);
      assert.equal(data.rows.length, 7);
      for (const [i, r] of data.rows.entries()) {
        assert.equal(r.image, sha(png(d, k + '-' + i)));
        if (r.control) {
          assert.equal(r.control.before, sha(png(d, k + '-previous')));
          assert.equal(r.control.repeat, sha(png(d, k + '-repeat')));
        }
      }
      if (name) passages[k] = data;
      else masks[k] = data;
    }
  }
}

function actual(dir) {
  const { build } = load(dir, 'S1-webgpu.trace');
  assert(!build.cameraRevision);
  const passages = {},
    masks = {};
  for (const gpu of ['webgpu', 'webgl2'])
    transitions(join(dir, 'live'), gpu, build, passages, masks);
  return { build, passages, masks };
}

function save(a, b) {
  const out = join('docs', 'images', 'art', b.build.version);
  mkdirSync(out, { recursive: true });
  const pair = (type, key) => [before, target].map((dir) => png(join(dir, type), key));
  const sheet = (name, files, w = 480, h = 270) =>
    contactSheet(out, name + '.jpg', files, 2, w, h, 'scale=' + w + ':' + h + ':flags=lanczos');
  for (const gpu of ['webgpu', 'webgl2']) {
    for (const scene of inputs) sheet(scene + '-' + gpu, pair('sites', scene + '-' + gpu));
    for (let i = 0; i < boards.length; i += 4)
      sheet(
        'boards-' + (i / 4 + 1) + '-' + gpu,
        boards.slice(i, i + 4).flatMap((scene) => pair('boards', scene + '-' + gpu)),
      );
    for (const id of turns) {
      const views = [];
      for (const kind of ['tree', 'ground'])
        for (const heading of ['in', 'out']) {
          const name = [id, kind, heading, gpu].join('-');
          views.push(...pair('transitions', name + '-3'));
        }
      sheet('cells-' + id + '-' + gpu, views);
    }
    for (const id of ['brake', 'kerb', 'bank', 'crest'])
      sheet(
        'front-' + id + '-' + gpu,
        mounts.filter((s) => s.startsWith(id)).flatMap((s) => pair('front', s + '-' + gpu)),
      );
    for (const id of peaks)
      sheet(
        id + '-' + gpu,
        ['in', 'out'].flatMap((d) => pair('transitions', id + '-tree-' + d + '-' + gpu + '-3')),
      );
    const masks = signals.flatMap((t) =>
      ['', '-mask'].flatMap((end) => pair('transitions', t + '-' + gpu + '-3' + end)),
    );
    sheet('protected-' + gpu, masks);
  }
  const forest = load(after, 'forest'),
    pavement = load(after, 'pavement');
  assert.equal(a.build.version, '1.27.1');
  for (const sample of [forest, pavement]) assert.equal(sample.revision, b.build.revision);
  for (const f of ['rail-surface', 'skims']) {
    const file = f + '.json.gz';
    assert.equal(sha(join(before, file)), sha(join(after, file)));
  }
  copyFileSync(join(after, 'rail-surface.json.gz'), metrics(b.build.version, 'rail-surface'));
  writeFileSync(
    metrics(b.build.version, 'landscape'),
    gzipSync(
      JSON.stringify({
        a,
        b,
        actual: reference ? [actual(reference), actual(after)] : undefined,
        forest,
        pavement,
        rails: sha(join(after, 'rail-surface.json.gz')),
        skims: createHash('sha256')
          .update(gunzipSync(readFileSync(join(after, 'skims.json.gz'))))
          .digest('hex'),
      }),
      { level: 9 },
    ),
  );
}
if (before && after) save(readCampaign(before), readCampaign(target));
const version = after ? load(after, 'S1-webgpu.trace').build.version : before;
assert(version);
const {
  a,
  b,
  pavement,
  forest,
  rails,
  skims,
  actual: live,
} = zipped(metrics(version, 'landscape'));
assert.equal(version, b.build.version);
assert.equal(sha(metrics(version, 'rail-surface')), rails);
assert(
  skims ===
    createHash('sha256')
      .update(JSON.stringify(zipped(metrics('1.27.1', 'rail-skims')).corrected))
      .digest('hex'),
);
for (const c of [a, b]) {
  const production = zipped(metrics(c.build.version, 'art')).build;
  assert.deepEqual(c.build, c === b && live ? { ...production, cameraRevision } : production);
  assert.equal(Object.keys(c.sites).length, 44);
  assert.equal(Object.keys(c.passages).length, 52);
  assert.equal(Object.keys(c.front).length, 24);
  assert.equal(Object.keys(c.masks).length, 6);
}
for (const [k, r] of Object.entries(b.sites)) {
  assert.deepEqual(r.state, a.sites[k].state, k);
  assert(r.result.calls <= 100);
}
for (const [k, r] of Object.entries(b.front)) {
  assert.deepEqual(r.data, a.front[k].data, k);
  assert(r.stats.drawCalls <= 100);
}
function movement(a, b) {
  assert.equal(Object.keys(a.passages).length, 52);
  assert.equal(Object.keys(b.passages).length, 52);
  assert.equal(Object.keys(a.masks).length, 6);
  assert.equal(Object.keys(b.masks).length, 6);
  for (const [k, data] of Object.entries(b.passages)) {
    const prior = a.passages[k];
    assert.deepEqual(data.start, prior.start);
    let crossed = 0;
    for (const [i, r] of data.rows.entries()) {
      assert.equal(r.state.tick, i + 1);
      assert.deepEqual(r.state, prior.rows[i].state, k);
      assert(!r.state.collisions && r.calls > 0 && r.calls <= 100);
      if (r.control) {
        crossed++;
        assert(r.state.from !== r.state.to);
        const peak = peaks.find((id) => k.startsWith(id + '-'));
        if (peak) {
          const largest = forest.results.find((f) => f.id + '-peak' === peak).switches[0];
          assert(Math.abs(largest.s - data.start.marker.s) < 1e-6, k);
          assert.equal(r.control.switchedGroups.instances, largest.instances, k);
          assert.equal(r.control.switchedGroups.groups, largest.groups, k);
        }
        for (const d of [r.control.seam, r.control.same]) assert(d.delta <= 1 && d.changed <= 128);
      }
    }
    assert.equal(crossed, 1, k);
  }
  for (const [k, data] of Object.entries(b.masks)) {
    const prior = a.masks[k];
    assert.deepEqual(data.start, prior.start);
    for (const [i, r] of data.rows.entries()) {
      assert.deepEqual(r.state, prior.rows[i].state);
      assert(
        r.shown > 0 &&
          r.shown >= prior.rows[i].shown &&
          r.lost.every((j) => prior.rows[i].lost.includes(j)),
      );
    }
    console.log(
      k,
      Math.min(...data.rows.map((r) => r.shown)),
      Math.max(...data.rows.map((r) => r.shown)),
      data.rows.reduce((s, r) => s + r.lost.length, 0),
    );
  }
}
movement(a, b);
if (live) {
  const [control, release] = live;
  assert.equal(control.build.version, '1.31.0');
  assert.equal(release.build.version, version);
  for (const run of live)
    assert.deepEqual(run.build, zipped(metrics(run.build.version, 'art')).build);
  movement(control, release);
  // Different projection is deliberate. Every other field of the
  // car, wheels and track location must match across camera passes.
  for (const kind of ['passages', 'masks'])
    for (const [key, view] of Object.entries(release[kind])) {
      const locked = b[kind][key];
      assert.deepEqual(view.start, locked.start);
      for (const [i, r] of view.rows.entries())
        assert.deepEqual({ ...r.state, camera: locked.rows[i].state.camera }, locked.rows[i].state);
    }
} else assert.equal(version, '1.28.0');
assert.equal(pavement.results.length, 6);
for (const p of pavement.results) {
  assert(!p.wrong && p.max <= 0.002 && !p.fixtures.count);
  assert(p.crossings.every((c) => c.rms > 0 && c.height <= 0.002));
}
assert.equal(forest.results.length, 3);
for (const f of forest.results) {
  assert(f.land.border > 750);
  assert(f.stands.every((s) => (s.count === 0 || s.closest > 0) && s.peak <= s.capacity));
}
console.log(
  version,
  '12 sites, 32 board views, 24 mount views, 364 consecutive frames, 42 mask pairs',
);
