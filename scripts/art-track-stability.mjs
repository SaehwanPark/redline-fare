import assert from 'node:assert/strict';
import { join } from 'node:path';
import { packed, save } from './art-water-strikes.mjs';
import { backends, read, file } from './art-camera-views.mjs';
import { slopeFrames, slopeDetail } from './art-verge-detail.mjs';
import { frame } from './art-sheets.mjs';
import { guideFrames, compareGuides } from './art-guide-views.mjs';

const path = 'docs/metrics/1.35.0-track-stability.json.gz';
const [before, after, intermediate, bank] = process.argv.slice(2);
const grass = {
  version: '1.35.0',
  revision: '430b7d8d5eabe814e9619d6fff87fa48c66fbd1b',
  zip: 'c1f0a552060e5df346134e252dd77418c969140da291cad1cacd7d85377091d8',
};
const slope = {
  version: '1.35.0',
  revision: 'a5c017fdd717b816c0437bd0b2f3e67997d2c4e5',
  zip: '211b34311b37ff691cfcf06abf54bc09484bbdd8c6f423da0dc8da2104acdb22',
};
const failed = {
  version: '1.35.0',
  revision: '812195c2cc972df510a783176ec9192b38faf712',
  zip: '7004a879ab04e6ab9af62e8a32b29ab5f5bc6b45dbfb4d5aa4da45c579b5552a',
};
const build = packed('docs/metrics/1.35.0-art.json.gz').build;
const reference = packed('docs/metrics/1.32.0-streets.json.gz').reference.guides;
const { grid } = packed('docs/metrics/1.35.0-track-views.json.gz');
const keys = grid.records.flatMap(({ id }) =>
  backends.flatMap((g) => ['in', 'out'].map((dir) => id + '-verge-' + dir + '-' + g)),
);

// Preserve the exact failed repeat independently of the longer, intermittent
// hold. No particular pixel is required to flicker again on another device.
function repeat(dir) {
  const stem = join(dir, 'transitions', 'bank-ground-in-webgpu-');
  const paths = ['3', 'previous', 'repeat'].map((tag) => stem + tag + '.png');
  const [main, previous, again] = paths.map((path) => file(path));
  const a = frame(paths[0], 'null'),
    b = frame(paths[2], 'null');
  assert.equal(a.length, 1280 * 720 * 3);
  assert.equal(a.length, b.length);
  const pixels = [];
  for (let i = 0; i < a.length; i += 3) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) {
      pixels.push([
        (i / 3) % 1280,
        Math.floor(i / 3840),
        ...a.subarray(i, i + 3),
        ...b.subarray(i, i + 3),
      ]);
    }
  }
  return { main, previous, again, pixels };
}

function collect() {
  const switches = keys.map((key) => {
    const row = read(after, key + '.json');
    for (const [i, frame] of row.rows.entries()) {
      assert.equal(frame.image, file(after, key + '-' + i + '.png'));
      if (frame.control) {
        assert.equal(frame.control.before, file(after, key + '-previous.png'));
        assert.equal(frame.control.repeat, file(after, key + '-repeat.png'));
      }
    }
    return row;
  });
  return {
    switches,
    carousel: backends.map((g) =>
      [bank, after].map((dir) => read(dir, 'bank-hold-' + g + '-stress.json')),
    ),
    repeated: [bank, after].map(repeat),
    entrance: backends.map((g) => read(after, 'transitions', 'bank-ground-in-' + g + '.json')),
    terrain: read(after, 'planes.json'),
    detail: slopeFrames(intermediate, after),
    control: guideFrames(join(after, 'arrows', 'old')),
    current: guideFrames(join(after, 'arrows', 'now')),
    slope: backends.map((g) => read(intermediate, 'hold-' + g + '.json')),
    stress: backends.map((g) => read(after, 'hold-' + g + '-stress.json')),
    close: backends.map((g) => [before, after].map((p) => read(p, 'hold-' + g + '.json'))),
  };
}

