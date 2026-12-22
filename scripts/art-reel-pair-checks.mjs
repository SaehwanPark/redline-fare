import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { file } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';
import { timing } from './art-motion-frames.mjs';
import { audioHash, folder, half, hash, maxReviewBytes, verifyStreams } from './art-reel-pair.mjs';
import { similarity } from './art-reel-pixels.mjs';
import { scenes } from './art-reel-scenes.mjs';

const [root, probe] = argv.slice(2);
assert(argv.length <= 4);
if (probe) assert(root && Object.hasOwn(scenes, probe));
const dest = 'docs/metrics/1.39.0-motion';
const path = join(dest, 'pairs.json.gz');
const archived = root ? {} : packed(path);
assert.deepEqual(Object.keys(scenes), Object.keys(timing));

// Read the decoded clock and captions, independently of the display list.
// Ignore small codec residuals in high-contrast glyphs.
function changes(video, count, x, y, w, h) {
  const size = w * h;
  const plane = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-threads',
      '2',
      '-i',
      video,
      '-an',
      '-vf',
      `crop=${w}:${h}:${x}:${y},extractplanes=y`,
      '-fps_mode',
      'passthrough',
      '-f',
      'rawvideo',
      '-',
    ],
    { maxBuffer: size * (count + 1) },
  );
  assert.equal(plane.length, size * count);
  const pixels = [];
  for (let f = 1; f < count; f++) {
    let changed = 0;
    for (let p = f * size; p < (f + 1) * size; p++) {
      if (Math.abs(plane[p] - plane[p - size]) > 96) changed++;
    }
    pixels.push(changed);
  }
  return pixels;
}

async function panel(id, video, frames, i, version) {
  const reportPath = probe
    ? join(root, 'final', version, 'webgpu', id, 'report.json.gz')
    : join(dest, version, 'webgpu', id + '-report.json.gz');
  const report = packed(reportPath);
  const view = {
    version,
    master: report.master.sha,
    video: report.video.sha,
    aac: audioHash(video, 1 - i),
  };
  if (root) {
    const dir = join(root, 'final', version, 'webgpu', id);
    const master = join(dir, 'master.mov');
    const source = join(dir, 'drive.mp4');
    assert.equal(view.master, await hash(master));
    assert.equal(view.video, file(source));
    assert.equal(view.aac, audioHash(source, 0));
    view.ssim = similarity(master, video, frames, half, 'crop=640:360:' + i * 640 + ':112');
  } else view.ssim = archived[id].views[i].ssim;
  assert.equal(view.ssim.length, frames);
  assert(
    view.ssim.every((x) => x >= 0.95 && x <= 1),
    id + ' ' + version + ' min SSIM ' + Math.min(...view.ssim),
  );
  return view;
}

const checks = {};
for (const [id, scene] of Object.entries(scenes)) {
  if (probe && id !== probe) continue;
  const video = join(folder, id + '-60.mp4');
  const frames = timing[id][1];
  const size = statSync(video).size;
  assert(size > 0 && size < maxReviewBytes);
  const stamps = verifyStreams(video, frames);
  const clock = changes(video, frames, 1072, 8, 204, 56);
  assert(Math.min(...clock) > 20, id + ' stalled clock');
  const captions = changes(video, frames, 12, 480, 1028, 36);
  const cues = [0];
  for (const [i, n] of captions.entries()) if (n >= 100) cues.push(i + 1);
  assert.deepEqual(
    cues,
    scene.cues.map(([f]) => f),
    id + ' caption timing',
  );
  const views = [];
  for (const [i, v] of ['1.26.0', '1.39.0'].entries())
    views.push(await panel(id, video, frames, i, v));
  checks[id] = { bytes: size, sha: file(video), frames, stamps, clock, captions, views };
  if (!root) assert.deepEqual(checks[id], archived[id]);
  console.log(id, frames, size, Math.min(...clock), ...views.map((v) => Math.min(...v.ssim)));
}
if (!root) assert.deepEqual(archived, checks);
else if (!probe) save(path, checks);
