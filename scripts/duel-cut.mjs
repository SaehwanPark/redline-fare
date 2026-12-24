// Half-open intervals from the uninterrupted recording. All times refer
// to the 60 Hz compositor, including the automatic roll and the finish hold.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const folder = resolve(process.env.REDLINE_CANDIDATE ?? 'artifacts/duel/40');
export const name = 'Redline-Fare-S1-Night';
export const movie = (kind) => join(folder, name + '-' + kind + '.mp4');
export const audioPath = join(folder, name + '-Full.pcm');
export const edits = [
  [0, 342],
  [2184, 2472],
  [5088, 6222],
  [6816, 7098],
  [14184, 14544],
  [14903, 15197],
];
export const count = edits.reduce((sum, [a, b]) => sum + b - a, 0);
export function sourceFrames() {
  return edits.flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i));
}

// Use the two captured PCM channels, never the game's radio file. Leave
// 10 ms ramps at cuts and a single +6.02 dB gain for both short exports.
// writeInt16LE rejects any sample that would clip. The master is unchanged.
export function excerpts(raw) {
  return Buffer.concat(
    edits.map(([a, b]) => {
      const length = (b - a) * 800;
      const section = Buffer.from(raw.subarray(a * 3200, b * 3200));
      assert.equal(section.length, length * 4);
      for (let i = 0; i < length; i++) {
        const gain = 2 * Math.min(1, i / 480, (length - i - 1) / 480);
        for (const channel of [0, 2]) {
          const p = 4 * i + channel;
          section.writeInt16LE(Math.round(section.readInt16LE(p) * gain), p);
        }
      }
      return section;
    }),
  );
}

function edit() {
  const run = JSON.parse(readFileSync(join(folder, 'evidence/night.json')));
  const raw = readFileSync(audioPath);
  assert.equal(raw.length, run.count * 3200);
  assert.equal(run.config.clock, 'late_night');
  assert.equal(run.requests.length, 4);
  assert.equal(count, 2700);
  assert.equal(edits.at(-1)[1], run.count);
  const sequence = sourceFrames();
  assert(sequence.every((n, i) => !i || n > sequence[i - 1]));
  for (const mark of [0, run.beside, run.pass, run.first, run.last]) {
    assert(sequence.includes(mark));
    console.log(
      mark,
      'original',
      (mark / 60).toFixed(3),
      'share',
      (sequence.indexOf(mark) / 60).toFixed(3),
    );
  }
  const pcm = excerpts(raw);
  const select = edits.map(([a, b]) => 'between(n,' + a + ',' + (b - 1) + ')').join('+');
  const offsets = edits.map(([a]) => sequence.indexOf(a) / 60).join(',');
  const filters = [
    "[0:v]select='" + select + "',setpts=N/(60*TB),split=2[wide][small]",
    "[small]select='not(mod(n,2))',setpts=N/(30*TB),scale=1280:720:flags=lanczos,setsar=1[mobile]",
  ].join(';');
  const output = (phone) => [
    '-map',
    phone ? '[mobile]' : '[wide]',
    '-map',
    '1:a:0',
    '-c:v',
    'libx264',
    '-threads:v',
    '6',
    '-preset',
    'slow',
    '-refs',
    '4',
    '-profile:v',
    'high',
    '-level:v',
    phone ? '3.1' : '4.2',
    '-pix_fmt',
    'yuv420p',
    '-r',
    phone ? '30' : '60',
    '-g',
    phone ? '60' : '120',
    '-force_key_frames',
    offsets,
    '-crf',
    phone ? '19' : '17',
    '-maxrate',
    phone ? '3000k' : '16500k',
    '-bufsize',
    phone ? '4200k' : '24500k',
    '-colorspace',
    'bt709',
    '-color_trc',
    'bt709',
    '-color_primaries',
    'bt709',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-metadata',
    'title=Redline Fare · Nordschleife S1 · 심야 추격전',
    '-metadata:s:a:0',
    'handler_name=Game audio',
    '-movie_timescale',
    '60000',
    '-video_track_timescale',
    '60000',
    '-movflags',
    '+faststart',
    movie(phone ? 'Mobile' : 'Share'),
  ];
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'warning',
      '-y',
      '-threads',
      '6',
      '-i',
      movie('Full'),
      '-f',
      's16le',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-i',
      'pipe:0',
      '-filter_complex_threads',
      '4',
      '-filter_complex',
      filters,
      ...output(false),
      ...output(true),
    ],
    { input: pcm, stdio: ['pipe', 'inherit', 'inherit'] },
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) edit();
