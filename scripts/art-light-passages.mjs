import assert from 'node:assert/strict';
import { backends, file, read } from './art-camera-views.mjs';

const stages = ['north-day', 'north-night', 'south-day', 'south-night'];
function crossings(path) {
  const all = [];
  for (const b of backends)
    for (const scene of stages) {
      const r = read(path, scene + '-' + b + '.portal.json');
      for (const row of r.rows) row.image = file(path, row.key + '.png');
      all.push(r);
    }
  return all;
}
function verifyCrossings([a, b], previous, current, browser) {
  let count = 0,
    area = Infinity,
    contrast = Infinity;
  assert.equal(a.length, 8);
  assert.equal(b.length, 8);
  for (const [i, x] of a.entries()) {
    const y = b[i];
    assert.equal(x.stamp, previous.revision);
    assert.equal(y.stamp, current.revision);
    assert.equal(y.chrome, browser);
    assert.equal(x.chrome, browser);
    assert.equal(x.id, y.id);
    assert.equal(x.pack, y.pack);
    assert.equal(y.rows.length, y.id.startsWith('north') ? 7 : 12);
    assert.equal(x.rows.length, y.rows.length);
    for (const [j, row] of y.rows.entries()) {
      const old = x.rows[j];
      assert.equal(old.key, row.key);
      assert.deepEqual(old.state, row.state);
      const p = old.light,
        q = row.light;
      for (const light of [p, q])
        assert(
          light.noise <= 1 &&
            light.road > 8 &&
            light.guide > 20 &&
            light.black < 0.05 &&
            light.clipped < 0.02 &&
            light.contrast > 5,
        );
      assert(q.contrast + 1 >= p.contrast * 0.9 && q.guide >= p.guide * 0.9, row.key);
      contrast = Math.min(contrast, q.contrast / p.contrast);
      area = Math.min(area, q.guide / p.guide);
      count++;
    }
  }
  assert.equal(count, 76);
  console.log('portals', count, contrast.toFixed(4), area.toFixed(4));
}

function approachView(dir, folder, reference) {
  const row = read(dir, folder, reference.key + '.json');
  assert.equal(row.rows.length, reference.rows.length);
  for (const [i, shot] of row.rows.entries()) {
    assert.equal(file(dir, folder, row.key + '-' + reference.rows[i].mark + '.png'), shot.image);
  }
  return row;
}

function verifyApproaches(reference, approach, linear, previous, build, browser) {
  assert.equal(approach.length, 8);
  for (const [n, current] of approach.entries()) {
    const a = reference[n];
    for (const k of ['key', 'chrome', 'start', 's', 'pack']) assert.deepEqual(a[k], current[k]);
    assert.deepEqual(current.build, build);
    assert.equal(current.rows.length, a.rows.length);
    for (const [i, r] of current.rows.entries()) {
      const old = a.rows[i];
      for (const k of ['state', 'slot', 'metres']) assert.deepEqual(r[k], old[k]);
      if (a.key.startsWith('north')) {
        assert(r.shown.affected > 0);
        assert.equal(r.shown.affected, r.max.affected);
        assert.equal(r.shown.area, r.max.area);
        if (old.shown.area >= 10) assert(r.shown.area >= 10);
      } else {
        // The background colour changes the count of partially
        // covered edge pixels after ACES. Keep the screen check and
        // require identical sample masks in a separate linear pass.
        if (old.shown.area >= 10) assert(r.shown.area >= 10);
        const [left, right] = linear[n];
        assert.deepEqual(left.build, previous);
        assert.deepEqual(right.build, build);
        for (const d of [left, right]) {
          assert.equal(d.chrome, browser);
          assert.equal(d.key, current.key);
          assert.deepEqual(d.rows[i].state, r.state);
          assert.equal(d.rows[i].metres, r.metres);
          assert(d.rows[i].shown.subsamples <= d.rows[i].max.subsamples);
        }
        for (const k of ['shown', 'max']) {
          assert.match(left.rows[i][k].sha, /^[0-9a-f]{64}$/);
          assert.deepEqual(
            left.rows[i][k],
            right.rows[i][k],
            current.key + ' ' + r.metres + ' ' + k,
          );
        }
      }
    }
    const onset = (rows) => rows.find((r) => r.shown.area >= 10).metres;
    assert(onset(current.rows) >= onset(a.rows));
    console.log(current.key, onset(current.rows).toFixed(2));
  }
}

export { crossings, verifyCrossings, approachView, verifyApproaches };
