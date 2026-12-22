import { mkdirSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { guideFrames, compareGuides } from './art-guide-views.mjs';
import { streets } from './art-water-views.mjs';
import { contactSheet, frame } from './art-sheets.mjs';
import { hash, packed, save } from './art-water-strikes.mjs';

const [version, dir, before] = process.argv.slice(2);
const first = version === '1.32.0';
assert(first || version === '1.32.1');
const metrics = (v) => join('docs', 'metrics', v + '-streets.json.gz');
const methods = ['WebGPU', 'WebGL2'];
const names = ['broad', 'rail', 'night', 'market', 'crater', 'skew', 'cross'];

// Three fixed crops from the 1.31.0 sweep. Include the unlit lamps in
// the capture so a brighter housing cannot stand in for a red aspect.
const lenses = [
  [12, 679, 215, 12, 34, 13],
  [54, 697, 209, 16, 44, 17],
  [81, 846, 19, 100, 190, 75],
];
function signals(root) {
  return methods.flatMap((backend) =>
    lenses.map(([mark, x, y, w, h]) => {
      const path = join(root, 'stripes', backend + '-stripe-market-' + mark + '.png');
      const rgb = frame(path, 'crop=' + [w, h, x, y].join(':'));
      assert.equal(rgb.length, 3 * w * h);
      return { backend, mark, png: hash(path), rgb: rgb.toString('base64') };
    }),
  );
}
function checkSignals(reference, run) {
  function measure(sample, backend, [mark, , , w, h, split]) {
    let sum = 0,
      count = 0,
      falseRed = 0;
    const drive = sample.drives[methods.indexOf(backend)];
    const row = sample.lights.find((r) => r.mark === mark && r.backend === backend);
    assert.equal(row.png, drive.views[3].frames.find((f) => f.frame === mark).png);
    const data = Buffer.from(row.rgb, 'base64');
    assert.equal(data.length, 3 * w * h);
    for (let k = 0; k < data.length; k += 3) {
      const red = data[k],
        chroma = red - Math.max(data[k + 1], data[k + 2]);
      if (red <= 135 || chroma <= 70) continue;
      if (k >= 3 * w * split) falseRed++;
      else {
        count++;
        sum += chroma;
      }
    }
    assert.equal(falseRed, 0);
    assert(count > 24);
    return { count, sum };
  }
  for (const backend of methods)
    for (const crop of lenses) {
      const a = measure(reference, backend, crop),
        b = measure(run, backend, crop);
      assert(b.count + 1 >= a.count * 0.9 && b.sum >= a.sum * 0.9);
      console.log(backend, crop[0], 'red lens:', a, b);
    }
}

function capture(root) {
  const drives = streets(root, 'stripes');
  const guides = guideFrames(root);
  const paint = packed(join(root, 'stripe-survey.json.gz'));
  return { drives, guides, paint, lights: signals(root) };
}
function checkPaint(a, b, surface) {
  const old = a.paint,
    now = b.paint;
  for (const k of ['straight', 'others']) assert.equal(old.stats[k], now.stats[k]);
  assert.equal(old.stats.straight, 135);
  assert.equal(old.stats.others, 99);
  assert.equal(old.stats.duplicate, 121);
  for (const k of ['outer', 'center', 'duplicate', 'crossings', 'stops']) {
    assert(old.stats[k] > 0);
    assert.equal(now.stats[k], 0);
  }
  let trimmed = 0;
  for (const [index, n] of now.nodes.entries()) {
    const p = old.nodes[index];
    assert.equal(n.id, p.id);
    if (p.survey) {
      assert.equal(p.survey.edge, n.survey.edge);
      assert.equal(p.survey.samples, n.survey.samples);
      assert.equal(n.survey.outer + n.survey.center + n.zebra + n.stop, 0);
    } else {
      assert.equal(n.stop, p.stop);
      assert.equal(!!n.zebra, !!p.zebra);
      assert(n.zebra <= p.zebra);
      if (n.zebra < p.zebra) trimmed++;
    }
  }
  assert.equal(trimmed, 5);
  assert.equal(now.totals.stops, 262);
  assert.equal(now.totals.zebra, 3078);
  assert.equal(surface.original.overlap.length, 585);
  assert.equal(surface.deck.overlap.length, 0);
  assert.equal(surface.deck.roads.length, 306);
  for (const r of surface.deck.roads) assert(Math.abs(r.actual - r.expected) < 1e-6);
  assert.equal(surface.entries.length, 2280);
  assert(surface.entries.every((p) => p.center[1] + p.size[1] / 2 < 0.002));
  assert.equal(surface.holes.length, 28);
  for (const item of surface.holes) {
    assert.equal(item.samples.length, 192);
    assert(item.previous > 0.05);
    for (const v of item.samples) assert(Math.abs(v - item.hole.radiusM) < 0.001);
  }
  const track = surface.track;
  assert.equal(track.sections.length, 10);
  for (const item of track.sections) {
    assert.equal(item.gauge.length, 2);
    for (const g of item.gauge) assert(Math.abs(g - 1.588) < 0.0001);
    for (const x of item.offset) assert(Math.abs(x - 2.7) < 0.0001);
  }
  assert(track.raw.length > 0);
  assert.equal(track.masked.length, 0);
  assert.equal(track.overlaps.length, 0);
  assert(Math.abs(track.raw.reduce((a, v) => a + v.area, 0) - track.removed) < 0.001);
  console.log('connections', now.stats.straight, 'rail clearance', track.removed, 'm²');
}

function checkDrives(a, b, build) {
  for (const [i, backend] of methods.entries()) {
    const old = a.drives[i],
      now = b.drives[i];
    assert.equal(old.chrome, now.chrome);
    assert.equal(old.build.version, '1.31.0');
    assert.equal(now.seed, 20261219);
    assert.equal(now.seed, old.seed);
    assert.deepEqual(old.settings, now.settings);
    assert.deepEqual(now.build, build);
    assert.equal(now.views.length, names.length);
    for (const [j, name] of names.entries()) {
      const p = old.views[j],
        q = now.views[j];
      assert.equal(q.scene.id, 'stripe-' + name);
      assert.deepEqual(p.scene, q.scene);
      assert.deepEqual(
        q.frames.map((f) => f.frame),
        [12, 54, 81, 96, 110, 131],
      );
      for (const [k, t] of q.frames.entries()) {
        assert.equal(t.state.tick, 6 * t.frame);
        assert.deepEqual(p.frames[k].state, t.state);
        assert.deepEqual(b.drives[0].views[j].frames[k].state, t.state);
        assert.equal(t.state.first, 0);
        assert(t.calls > 0 && t.calls <= 100 && t.actual.endsWith(backend));
        assert.match(t.state.input, /^[a-f0-9]{64}$/);
        assert.match(t.state.trajectory, /^[a-f0-9]{64}$/);
        assert.notEqual(p.frames[k].png, t.png);
      }
      const last = q.frames.at(-1).state;
      if (name === 'crater') assert(last.potholes > 0);
      if (['rail', 'cross', 'night'].includes(name)) assert.equal(last.surface, 'trolley_rail');
      // Measure the crossing itself. Rail adhesion gives a shorter run
      // under the same throttle than the other four paved approaches.
      const crossing = {
        broad: ['z', 315],
        rail: ['z', -315],
        night: ['z', 315],
        market: ['x', -220],
        crater: ['z', 525],
        skew: ['z', -420],
        cross: ['z', 105],
      };
      const [axis, line] = crossing[name];
      const start = q.scene[axis] - line;
      assert(Math.abs(start) >= 40);
      assert(Math.sign(start) * (last.position[axis] - line) < -4);
    }
  }
}

function views() {
  const out = join('docs', 'images', 'art', version);
  mkdirSync(out, { recursive: true });
  for (const b of methods) {
    contactSheet(
      out,
      'signal-' + b.toLowerCase() + '.jpg',
      [before, dir].map((d) => join(d, 'stripes', b + '-stripe-market-81.png')),
      2,
      364,
      464,
      'crop=182:232:785:4,scale=364:464:flags=lanczos',
    );
    for (const [id, keys] of [
      ['track', ['rail-54', 'cross-81', 'market-81', 'night-81']],
      ['junction', ['broad-81', 'skew-81', 'crater-81']],
    ]) {
      const paths = keys.flatMap((key) =>
        [before, dir].map((d) => join(d, 'stripes', b + '-stripe-' + key + '.png')),
      );
      contactSheet(
        out,
        id + '-' + b.toLowerCase() + '.jpg',
        paths,
        2,
        640,
        360,
        'scale=640:360:flags=lanczos',
      );
    }
  }
}

const data = dir
  ? {
      reference: first ? capture(before) : undefined,
      run: capture(dir),
      surface: packed(join(dir, 'street-surfaces.json.gz')),
    }
  : packed(metrics(version));
const base = first ? data : packed(metrics('1.32.0'));
const { run, surface } = data;
const { reference } = base;
const build = run.drives[0].build;
assert.equal(build.version, version);
assert.equal(surface.revision, build.revision);
assert.equal(run.paint.revision, build.revision);
assert.equal(reference.paint.revision, reference.drives[0].build.revision);
if (!dir) {
  assert.deepEqual(reference.drives[0].build, packed('docs/metrics/1.31.0-art.json.gz').build);
  assert.deepEqual(build, packed('docs/metrics/' + version + '-art.json.gz').build);
} else assert.equal(build.zip, hash('artifacts/redline-fare-' + version + '.zip'));
checkPaint(reference, run, surface);
checkDrives(reference, run, build);
checkSignals(reference, run);
compareGuides(reference.guides, run.guides, build);
if (!first) {
  assert.deepEqual(surface, { ...base.surface, revision: build.revision });
  assert.deepEqual(run.paint, { ...base.run.paint, revision: build.revision });
}
if (dir) {
  if (first) views();
  save(metrics(version), data);
}
console.log(version, build.revision, '306 roads, 84 matched stills, 24 guide samples verified');
