import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , before, after] = process.argv;
assert(before && after, 'Pass the two PHILLY_VIEWS_DIR paths, before and after');

function frame(dir: string, id: string, backend: string) {
  const path = join(dir, id + '-' + backend);
  const { result, errors, ...setup } = JSON.parse(readFileSync(path + '.json', 'utf8'));
  const { calls, peakCalls, triangles, ...pose } = result;
  assert.deepEqual(errors, []);
  assert.equal(setup.view.id, id);
  assert.deepEqual(setup.viewport, { width: 1280, height: 720 });
  assert.equal(setup.dpr, 1);
  assert.equal(setup.camera, 'default chase');
  assert.equal(setup.vehicle, 'ff_compact');
  assert.equal(pose.scale, 1);
  assert.equal(pose.backend, backend === 'webgpu' ? 'WebGPU' : 'WebGPU→WebGL2');
  assert(calls > 0 && calls <= peakCalls && peakCalls <= 100 && triangles > 0);
  const pixels = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', path + '.png', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
    { maxBuffer: 1280 * 720 * 4 },
  );
  assert.equal(pixels.length, 1280 * 720 * 3);
  return { setup, pose, peakCalls, triangles, pixels };
}

type Rect = readonly [x: number, y: number, width: number, height: number];

function unchanged(a: Buffer, b: Buffer, [x, y, w, h]: Rect, label: string) {
  for (let row = y; row < y + h; row++) {
    const offset = (row * 1280 + x) * 3;
    assert(
      a.subarray(offset, offset + w * 3).equals(b.subarray(offset, offset + w * 3)),
      label + ' changed on row ' + row,
    );
  }
}

function measure(rgb: Buffer, [x, y, width, height]: Rect) {
  const values: number[] = [];
  for (let j = y; j < y + height; j++) {
    for (let i = x; i < x + width; i++) {
      const k = (1280 * j + i) * 3;
      values.push(0.2126 * rgb[k]! + 0.7152 * rgb[k + 1]! + 0.0722 * rgb[k + 2]!);
    }
  }
  values.sort((a, b) => a - b);
  return [0.1, 0.5, 0.9].map((p) => values[Math.floor(values.length * p)]!.toFixed(1)).join('/');
}

// Only these two replay poses put the roof and rear window inside the same rectangles.
const panels: Record<string, Rect> = {
  roof: [596, 439, 88, 30],
  glass: [595, 485, 91, 31],
  shoulder: [577, 525, 125, 7],
  leftLamp: [580, 540, 22, 6],
};
for (const backend of ['webgpu', 'webgl2']) {
  for (const id of ['broad', 'merge', 'parkway', 'old-city']) {
    const a = frame(before, id, backend);
    const b = frame(after, id, backend);
    assert.deepEqual(a.setup, b.setup);
    assert.deepEqual(a.pose, b.pose);
    let changed = 0;
    for (let i = 0; i < a.pixels.length; i += 3) {
      if (
        a.pixels[i] !== b.pixels[i] ||
        a.pixels[i + 1] !== b.pixels[i + 1] ||
        a.pixels[i + 2] !== b.pixels[i + 2]
      )
        changed++;
    }
    console.log(
      id,
      backend,
      'peak calls',
      a.peakCalls,
      b.peakCalls,
      'triangles',
      a.triangles,
      b.triangles,
      'changed pixels',
      changed,
    );
    if (process.argv.includes('--markers')) {
      if (id === 'broad') {
        unchanged(a.pixels, b.pixels, [723, 231, 9, 28], 'Signal');
        unchanged(a.pixels, b.pixels, [742, 234, 60, 10], 'Chestnut St');
      } else if (id === 'old-city') {
        unchanged(a.pixels, b.pixels, [705, 303, 19, 18], 'Pickup');
      }
    }
    if (id === 'broad' || id === 'parkway') {
      for (const [name, rect] of Object.entries(panels))
        console.log(name, 'p10/50/90', measure(a.pixels, rect), '→', measure(b.pixels, rect));
    }
  }
}
