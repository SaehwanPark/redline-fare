// Edit four original Sound recordings. Authoring WAVs stay outside the game.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const rate = 48000;
const jobs = [
  // Name, trim-in, duration, head/tail overlap, high-pass, low-pass, RMS dB.
  ['shift', 0.303, 0.195, 0, 66, 9600, -15],
  ['tyre', 1.58, 2.64, 0.28, 420, 4900, -17],
  ['kerb', 0.39, 3.54, 0.26, 44, 4800, -18],
  ['wake', 0.35, 3.92, 0.42, 68, 8000, -17],
];
const samples = (t) => Math.round(t * rate);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function pcm(bytes, filters = 'anull') {
  const raw = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      'pipe:0',
      '-ac',
      '1',
      '-ar',
      String(rate),
      '-af',
      filters,
      '-f',
      'f32le',
      'pipe:1',
    ],
    { input: bytes, maxBuffer: 2000000 },
  );
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
}
function stats(x) {
  let peak = 0,
    total = 0;
  for (const value of x) {
    peak = Math.max(peak, Math.abs(value));
    total += value * value;
  }
  return { peak, rms: Math.sqrt(total / x.length) };
}
function edit(source, start, duration, overlap, high, low, db) {
  const wave = pcm(source, `highpass=f=${high},lowpass=f=${low}`);
  const head = wave.subarray(samples(start), samples(start + overlap));
  const x = wave.slice(samples(start + overlap), samples(start + duration));
  assert.equal(x.length, samples(duration - overlap));
  for (let i = 0; i < head.length; i++) {
    const j = x.length - head.length + i;
    const angle = ((Math.PI / 2) * i) / head.length;
    x[j] = x[j] * Math.cos(angle) + head[i] * Math.sin(angle);
  }
  const { peak, rms } = stats(x);
  const gain = Math.min(0.8 / peak, 10 ** (db / 20) / rms);
  const fadeIn = overlap ? 48 : 100,
    fadeOut = overlap ? 48 : 960;
  for (let i = 0; i < x.length; i++)
    x[i] *= gain * Math.min(1, i / fadeIn, (x.length - 1 - i) / fadeOut);
  return execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'f32le',
      '-ar',
      String(rate),
      '-ac',
      '1',
      '-i',
      'pipe:0',
      '-c:a',
      'libopus',
      '-b:a',
      '96k',
      '-fflags',
      '+bitexact',
      '-flags:a',
      '+bitexact',
      '-f',
      'ogg',
      'pipe:1',
    ],
    { input: x },
  );
}
for (const [name, ...params] of jobs) {
  const dest = `public/audio/circuit-${name}.ogg`;
  if (process.argv[2] && process.argv[2] !== '--check') {
    const source = readFileSync(join(process.argv[2], name + '.wav'));
    const encoded = edit(source, ...params);
    console.log('Input', name, digest(source));
    if (process.argv[3] === '--check') assert.deepEqual(readFileSync(dest), encoded);
    else writeFileSync(dest, encoded);
  }
  const bytes = readFileSync(dest),
    x = pcm(bytes);
  const { peak, rms } = stats(x),
    seam = Math.abs(x[0] - x.at(-1));
  const block = samples(0.02);
  const a = stats(x.subarray(0, block)),
    b = stats(x.subarray(-block));
  assert.equal(x.length, samples(params[1] - params[2]));
  assert(peak < 0.95 && rms > 0.055 && rms < 0.2 && seam < 0.01);
  const changeDb = Math.abs(20 * Math.log10(a.rms / b.rms));
  if (params[2]) assert(changeDb < 6);
  console.log({
    name,
    bytes: bytes.length,
    seconds: x.length / rate,
    peak,
    rms,
    seam,
    changeDb,
    hash: digest(bytes),
  });
}
