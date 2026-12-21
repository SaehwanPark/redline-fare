import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { frame } from './art-sheets.mjs';

// Locked to the 1.29.0 projection at DPR 1. Numbers denote native pixels
// and a quantile. Use different swatches for a lit surface and its surround.
// On painted or lettered signs measure the ink separately from the backing.
const samples = {
  broad: {
    amber: [
      [725, 244, 4, 4],
      [725, 236, 4, 4],
    ],
    street: [
      [749, 234, 45, 9, 0.92],
      [741, 235, 5, 8],
    ],
  },
  parkway: {
    tail: [
      [581, 541, 21, 2],
      [581, 538, 21, 2],
    ],
    centre: [
      [625, 478, 34, 2],
      [625, 485, 34, 4],
    ],
  },
  'old-city': {
    passenger: [
      [710, 307, 7, 12, 0.8],
      [734, 310, 8, 9],
    ],
    ring: [
      [700, 305, 27, 21, 0.85],
      [704, 304, 18, 17, 0.1],
    ],
  },
  S2: {
    hundred: [
      [179, 295, 43, 18, 0.85],
      [184, 297, 34, 16, 0.1],
    ],
  },
  S3: {
    zinc: [
      [181, 425, 32, 30, 0.9],
      [181, 425, 32, 30, 0.06],
    ],
  },
  S5: {
    name: [
      [713, 275, 30, 10, 0.89],
      [746, 276, 14, 7],
    ],
    edge: [
      [752, 361, 10, 6, 0.85],
      [738, 361, 10, 6],
    ],
    rail: [
      [770, 318, 28, 5, 0.77],
      [770, 330, 28, 5],
    ],
    ghost: [
      [622, 316, 30, 21, 0.65],
      [604, 325, 10, 11],
    ],
  },
};
function spot(data, [x, y, w, h, q = 0.5]) {
  const l = [];
  for (let j = y; j < y + h; j++)
    for (let k = x; k < x + w; k++) {
      const i = (1280 * j + k) * 3;
      l.push((data[i] * 54 + data[i + 1] * 183 + data[i + 2] * 19) / 256);
    }
  l.sort((a, b) => a - b);
  return { y: l[Math.floor(q * l.length)], clipped: l.filter((v) => v >= 253).length / l.length };
}
function check(dir, name, scene) {
  const { build, state } = JSON.parse(readFileSync(join(dir, name + '.trace.json')));
  assert.deepEqual(state.viewport, { width: 1280, height: 720 });
  assert.equal(state.dpr, 1);
  assert.equal(state.scenario.scale, 1);
  const data = frame(join(dir, name + '.png'), 'null');
  assert.equal(data.length, 1280 * 720 * 3);
  const targets = {};
  for (const [key, [fg, bg]] of Object.entries(samples[scene])) {
    const a = spot(data, fg),
      b = spot(data, bg);
    targets[key] = { fg: a, bg: b, contrast: a.y - b.y };
  }
  return { build, state, targets };
}
export function legible(a, b) {
  return (
    a.contrast > 0 &&
    b.contrast + 1 >= a.contrast * 0.9 &&
    b.contrast > 0 &&
    b.fg.clipped <= a.fg.clipped + 0.02 &&
    b.bg.clipped <= a.bg.clipped + 0.02
  );
}
if (import.meta.main) {
  const [before, after, output] = process.argv.slice(2);
  assert(before && after, 'Pass the two fixed-camera captures');
  const pairs = [];
  const failures = [];
  for (const backend of ['webgpu', 'webgl2'])
    for (const scene of Object.keys(samples)) {
      const name = scene + '-' + backend;
      const a = check(before, name, scene),
        b = check(after, name, scene);
      assert.deepEqual(a.state, b.state, name + ' needs identical state and projection');
      const rows = [];
      for (const [key, old] of Object.entries(a.targets)) {
        const current = b.targets[key],
          ok = legible(old, current);
        const values = [old.contrast, current.contrast].map((v) => v.toFixed(1));
        rows.push(key + ' ' + values.join('→') + (ok ? '' : ' *'));
        if (!ok) failures.push(name + '/' + key);
      }
      console.log(name, rows.join(', '));
      pairs.push({
        name,
        before: a.build,
        after: b.build,
        state: a.state,
        baseline: a.targets,
        candidate: b.targets,
      });
    }
  assert.deepEqual(failures, []);
  if (output) writeFileSync(output, gzipSync(JSON.stringify({ samples, pairs })));
}
