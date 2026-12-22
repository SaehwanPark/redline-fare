import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { file, read, backends } from './art-camera-views.mjs';
import { contactSheet } from './art-sheets.mjs';
import { packed, save } from './art-water-strikes.mjs';
import { collectHatch, verifyHatch } from './art-hatch.mjs';

const version = '1.36.1';
const [a, b, flag] = process.argv.slice(2);
assert.equal(!!a, !!b);
assert(!flag || (flag === '--preflight' && b));
const output = 'docs/metrics/' + version + '-parked.json.gz';
const album = flag ? join(b, 'inspection') : 'docs/images/art/' + version;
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
const names = backends.flatMap((g) => cars.map((c) => c + '-' + g));
const path = (dir, key) => join(dir, 'parked', key);

function collect(dir) {
  const manifest = read(dir, 'candidate.json');
  assert.equal(file(dir, 'sample.zip'), manifest.zip);
  const exposure = collectHatch(join(dir, 'visibility'));
  const pairs = names.map((key) => {
    const run = packed(path(dir, key + '.json.gz'));
    for (const { view, image, sides } of run.frames) {
      const base = path(dir, key + '-' + view);
      assert.equal(image, file(base + '.png'));
      for (const side of sides) assert.equal(side.sha, file(base + '-' + side.sign + '.png'));
    }
    return run;
  });
  return { manifest, exposure, pairs };
}

function images() {
  mkdirSync(album, { recursive: true });
  const sheets = {};
  for (const g of backends) {
    const paths = (cars, suffix) =>
      cars.flatMap((car) => [a, b].map((d) => path(d, car + '-' + g + '-' + suffix + '.png')));
    for (const [key, inputs, w, h, filter] of [
      ['stance', paths(cars, 'title--1'), 640, 178, 'crop=1280:356:0:198,scale=640:178:flags=area'],
      ['first', paths([cars[0], cars[3], cars[6]], 'title'), 512, 294, 'crop=512:294:740:414'],
    ]) {
      const name = key + '-' + g + '.jpg';
      contactSheet(album, name, inputs, 2, w, h, filter);
      sheets[name] = file(album, name);
    }
  }
  return sheets;
}

function pair(record, index) {
  const { manifest, pairs, exposure } = record;
  const { version: v, revision, zip } = manifest;
  assert.equal(v, index ? version : '1.36.0');
  const ref = packed('docs/metrics/1.36.0-art.json.gz').build;
  if (!index) assert.deepEqual({ version: v, revision, zip }, ref);
  else if (!flag)
    assert.deepEqual(
      { version: v, revision, zip },
      packed('docs/metrics/' + version + '-art.json.gz').build,
    );
  verifyHatch(exposure);
  assert.equal(pairs.length, names.length);
  for (const [i, run] of pairs.entries()) {
    assert.equal(run.key, names[i]);
    assert.equal(run.seed, 20261219);
    assert.equal(run.zip, zip);
    assert.equal(run.revision, revision);
    assert.equal(run.version, v);
    const files = run.responses.files;
    assert('index.html' in files && Object.keys(files).some((k) => k.includes('vendor-rapier')));
    for (const [key, hash] of Object.entries(files)) assert.equal(hash, manifest.files[key].sha256);
    assert.deepEqual(
      run.frames.map((f) => f.view),
      ['title', 'drive'],
    );
    for (const frame of run.frames) {
      const { render, physics, positions, sides, view } = frame;
      assert.equal(physics.car, cars[i % cars.length]);
      assert.equal(physics.tick === 0, view === 'title');
      assert.equal(physics.contacts.length, 4);
      assert(physics.contacts.every((w) => w.grounded === (view === 'drive')));
      assert.equal(render.scale, 1);
      assert(render.calls > 0 && render.calls <= 100);
      assert.equal(render.backend.endsWith('WebGL2'), run.key.endsWith('webgl2'));
      assert.equal(positions.length, 4);
      assert.deepEqual(
        sides.map((s) => s.sign),
        [-1, 1],
      );
    }
  }
}

function darkening(side) {
  const counts = [0, 0, 0, 0];
  const { refs, changes, peak } = side;
  assert.equal(refs.length, 4);
  assert(peak >= 0 && peak < 8);
  let prev = -1;
  for (const row of changes) {
    const [i, r, g, b, u, v, w] = row;
    assert.equal(row.length, 7);
    assert(Number.isInteger(i) && i > prev && i < 1280 * 720);
    prev = i;
    assert(row.slice(1).every((q) => Number.isInteger(q) && q >= 0 && q <= 255));
    const d = (54 * (u - r) + 183 * (v - g) + 19 * (w - b)) / 256;
    assert(d > -8);
    if (d < 8) continue;
    let best = Infinity,
      k = -1;
    for (const [j, [x, y]] of refs.entries()) {
      const dist = Math.hypot((i % 1280) - x, Math.floor(i / 1280) - y);
      if (dist < best) {
        k = j;
        best = dist;
      }
    }
    assert(best <= 128);
    counts[k]++;
  }
  return side.sign === -1 ? [counts[0], counts[2]] : [counts[1], counts[3]];
}

function compare({ before, after, sheets }) {
  pair(before, 0);
  pair(after, 1);
  assert.equal(Object.keys(sheets).length, 4);
  for (const [key, hash] of Object.entries(sheets)) assert.equal(file(album, key), hash);
  const metrics = {};
  for (const view of ['title', 'drive']) {
    const summary = (metrics[view] = {
      calls: 0,
      original: 0,
      current: 0,
      least: Infinity,
      sink: [],
      contact: 0,
      mesh: 0,
    });
    for (const [i, key] of names.entries()) {
      const left = before.pairs[i],
        right = after.pairs[i];
      assert.equal(left.chrome, right.chrome);
      const [old, now] = [left, right].map((r) => r.frames.find((f) => f.view === view));
      assert.deepEqual(old.physics, now.physics, key);
      assert.deepEqual(old.pose, now.pose, key);
      summary.calls = Math.max(summary.calls, now.render.calls);
      for (const [j, p] of now.positions.entries()) {
        const prior = old.positions[j];
        summary.sink.push(-1000 * prior.lowest);
        summary.contact = Math.max(summary.contact, 1000 * Math.abs(p.contact[1]));
        summary.mesh = Math.max(summary.mesh, 1000 * Math.abs(p.lowest));
        if (view === 'title') {
          assert(prior.lowest < -0.06);
          assert.equal(prior.corners.length, 0);
        } else assert.deepEqual(prior, p);
        assert.equal(p.corners.length, 4);
        for (const [, y] of p.corners) assert(Math.abs(y - p.contact[1] - 0.009) < 1e-5);
      }
      const base = old.sides.flatMap(darkening);
      const counts = now.sides.flatMap(darkening);
      for (const x of base) summary.original += x;
      for (const x of counts) summary.current += x;
      summary.least = Math.min(summary.least, ...counts);
      console.log(key, view, base.join('/'), counts.join('/'));
    }
    summary.sink = [Math.min(...summary.sink), Math.max(...summary.sink)];
    console.log(view, summary);
    assert(summary.contact < 0.5 && summary.mesh < 2);
    assert(summary.current > summary.original && summary.least > 0);
  }
}
const evidence = a ? { before: collect(a), after: collect(b), sheets: images() } : packed(output);
compare(evidence);
if (a && !flag) save(output, evidence);
