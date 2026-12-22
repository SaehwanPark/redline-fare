import assert from 'node:assert/strict';
import { read, file } from './art-camera-views.mjs';
import { frame } from './art-sheets.mjs';
import { join } from 'node:path';

// Compare the same pose at the southern crest with fresh launches and
// with 120 further frames of the identical paused camera in each launch.
export function sample(dir, gpu) {
  const tag = 'S6-' + gpu.toLowerCase();
  const base = join(dir, tag);
  const trace = read(base + '.trace.json');
  const reference = frame(base + '.png', 'null');
  return ['check-A', 'check-B'].map((which) => {
    const key = join(dir, which, tag);
    assert.deepEqual(read(key + '.trace.json'), trace);
    const next = frame(key + '.png', 'null');
    const changes = [];
    assert.equal(next.length, reference.length);
    for (let i = 0; i < next.length; i += 3) {
      if (
        next[i] === reference[i] &&
        next[i + 1] === reference[i + 1] &&
        next[i + 2] === reference[i + 2]
      )
        continue;
      changes.push([i / 3, ...reference.subarray(i, i + 3), ...next.subarray(i, i + 3)]);
    }
    return {
      state: trace.state.trajectory,
      png: file(key + '.png'),
      stable: read(key + '.hold.json'),
      changes,
    };
  });
}

export function repeat(view, gpu, build) {
  assert.equal(view.length, 2);
  const goal = build.files['S6-' + gpu.toLowerCase()].trace.state;
  for (const r of view) {
    assert.equal(r.state, goal.trajectory);
    assert.match(r.png, /^[0-9a-f]{64}$/);
    assert(r.stable.backend.includes(gpu));
    assert.equal(r.stable.rows.length, 120);
    assert(r.stable.rows.every((f) => f.changed === 0));
    assert(r.changes.length <= 128);
    for (const [i, r0, g0, b0, r1, g1, b1] of r.changes) {
      assert(i >= 0 && i < 1280 * 720);
      assert.equal(Math.max(Math.abs(r1 - r0), Math.abs(g1 - g0), Math.abs(b1 - b0)), 1);
    }
  }
}
