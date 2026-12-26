import { archivePath } from './archive-path.mjs';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { actual, movement } from './art-transitions.mjs';
import { guideFrames, compareGuides } from './art-guide-views.mjs';
import { streets } from './art-water-views.mjs';
import {
  methods,
  signals,
  checkSignals,
  fixedViews,
  checkSight,
  collectBoarding,
  verifyBoarding,
  views,
} from './art-street-views.mjs';
import { hash, packed, save } from './art-water-strikes.mjs';
import { boardingTakes, verifySeries } from './art-boarding-repeats.mjs';

const [version, dir, before] = process.argv.slice(2);
const first = version === '1.32.0';
const final = ['1.38.0', '1.39.0'].includes(version);
assert(first || version === '1.32.1' || final);
const metrics = (v) => join('docs', 'metrics', v + '-streets.json.gz');
const moving = ['merge', 'parkway'].flatMap((id) => methods.map((b) => id + '-' + b.toLowerCase()));
const names = ['broad', 'rail', 'night', 'market', 'crater', 'skew', 'cross'];

function capture(root) {
  const drives = streets(root, 'stripes');
  const guides = guideFrames(root);
  const paint = packed(join(root, 'stripe-survey.json.gz'));
  return { drives, guides, paint, lights: signals(root), blocks: fixedViews(root) };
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

const data = dir
  ? {
      reference: first ? capture(before) : undefined,
      paired: final ? fixedViews(before, moving) : undefined,
      run: capture(dir),
      matched: final ? guideFrames(join(dir, 'old-arrows')) : undefined,
      ...(version === '1.39.0'
        ? boardingTakes(dir)
        : {
            boarding: collectBoarding(dir),
            firstBoarding: existsSync(join(dir, 'first-boarding'))
              ? collectBoarding(join(dir, 'first-boarding'), dir)
              : undefined,
          }),
      transitions: first ? [actual(join(before, '..')), actual(dir)] : undefined,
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
} else assert.equal(build.zip, hash(archivePath(version)));
checkPaint(reference, run, surface);
checkDrives(reference, run, build);
checkSignals(reference, run);
if (final) {
  assert.deepEqual(
    data.paired.map((x) => x.key),
    moving,
  );
  for (const block of data.paired) {
    const i = reference.blocks.findIndex((x) => x.key === block.key);
    assert.deepEqual(block.trace.build, reference.blocks[i].trace.build);
    assert.equal(block.trace.state.scenario.phase, 'to_pickup');
    reference.blocks[i] = block;
  }
}
checkSight(reference, run);
if (version === '1.39.0') verifySeries(data, dir);
else verifyBoarding(data.boarding, run, data.firstBoarding);
if (final) assert.equal(data.matched.length, 24);
compareGuides(reference.guides, run.guides, build, data.matched);
const [previous, current] = base.transitions;
assert.deepEqual(previous.build, reference.drives[0].build);
assert.deepEqual(current.build, base.run.drives[0].build);
movement(previous, current);
if (!first) {
  assert.deepEqual(surface, { ...base.surface, revision: build.revision });
  assert.deepEqual(run.paint, { ...base.run.paint, revision: build.revision });
}
if (dir) {
  if (first) views(version, before, dir);
  save(metrics(version), data);
}
console.log(version, build.revision, '306 roads, 84 matched stills, 24 guide samples verified');
