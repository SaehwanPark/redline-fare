import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { packed } from './art-water-strikes.mjs';
import { file } from './art-camera-views.mjs';
import { timing } from './art-reel-media.mjs';
import { slate } from './art-reel-slate.mjs';
import { scenes } from './art-reel-scenes.mjs';

const versions = ['1.26.0', '1.39.0'];
// At 60 fps the fast forest and grass pass the lens in a few frames.
// These review files are separate from the downloadable game.
export const maxReviewBytes = 25_000_000;
export const folder = 'docs/images/art/1.39.0';
const tags = ['-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709'];
const convert = 'out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1';
export const half = 'scale=640:360:flags=lanczos:' + convert;
const filter = [
  '[0:v]' + half + '[l]',
  '[1:v]' + half + '[r]',
  '[l][r]hstack=inputs=2[middle]',
  '[2:v]scale=1280:168:' + convert + ',split[b][e]',
  '[b]crop=1280:112:0:0[head]',
  '[e]crop=1280:56:0:112[foot]',
  '[head][middle][foot]vstack=inputs=3[out]',
].join(';');

export async function hash(path) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest('hex');
}

export function audioHash(path, track) {
  const result = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      path,
      '-map',
      '0:a:' + track,
      '-c',
      'copy',
      '-f',
      'hash',
      '-hash',
      'sha256',
      '-',
    ],
    { encoding: 'utf8' },
  ).trim();
  assert.match(result, /^SHA256=[0-9a-f]{64}$/);
  return result.slice(7);
}

export function verifyStreams(out, frames) {
  const { streams } = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', out], {
      encoding: 'utf8',
    }),
  );
  assert.equal(streams.length, 3);
  const [v, ...sound] = streams;
  assert.deepEqual(
    [
      v.codec_name,
      v.pix_fmt,
      v.width,
      v.height,
      v.avg_frame_rate,
      v.time_base,
      +v.nb_frames,
      v.duration_ts,
      v.color_space,
    ],
    ['h264', 'yuv420p', 1280, 528, '60/1', '1/60000', frames, frames * 1000, 'bt709'],
  );
  assert.equal(+v.start_time, 0);
  const stamps = [timing(out, 'v:0', frames)];
  for (const [i, a] of sound.entries()) {
    assert.deepEqual(
      [a.codec_name, a.channels, +a.sample_rate, a.duration_ts, a.time_base, a.disposition.default],
      ['aac', 2, 48000, frames * 800, '1/48000', i ? 0 : 1],
    );
    assert.equal(a.tags.handler_name, 'Redline Fare ' + versions[1 - i]);
    assert.equal(+a.start_time, 0);
    stamps.push(timing(out, 'a:' + i, frames));
  }
  return stamps;
}

export async function pair(browser, root, id, out) {
  const dirs = versions.map((v) => join(root, 'final', v, 'webgpu', id));
  const takes = dirs.map((dir) => packed(join(dir, 'scan.json.gz')));
  const masters = dirs.map((dir) => join(dir, 'master.mov'));
  const videos = dirs.map((dir) => join(dir, 'drive.mp4'));
  for (const [i, dir] of dirs.entries()) {
    const report = packed(join(dir, 'report.json.gz'));
    assert.equal(report.scan, file(dir, 'scan.json.gz'));
    assert.equal(report.master.sha, await hash(masters[i]));
    assert.equal(report.video.sha, file(videos[i]));
    assert.equal(takes[i].id, id);
    assert.equal(takes[i].frames, takes[0].frames);
    assert.equal(takes[i].backend, 'webgpu');
  }
  const panel = await slate(browser, id, takes);
  const { frames } = takes[0];
  try {
    const cmd = spawn(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-nostdin',
        '-n',
        '-filter_complex_threads',
        '2',
        ...masters.flatMap((path) => ['-threads', '2', '-i', path]),
        '-f',
        'image2pipe',
        '-framerate',
        '60',
        '-c:v',
        'png',
        '-threads',
        '2',
        '-i',
        'pipe:0',
        '-i',
        videos[1],
        '-i',
        videos[0],
        '-filter_complex',
        filter,
        '-map',
        '[out]',
        '-map',
        '3:a:0',
        '-map',
        '4:a:0',
        '-c:a',
        'copy',
        '-disposition:a:0',
        'default',
        '-disposition:a:1',
        '0',
        '-metadata:s:a:0',
        'handler_name=Redline Fare 1.39.0',
        '-metadata:s:a:1',
        'handler_name=Redline Fare 1.26.0',
        '-c:v',
        'libx264',
        '-threads',
        '5',
        ...(id === 'merge' || id === 'old-city'
          ? [
              '-preset',
              'medium',
              '-crf',
              '17',
              '-maxrate',
              '4800k',
              '-bufsize',
              '4800k',
              '-g',
              '60',
            ]
          : [
              '-preset',
              'slow',
              '-tune',
              'ssim',
              '-crf',
              '16',
              '-maxrate',
              '12000k',
              '-bufsize',
              '12000k',
              '-g',
              '180',
            ]),
        '-video_track_timescale',
        '60000',
        '-movflags',
        '+faststart',
        ...tags,
        '-metadata',
        'title=Redline Fare · ' + scenes[id].title,
        out,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    );
    const ended = once(cmd, 'close');
    let error;
    cmd.stdin.on('error', (err) => {
      error = err;
    });
    try {
      for (let f = 0; f < frames; f++) {
        const strip = await panel.strip(f);
        if (error) throw error;
        if (!cmd.stdin.write(strip)) await once(cmd.stdin, 'drain');
      }
    } finally {
      cmd.stdin.end();
    }
    const [code] = await ended;
    if (error) throw error;
    assert.equal(code, 0);
  } finally {
    await panel.close();
  }
  verifyStreams(out, frames);
  for (const [i, path] of videos.entries()) assert.equal(audioHash(path, 0), audioHash(out, 1 - i));
  const bytes = statSync(out).size;
  console.log(out, frames, bytes, file(out));
  assert(bytes > 0 && bytes < maxReviewBytes);
}

if (argv[1] && import.meta.url === pathToFileURL(argv[1]).href) {
  const [root, ...selected] = argv.slice(2);
  assert(root);
  mkdirSync(folder, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const id of selected.length ? selected : Object.keys(scenes)) {
      assert(Object.hasOwn(scenes, id));
      await pair(browser, root, id, join(folder, id + '-60.mp4'));
    }
  } finally {
    await browser.close();
  }
}
