import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { file } from './art-camera-views.mjs';

// Both masters are lossless planar RGB. Subtract before any chroma subsampling.
// Compute the affected rectangle across the *whole* frame, including its HUD.
export function affected(bytes, box) {
  const [u, v, w, h] = box;
  const x0 = Math.floor(u),
    y0 = Math.floor(v);
  let elsewhere = 0,
    offPeak = 0,
    first = -1;
  let left = 1280,
    top = 720,
    right = -1,
    bottom = -1,
    count = 0,
    peak = 0;
  for (let i = 0; i < bytes.length; i += 3) {
    const d = Math.max(bytes[i], bytes[i + 1], bytes[i + 2]);
    if (!d) continue;
    count++;
    const x = (i / 3) % 1280,
      y = Math.floor(i / 3840);
    if (x < x0 || y < y0 || x >= u + w || y >= v + h) {
      if (!elsewhere) first = i / 3;
      elsewhere++;
      offPeak = Math.max(offPeak, d);
    }
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
    peak = Math.max(peak, d);
  }
  return [count, peak, elsewhere, offPeak, first, left, top, right, bottom];
}

async function compare(first, last) {
  const scan = (dir) => JSON.parse(gunzipSync(readFileSync(join(dir, 'scan.json.gz'))));
  const a = scan(first),
    b = scan(last);
  for (const key of ['build', 'id', 'chrome', 'backend', 'input', 'trajectory', 'frames', 'rows'])
    assert.deepEqual(a[key], b[key], key);
  assert.deepEqual(a.audio.events, b.audio.events);
  assert.equal(b.maps.length, b.frames);
  const proc = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-threads',
      '2',
      '-i',
      join(first, 'master.mov'),
      '-threads',
      '2',
      '-i',
      join(last, 'master.mov'),
      '-filter_complex_threads',
      '2',
      '-filter_complex',
      '[0:v]format=gbrp[a];[1:v]format=gbrp[b];[a][b]blend=all_mode=difference,format=rgb24',
      '-an',
      '-fps_mode',
      'passthrough',
      '-threads',
      '2',
      '-f',
      'rawvideo',
      '-',
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const ended = once(proc, 'close');
  const data = Buffer.alloc(1280 * 720 * 3);
  let cursor = 0;
  const changed = [];
  for await (const chunk of proc.stdout) {
    let j = 0;
    while (j < chunk.length) {
      const count = chunk.copy(data, cursor, j);
      j += count;
      cursor += count;
      if (cursor !== data.length) continue;
      changed.push(affected(data, b.maps[changed.length].box));
      cursor = 0;
    }
  }
  assert.equal((await ended)[0], 0);
  assert.equal(cursor, 0);
  assert.equal(changed.length, b.frames);
  const outside = [];
  const pixels = changed.filter((c) => c[0] > 0);
  for (const [n, c] of changed.entries()) {
    assert.equal(c[0] > 0, a.hashes[n] !== b.hashes[n]);
    if (c[2]) outside.push(n);
  }
  const held = a.held.filter((x) => x.sha !== a.hashes[x.frame]);
  const report = {
    first: file(first, 'scan.json.gz'),
    last: file(last, 'scan.json.gz'),
    changed,
    held,
    outside,
  };
  console.log(
    last,
    pixels.length,
    Math.max(...pixels.map((c) => c[0])),
    held.map((h) => h.frame),
    outside.length,
    Math.max(...changed.map((c) => c[2])),
    Math.max(...changed.map((c) => c[3])),
  );
  writeFileSync(join(last, 'map.json.gz'), gzipSync(JSON.stringify(report)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert(process.argv.length > 3);
  const [dir, ...names] = process.argv.slice(2);
  for (const name of names) await compare(join(dir, 'first-paint', name), join(dir, 'final', name));
}
