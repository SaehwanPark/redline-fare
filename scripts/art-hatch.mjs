import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import { frame } from './art-sheets.mjs';
import { file, read } from './art-camera-views.mjs';

// Keep the pixels, not just a screenshot hash or the reported median. Each
// region is sampled from the composited frame of the unmodified release.
const regions = (y) => ({
  trunk: [593, y, 100, 10],
  road: [285, 516, 90, 65],
  wall: [180, 158, 200, 53],
});

export function collectHatch(dir) {
  return read(dir, 'stats.json').map((row) => {
    const part = row.backend.endsWith('WebGL2') ? 'webgl2' : 'default';
    const png = join(dir, part + '-' + row.time.replace(':', '') + '.png');
    const rgb = frame(png, 'null');
    assert.equal(rgb.length, 1280 * 720 * 3);
    const pixels = {};
    for (const [key, [x, y, w, h]] of Object.entries(regions(row.trunkY))) {
      const bytes = Buffer.alloc(w * h * 3);
      for (let j = 0; j < h; j++) {
        const start = ((y + j) * 1280 + x) * 3;
        rgb.copy(bytes, j * w * 3, start, start + w * 3);
      }
      pixels[key] = bytes.toString('base64');
    }
    return { row, pixels, sha: file(png) };
  });
}

export function verifyHatch(samples) {
  const times = ['12:30', '18:00', '01:00', '07:30'];
  assert.equal(samples.length, 8);
  for (const [i, { row, pixels, sha }] of samples.entries()) {
    assert.match(sha, /^[a-f0-9]{64}$/);
    assert.equal(row.time, times[i % 4]);
    assert.equal(row.backend, i < 4 ? 'WebGPU' : 'WebGPU→WebGL2');
    assert(row.drawCalls > 0 && row.drawCalls <= 100);
    assert.equal(row.lampTop - row.trunkY, 21);
    assert(Math.abs(row.trunkY - 599) <= 1);
    let paint = 0;
    for (const [key, [, , w, h]] of Object.entries(regions(row.trunkY))) {
      const rgb = Buffer.from(pixels[key], 'base64');
      assert.equal(rgb.length, w * h * 3);
      const values = [];
      for (let j = 0; j < rgb.length; j += 3) {
        const r = rgb[j],
          g = rgb[j + 1],
          b = rgb[j + 2];
        if (key === 'trunk' && b > r + 9 && b > g + 6) paint++;
        values.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
      }
      values.sort((a, b) => a - b);
      assert.equal(Number(values[values.length >> 1].toFixed(1)), row[key]);
    }
    assert.equal(row.paint, paint);
    assert(paint >= 950);
    if (row.time === '18:00' || row.time === '01:00')
      assert(row.road > 8 && row.wall > 5 && row.trunk > row.road + 5);
  }
}
