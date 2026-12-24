// Decode each final MP4, including the smaller delivery file. The reference
// for the pictures is the original take, for sound the game's stereo output.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  openSync,
  closeSync,
  readSync,
  readFileSync,
  writeFileSync,
  statSync,
} from 'node:fs';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { audioPath, count, edits, excerpts, folder, movie, sourceFrames } from './duel-cut.mjs';

const site = JSON.parse(readFileSync(join(folder, 'candidate.json')));
const run = JSON.parse(readFileSync(join(folder, 'evidence/night.json')));
assert.equal(run.receipt.zip, site.zip);
const pcm = readFileSync(audioPath);
assert.equal(pcm.length, run.count * 3200);
const short = excerpts(pcm);
const sequence = sourceFrames();
const sha = (v) => createHash('sha256').update(v).digest('hex');
async function identify(file) {
  const h = createHash('sha256');
  for await (const part of createReadStream(file)) h.update(part);
  return h.digest('hex');
}
function probe(file, frames, rate) {
  const header = Buffer.alloc(256);
  const fd = openSync(file, 'r');
  try {
    readSync(fd, header);
  } finally {
    closeSync(fd);
  }
  assert(header.indexOf('moov') > 0 && header.indexOf('mdat') < 0);
  const { streams, packets } = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_name,pix_fmt,color_space,width,height,avg_frame_rate,time_base,duration_ts,start_time,channels,sample_rate,profile,level,nb_frames:packet=stream_index,pts,duration',
        '-of',
        'json',
        file,
      ],
      { maxBuffer: 12 * 1024 ** 2 },
    ),
  );
  assert.equal(streams.length, 2);
  const [v, a] = streams;
  assert.deepEqual(
    [v.codec_name, v.pix_fmt, v.color_space, v.avg_frame_rate, +v.nb_frames, +v.start_time],
    ['h264', 'yuv420p', 'bt709', rate + '/1', frames, 0],
  );
  assert.deepEqual([v.width, v.height], rate === 60 ? [1920, 1080] : [1280, 720]);
  assert.deepEqual(
    [a.codec_name, a.channels, +a.sample_rate, +a.start_time, a.time_base],
    ['aac', 2, 48000, 0, '1/48000'],
  );
  const ticks = Number(v.time_base.split('/')[1]) / rate;
  assert.equal(v.duration_ts, ticks * frames);
  const samples = (48000 / rate) * frames;
  assert(
    Math.abs(a.duration_ts - samples) <= 24,
    'Track length ' + a.duration_ts + ' vs ' + samples,
  );
  function stamps(channel, first, step, expected) {
    const list = packets.filter((p) => p.stream_index === channel).sort((p, q) => p.pts - q.pts);
    assert.equal(list.length, expected);
    for (const [i, p] of list.entries()) {
      assert.equal(p.pts, first + i * step);
      if (i < list.length - 1 || !channel) assert.equal(p.duration, step);
    }
    return {
      count: list.length,
      first,
      step,
      last: list.at(-1).pts,
      hash: sha(JSON.stringify(list)),
    };
  }
  return {
    v,
    a,
    video: stamps(0, 0, ticks, frames),
    audio: stamps(1, -1024, 1024, Math.ceil(samples / 1024) + 1),
  };
}
function decode(file, flags, maxBuffer) {
  return execFileSync(
    'ffmpeg',
    ['-v', 'error', '-xerror', '-threads', '5', '-i', file, ...flags, '-'],
    { maxBuffer },
  );
}
function compareSound(file, original) {
  const raw = decode(
    file,
    ['-vn', '-ac', '2', '-ar', '48000', '-f', 's16le'],
    original.length + 8192,
  );
  assert(Math.abs(original.length - raw.length) <= 4096);
  let xx = 0,
    xy = 0,
    yy = 0,
    peak = 0;
  const n = Math.min(raw.length, original.length) / 2;
  const rms = [];
  let chunk = 0;
  for (let i = 0; i < n; i++) {
    const x = original.readInt16LE(2 * i) / 32768,
      y = raw.readInt16LE(2 * i) / 32768;
    xx += x * x;
    yy += y * y;
    xy += x * y;
    peak = Math.max(peak, Math.abs(y));
    chunk += y * y;
    if (i % 9600 === 9599) {
      rms.push(Math.round(1e6 * Math.sqrt(chunk / 9600)));
      chunk = 0;
    }
  }
  return {
    correlation: xy / Math.sqrt(xx * yy),
    peak,
    db: 10 * Math.log10(yy / n),
    rms,
    pcmHash: sha(original),
    decoded: raw.length / 4,
  };
}

