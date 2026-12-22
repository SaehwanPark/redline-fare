import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { file, sha } from './art-camera-views.mjs';
import { frame } from './art-sheets.mjs';
import { motionPixels, similarity } from './art-reel-pixels.mjs';
import { sound } from './art-reel-sound.mjs';

async function identify(path) {
  const h = createHash('sha256');
  for await (const part of createReadStream(path)) h.update(part);
  return { size: statSync(path).size, sha: h.digest('hex') };
}

export function continuity(packets, start, duration, count) {
  assert.equal(packets.length, count);
  const ordered = packets.slice().sort((a, b) => a.pts - b.pts);
  for (const [i, p] of ordered.entries()) {
    assert.equal(p.pts, start + i * duration);
    assert.equal(p.duration, duration);
  }
  return { start, duration, count, sha: sha(JSON.stringify(packets)) };
}

export function timing(path, stream, frames) {
  const audio = stream[0] === 'a';
  const { packets } = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        stream,
        '-show_entries',
        'packet=pts,duration',
        '-of',
        'json',
        path,
      ],
      { encoding: 'utf8' },
    ),
  );
  return audio
    ? continuity(packets, -1024, 1024, Math.ceil((frames * 800) / 1024) + 1)
    : continuity(packets, 0, 1000, frames);
}

export function frameDigests(path, frames, filter = 'null') {
  const list = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-threads',
      '2',
      '-i',
      path,
      '-an',
      '-vf',
      filter,
      '-pix_fmt',
      'rgb24',
      '-fps_mode',
      'passthrough',
      '-f',
      'framehash',
      '-hash',
      'sha256',
      '-',
    ],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .filter((line) => !line.startsWith('#'));
  assert.equal(list.length, frames);
  return list.map((line, i) => {
    const cols = line.split(',').map((s) => s.trim());
    assert.deepEqual(cols.slice(0, 5).map(Number), [0, i, i, 1, 1280 * 720 * 3]);
    assert.match(cols[5], /^[0-9a-f]{64}$/);
    return cols[5];
  });
}

async function check(dir) {
  const master = join(dir, 'master.mov');
  const video = join(dir, 'drive.mp4');
  const scan = join(dir, 'scan.json.gz');
  const row = JSON.parse(gunzipSync(readFileSync(scan)));
  const { frames } = row;
  assert.equal(row.hashes.length, frames);
  assert.deepEqual(row.errors, []);
  const stamps = [
    timing(master, 'v:0', frames),
    timing(video, 'v:0', frames),
    timing(video, 'a:0', frames),
  ];
  const rgb = frameDigests(master, frames);
  for (let i = 0; i < frames; i++) {
    if (i % 120 && i !== row.index && i !== frames - 1) continue;
    const png = join(dir, i + '.png');
    assert.equal(file(png), row.hashes[i]);
    assert.equal(sha(frame(png, 'null')), rgb[i]);
  }
  const mix = sound(dir, video, row);
  const motion = motionPixels(master, frames);
  const ssim = similarity(master, video, frames);
  const report = {
    scan: file(scan),
    master: await identify(master),
    video: await identify(video),
    stamps,
    rgb,
    mix,
    motion,
    ssim,
  };
  const offsets = mix.offsets.map((w) => w.lag);
  console.log(
    dir,
    new Set(rgb).size,
    Math.min(...ssim),
    mix.padding,
    mix.db.toFixed(1),
    ...new Set(offsets),
  );
  writeFileSync(join(dir, 'report.json.gz'), gzipSync(JSON.stringify(report)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert(process.argv.length > 2);
  for (const dir of process.argv.slice(2)) await check(dir);
}