function inspect(records) {
  assert.equal(records.length, 12);
  for (const [i, { revision, start, rows }] of records.entries()) {
    const key = keys[i];
    assert.equal(revision, build.revision);
    const track = grid.records.find(({ id }) => key.startsWith(id + '-'));
    const { scan } = track.verge;
    const top = scan.rows[0];
    assert.equal(scan.passed, scan.rows.filter((r) => r.instances > 0).length);
    assert.equal(top.instances, Math.max(...scan.rows.map((r) => r.instances)));
    assert.equal(start.marker.s, top.s);
    assert.equal(start.marker.axis, top.axis);
    assert.equal(start.marker.span, 64);
    assert.equal(rows.length, 7);
    const peer = records[i % 4 >= 2 ? i - 2 : i + 2];
    assert.deepEqual(start, peer.start);
    let switched = 0;
    for (const [j, r] of rows.entries()) {
      assert.equal(r.state.tick, j + 1);
      assert.equal(r.state.collisions, 0);
      assert.deepEqual(r.state, peer.rows[j].state);
      assert(
        r.calls > 0 && r.calls <= 100 && key.endsWith(r.backend.toLowerCase().split('→').at(-1)),
      );
      if (r.state.from === r.state.to) {
        assert.equal(r.control, null);
        continue;
      }
      switched++;
      const { switchedGroups, seam, same } = r.control;
      assert.deepEqual(switchedGroups, { groups: top.meshes, instances: top.instances });
      for (const d of [seam, same]) assert(d.delta <= 1 && d.changed <= 128);
    }
    assert.equal(switched, 1);
  }
}
function fixed({ close: pairs, slope: previousHolds, stress, carousel, repeated, entrance }) {
  assert.equal(carousel.length, 2);
  assert.equal(repeated.length, 2);
  for (const [i, { main, previous, again, pixels }] of repeated.entries()) {
    assert.equal(main === again, pixels.length === 0);
    for (const hash of [main, previous, again]) assert.match(hash, /^[a-f0-9]{64}$/);
    let delta = 0;
    for (const [x, y, r, g, b, u, v, w] of pixels) {
      assert(x >= 0 && x < 1280 && y >= 0 && y < 720);
      delta = Math.max(delta, Math.abs(r - u), Math.abs(g - v), Math.abs(b - w));
    }
    if (i === 1) {
      const t = entrance[0].rows[3];
      assert.equal(t.image, main);
      assert.equal(t.control.before, previous);
      assert.equal(t.control.repeat, again);
      assert.deepEqual(t.control.same, { changed: pixels.length, delta });
    }
    console.log('bank repeat', i, pixels.length, delta);
  }
  assert.equal(previousHolds.length, 2);
  assert.equal(stress.length, 2);
  assert.equal(pairs.length, 2);
  for (const [i, pair] of pairs.entries()) {
    const gpu = backends[i];
    const [old, current] = pair;
    assert.deepEqual(old.build, failed);
    assert.deepEqual(current.build, build);
    const prior = previousHolds[i],
      long = stress[i];
    assert.deepEqual(prior.build, slope);
    assert.deepEqual(long.build, build);
    assert.deepEqual(long.pose, current.pose);
    const [beforeBank, nowBank] = carousel[i];
    assert.deepEqual(beforeBank.build, grass);
    assert.deepEqual(nowBank.build, build);
    const route = entrance[i];
    assert.equal(route.revision, build.revision);
    assert.deepEqual(route.start, nowBank.pose.start);
    assert.deepEqual(
      route.rows.slice(0, 4).map((t) => t.state),
      nowBank.pose.ticks.map((t) => t.state),
    );
    const { switchedGroups, seam, same } = route.rows[3].control;
    assert.deepEqual(switchedGroups, { groups: 0, instances: 0 });
    for (const d of [seam, same]) assert(d.delta <= 1 && d.changed <= 128);
    for (const record of [old, prior, current, long, beforeBank, nowBank]) {
      const banked = record === beforeBank || record === nowBank;
      const pose = banked ? nowBank.pose : current.pose;
      assert.equal(record.chrome, current.chrome);
      assert.deepEqual(record.pose.start, pose.start);
      assert.deepEqual(
        record.pose.ticks.map((r) => r.state),
        pose.ticks.map((r) => r.state),
      );
      const frames = record === long || banked ? 780 : 240;
      assert.equal(record.pose.start.marker.s, banked ? 11938.23820086393 : 639.79);
      assert.equal(record.pose.ticks.length, 4);
      assert(record.pose.ticks.every((t) => t.backend.toLowerCase().endsWith(gpu)));
      assert.deepEqual(
        record.runs.map((r) => r.mode),
        ['all', 'hidden', 'switch', 'recovered'],
      );
      for (const r of record.runs) {
        assert(r.w === 1280 && r.height === 720 && r.visible > 0);
        assert.equal(r.rows.length, frames);
        assert.equal(r.changedGroups, !banked && r.mode === 'switch' ? frames * 2 : 0);
        for (const { count, delta, peak, visibleChange, worst } of r.rows) {
          assert(peak >= 0 && peak <= delta && visibleChange <= count);
          assert.equal(!!worst, delta > 0);
          if (worst) {
            const [x, y, ...rgb] = worst;
            assert(x >= 0 && x < 1280 && y >= 0 && y < 720);
            assert.equal(delta, Math.max(...[0, 1, 2].map((j) => Math.abs(rgb[j] - rgb[j + 3]))));
          }
          assert.equal(peak >= 8, visibleChange > 0);
          if (record === current || record === long || record === nowBank)
            assert.equal(visibleChange, 0, gpu + ' ' + r.mode + ' ' + worst);
        }
      }
      const rows = record.runs.flatMap((r) => r.rows);
      console.log(
        gpu,
        record.build.revision.slice(0, 7),
        rows.filter((r) => r.visibleChange > 0).length,
        'frames; peak luma',
        Math.max(...rows.map((r) => r.peak)),
        'peak RGB',
        Math.max(...rows.map((r) => r.delta)),
      );
    }
  }
}

