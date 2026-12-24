// Edit the original instrumental recorded for this game. Supply a local
// source WAV to reproduce the edit, or omit it to audit the shipped Opus.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const file = 'public/audio/last-apex.ogg';
const source = process.argv[2];
const hash = (data) => createHash('sha256').update(data).digest('hex');
function ffmpeg(input, args) {
  return execFileSync('ffmpeg', ['-v', 'error', '-i', input, ...args, 'pipe:1'], {
    maxBuffer: 48000000,
  });
}
if (source && source !== '--check') {
  const wav = readFileSync(source);
  assert.equal(hash(wav), '3f2b79301bc90f9bd6acd38eecb74f4e72118fa317a9bf710f896ce189d8ec99');
  // Keep 64 bars from the performance. Bring in its first bar over the
  // outro, retaining the pickup and the downbeat at their original tempo.
  const filter =
    '[0:a]asplit[a][b];[a]atrim=start=96:end=97.5,asetpts=PTS-STARTPTS[tail];' +
    '[b]atrim=end=96,asetpts=PTS-STARTPTS[body];' +
    '[tail][body]acrossfade=d=1.5:c1=qsin:c2=qsin,afade=t=in:d=0.009,afade=t=out:st=95.991:d=0.009[out]';
  const data = ffmpeg(source, [
    '-filter_complex',
    filter,
    '-map',
    '[out]',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-c:a',
    'libopus',
    '-b:a',
    '144k',
    '-fflags',
    '+bitexact',
    '-flags:a',
    '+bitexact',
    '-f',
    'ogg',
  ]);
  if (process.argv.includes('--check')) assert.deepEqual(data, readFileSync(file));
  else writeFileSync(file, data);
}
const opus = readFileSync(file);
const raw = ffmpeg(file, ['-f', 'f32le']);
const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
assert.equal(pcm.length, 48000 * 2 * 96);
const edge = 4800 * 2;
function rms(from, to) {
  let energy = 0;
  for (let i = from; i < to; i++) energy += pcm[i] ** 2;
  return Math.sqrt(energy / (to - from));
}
const db = Math.abs(20 * Math.log10(rms(0, edge) / rms(pcm.length - edge, pcm.length)));
let peak = 0;
for (const s of pcm) peak = Math.max(peak, Math.abs(s));
const seam = Math.max(Math.abs(pcm[0] - pcm.at(-2)), Math.abs(pcm[1] - pcm.at(-1)));
const level = rms(0, pcm.length);
assert(seam < 0.01 && peak < 0.9 && db < 6 && level > 0.035 && level < 0.16);
console.log({
  bytes: opus.length,
  seconds: pcm.length / 96000,
  peak,
  level,
  db,
  seam,
  sha256: hash(opus),
});
