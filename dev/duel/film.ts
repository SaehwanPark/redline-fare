import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import type { Page } from 'playwright';

// Use the Chrome compositor so that DOM instruments and the canvas come
// from the same frame. The encoder consumes a pipe, not a directory of stills.
export async function film(page: Page, path: string) {
  const cdp = await page.context().newCDPSession(page);
  const enc = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      '60',
      '-vcodec',
      'mjpeg',
      '-i',
      'pipe:0',
      '-an',
      '-vf',
      'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:v',
      'libx264',
      '-crf',
      '15',
      '-preset',
      'fast',
      '-threads',
      '6',
      '-movflags',
      '+faststart',
      path,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const done = once(enc, 'close');
  return {
    async take() {
      const { data } = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 96,
        fromSurface: true,
        optimizeForSpeed: true,
      });
      const jpg = Buffer.from(data, 'base64');
      if (!enc.stdin.write(jpg)) await once(enc.stdin, 'drain');
      return jpg;
    },
    async finish() {
      enc.stdin.end();
      const [code] = await done;
      await cdp.detach();
      assert.equal(code, 0);
    },
  };
}

export function packageSound(name: string, ranges: [number, number][]) {
  const filters = ranges.map(
    ([a, b], i) =>
      '[1:a]atrim=start_sample=' +
      a * 800 +
      ':end_sample=' +
      b * 800 +
      ',asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=' +
      ((b - a) / 60 - 0.01) +
      ':d=0.01[a' +
      i +
      ']',
  );
  const join =
    ranges.map((_, i) => '[a' + i + ']').join('') + 'concat=n=' + ranges.length + ':v=0:a=1[out]';
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    name + '-video.mp4',
    '-f',
    's16le',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-i',
    name + '.pcm',
    '-filter_complex',
    [...filters, join].join(';'),
    '-map',
    '0:v',
    '-map',
    '[out]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '256k',
    '-movflags',
    '+faststart',
    name + '.mp4',
  ]);
}