const pixels = 160 * 90;
let original;
function pictures(file, kind, frames) {
  const plane = decode(
    file,
    [
      '-an',
      '-vf',
      'scale=160:90:flags=area,format=yuv420p,extractplanes=y',
      '-fps_mode',
      'passthrough',
      '-f',
      'rawvideo',
    ],
    pixels * (frames + 2),
  );
  assert.equal(plane.length, frames * pixels);
  const full = kind === 'Full';
  if (full) original = plane;
  const differences = [];
  let repeats = 0;
  for (let i = 0; i < frames; i++) {
    const source = full ? i : sequence[kind === 'Mobile' ? 2 * i : i];
    const offset = i * pixels;
    if (
      i > 0 &&
      source < run.last &&
      plane.subarray(offset, offset + pixels).equals(plane.subarray(offset - pixels, offset))
    )
      repeats++;
    if (full) continue;
    let error = 0;
    for (let p = 0; p < pixels; p++)
      error += Math.abs(plane[offset + p] - original[source * pixels + p]);
    differences.push(Math.round((error / pixels) * 1000));
  }
  return { repeats, hash: sha(plane), errors: differences };
}

// A real Chrome media element, using local MP4s and a phone-sized touch
// viewport for the mobile file. Seek the side-by-side, pass and finish.
async function playback(browser, file, kind, duration) {
  const phone = kind === 'Mobile';
  const viewport = phone ? { width: 844, height: 390 } : { width: 1280, height: 720 };
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.document.querySelector('video')?.readyState >= 2);
    const marks = [0, run.beside, run.pass, run.first, run.last].map(
      (i) => (kind === 'Full' ? i : sequence.indexOf(i)) / 60,
    );
    const viewed = await page.evaluate(async (marks) => {
      const v = globalThis.document.querySelector('video');
      v.muted = true;
      v.playsInline = true;
      v.pause();
      const positions = [];
      const frame = () =>
        new Promise((resolve) => v.requestVideoFrameCallback((_, meta) => resolve(meta.mediaTime)));
      for (const t of marks) {
        const seeked = new Promise((resolve) =>
          v.addEventListener('seeked', resolve, { once: true }),
        );
        v.currentTime = t + 0.015;
        await seeked;
        await v.play();
        const first = await frame();
        const last = await frame();
        v.pause();
        positions.push([t, first, last]);
      }
      const ending = new Promise((resolve) =>
        v.addEventListener('ended', () => resolve(true), { once: true }),
      );
      await v.play();
      await ending;
      return {
        positions,
        width: v.videoWidth,
        height: v.videoHeight,
        duration: v.duration,
        ended: v.ended,
        error: v.error?.code ?? 0,
      };
    }, marks);
    assert(!viewed.error && viewed.ended && Math.abs(viewed.duration - duration) < 0.002);
    assert.deepEqual(errors, []);
    return { viewport, ...viewed };
  } finally {
    await page.close();
  }
}

const result = { revision: site.revision, site, edits, count, media: {} };
const checksums = [];
const browser = await chromium.launch({ channel: 'chrome' });
try {
  assert.equal(browser.version(), run.browser);
  for (const kind of ['Full', 'Share', 'Mobile']) {
    const file = movie(kind),
      full = kind === 'Full',
      phone = kind === 'Mobile';
    const frames = full ? run.count : phone ? count / 2 : count;
    const rate = phone ? 30 : 60;
    const bytes = statSync(file).size;
    const details = probe(file, frames, rate);
    const audio = compareSound(file, full ? pcm : short);
    const video = pictures(file, kind, frames);
    const hash = await identify(file);
    console.log(
      kind,
      bytes,
      frames,
      details.a.duration_ts,
      audio.correlation,
      audio.peak,
      audio.db,
      video.repeats,
      Math.max(0, ...video.errors) / 1000,
    );
    const screen = await playback(browser, file, kind, frames / rate);
    console.log(screen.positions);
    checksums.push(hash + '  ' + file.split('/').at(-1));
    result.media[kind] = { bytes, frames, rate, hash, details, audio, video, screen };
  }
} finally {
  await browser.close();
}
writeFileSync(join(folder, 'SHA256SUMS'), checksums.join('\n') + '\n');
writeFileSync(join(folder, 'evidence/media.json'), JSON.stringify(result));
