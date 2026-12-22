import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha } from './art-camera-views.mjs';

// Search both sides of zero. The AAC delay must be compensated by the
// container, not by silently dropping the first packet of the reference.
export function audioDelay(raw, decoded, start) {
  let best = -Infinity,
    lag = null;
  const period = 48000;
  for (let shift = -1200; shift <= 1200; shift++) {
    let aa = 0,
      bb = 0,
      ab = 0;
    for (let j = start + 1216; j < start + period - 1216; j += 43) {
      for (let c = 0; c < 2; c++) {
        const a = raw[2 * j + c],
          b = decoded[2 * (j + shift) + c];
        aa += a * a;
        bb += b * b;
        ab += a * b;
      }
    }
    const corr = ab / Math.sqrt(aa * bb);
    if (corr > best) {
      lag = shift;
      best = corr;
    }
  }
  assert(Number.isFinite(best));
  return { lag, corr: best };
}

function pcm(buffer) {
  assert.equal(buffer.length % 8, 0);
  return new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4);
}

export function sound(dir, video, row) {
  const raw = readFileSync(join(dir, 'audio.f32'));
  assert.equal(sha(raw), row.audio.sha);
  assert.equal(raw.length, row.frames * 800 * 8);
  const reference = pcm(raw);
  const bytes = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', video, '-map', '0:a:0', '-acodec', 'pcm_f32le', '-f', 'f32le', 'pipe:1'],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  const decoded = pcm(bytes);
  const padding = (decoded.length - reference.length) / 2;
  assert(padding >= 0 && padding < 1024);
  let peak = 0,
    signal = 0,
    noise = 0;
  const windows = [];
  for (let i = 0; i < row.frames; i++) {
    const frame = row.audio.samples[i];
    let xy = 0,
      xx = 0,
      yy = 0;
    for (let c = 0; c < 2; c++) {
      let s = 0,
        p = 0;
      for (let j = 0; j < 800; j++) {
        const k = i * 1600 + j * 2 + c;
        const a = reference[k],
          b = decoded[k];
        s += a * a;
        p = Math.max(p, Math.abs(a));
        peak = Math.max(peak, Math.abs(b));
        xy += a * b;
        xx += a * a;
        yy += b * b;
        signal += a * a;
        noise += (a - b) ** 2;
      }
      assert.equal(Math.sqrt(s / 800), frame[c][0]);
      assert.equal(p, frame[c][1]);
    }
    windows.push([Math.sqrt(yy / 1600), xy / Math.sqrt(xx * yy)]);
  }
  const offsets = Array.from({ length: row.frames / 60 }, (_, i) =>
    audioDelay(reference, decoded, i * 48000),
  );
  return { sha: sha(bytes), padding, peak, db: 10 * Math.log10(signal / noise), offsets, windows };
}