assert.equal(Boolean(before), Boolean(after));
assert.equal(Boolean(after), Boolean(intermediate));
assert.equal(Boolean(bank), Boolean(intermediate));
const data = before ? collect() : packed(path);
compareGuides(reference, data.current, build, data.control);
inspect(data.switches);
assert.equal(data.terrain.revision, build.revision);
assert.equal(data.terrain.planes.length, 6);
let faces = 0;
for (const [i, { id, ground, checks }] of data.terrain.planes.entries()) {
  assert.equal(id, ['gp', 'north', 'south'][Math.floor(i / 2)]);
  assert.equal(ground, i % 2 ? 'cut' : 'land');
  assert.deepEqual(
    checks.map((c) => c.corner),
    [0, 2],
  );
  for (const c of checks) {
    assert(c.gap >= 0 && c.gap < 0.002 && c.empty === 0);
    assert.equal(c.triangles, checks[0].triangles);
    assert(c.vertices >= c.triangles && c.attributes === 52 * c.vertices);
    assert(c.attributes < c.expanded && c.expanded === 156 * c.triangles);
  }
  faces += checks[0].triangles;
}
assert.equal(faces, 537972);
assert.equal(data.terrain.ribbons.length, 3);
for (const [i, { id, checks }] of data.terrain.ribbons.entries()) {
  assert.equal(id, ['gp', 'north', 'south'][i]);
  assert.deepEqual(
    checks.map((t) => t.corner),
    [0, 2],
  );
  for (const c of checks) {
    assert.equal(c.triangles, [25616, 103920, 38608][i]);
    assert.equal(c.vertices * 8, c.triangles * 9);
    assert(c.area > 1e-8 && c.gap >= 0 && c.gap < 0.002 && c.drift >= 0 && c.drift < 0.0001);
  }
}
fixed(data);
slopeDetail(data);
if (before) save(path, data);
