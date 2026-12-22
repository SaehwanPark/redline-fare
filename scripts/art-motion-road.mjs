import assert from 'node:assert/strict';
import { read } from './art-camera-views.mjs';

// Independently replay the bounds checked against every tessellated
// triangle. Count only the geometry that intersects the road ribbon.
export function verifyRoad({ revision, courses }, build) {
  assert.equal(revision, build.revision);
  assert.deepEqual(
    courses.map((v) => v.id),
    ['gp', 'north', 'south'],
  );
  let poses = 0,
    total = 0,
    tiny = 0,
    sliverPeak = 0;
  for (const { id, rows, slivers, missing, ...stats } of courses) {
    const steps = read('public/circuits', id + '.json').points.length - 1;
    assert.equal(missing, 0);
    assert.equal(rows.length, steps * 7);
    let faces = 0,
      peak = 0,
      worst = 1,
      largest = 0;
    for (const [n, row] of rows.entries()) {
      const [i, lane, car, station, side, size, area, gap] = row;
      assert.equal(row.length, 8);
      assert(row.every(Number.isFinite));
      assert.equal(7 * i + lane, n);
      assert.equal(lane, n % 7);
      assert.equal(car, (i + lane) % 8);
      assert(Number.isInteger(station) && station >= 0 && station < steps);
      const diff = Math.abs(station - i);
      assert(Math.min(diff, steps - diff) <= 4);
      if (!lane) assert.equal(side, 0);
      assert(Number.isInteger(size) && size > 0 && size % 3 === 0);
      assert(gap >= 0 && gap <= 0.00001 && area > 0 && area <= 1.001);
      if (lane < 3) worst = Math.min(worst, area);
      peak = Math.max(peak, gap);
      largest = Math.max(largest, area);
      faces += size / 3;
    }
    const seen = new Set();
    for (const [n, j, area, distance] of slivers) {
      assert(Number.isFinite(distance) && distance >= 0 && distance <= 0.00001);
      sliverPeak = Math.max(sliverPeak, distance);
      assert(Number.isInteger(n) && n >= 0 && n < rows.length);
      assert(Number.isInteger(j) && j % 3 === 0 && j >= 0 && j < rows[n][5]);
      assert(Number.isFinite(area) && Math.abs(area) < 1e-8);
      const key = [n, j].join('/');
      assert(!seen.has(key));
      seen.add(key);
    }
    faces -= seen.size;
    tiny += seen.size;
    assert(worst >= 0.999);
    assert.deepEqual(stats, { faces, peak, worst, largest });
    poses += rows.length;
    total += faces;
  }
  assert.deepEqual([poses, total], [73563, 1016899]);
  assert.equal(tiny, 77);
  return { poses, faces: total, tiny, sliverPeak };
}
