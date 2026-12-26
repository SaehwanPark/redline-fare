import { graphicsError } from './graphics-errors';
import { wallStills } from '../art/wall-stills';
import { paceStills } from '../art/pace-stills';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { build, preview } from 'vite';
import { clips, segment, type PaceClip } from './pace-driver';

const outDir = mkdtempSync(join(tmpdir(), 'drive-pace-'));
const wall = process.argv.includes('--walls');
const stills = wall || process.argv.includes('--stills');
const dir =
  process.env.DRIVE_VIEWS_DIR ?? (stills ? 'artifacts/art/pace' : 'artifacts/browser/pace');
const viewport = { width: 1280, height: 720 };
mkdirSync(dir, { recursive: true });

async function capture(browser: Browser, base: string, clip: PaceClip) {
  const path = join(dir, clip);
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  await page.goto(base + '?pace=' + clip);
  await page
    .waitForFunction(() => typeof window.capturePace === 'function', undefined, {
      timeout: 15000,
    })
    .catch((e) => {
      throw Error(errors.join('\n') || e.message);
    });
  const { frames: total, speed } = segment(clip);
  const proc = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-y',
      '-framerate',
      '60',
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      '-i',
      'pipe:0',
      '-an',
      '-filter:v',
      'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
      '-c:v',
      'libx264',
      '-crf',
      '16',
      '-threads',
      '3',
      '-preset',
      'medium',
      '-movflags',
      '+faststart',
      '-colorspace',
      'bt709',
      '-color_trc',
      'bt709',
      '-color_primaries',
      'bt709',
      '-metadata',
      'title=Drive, Let\'s Drive! · ' + clip,
      '-metadata',
      'comment=Map data © OpenStreetMap contributors, ODbL 1.0 · https://www.openstreetmap.org/copyright',
      path + '.mp4',
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const encoded = once(proc, 'close');
  const rows: Omit<ReturnType<Window['capturePace']>, 'image'>[] = [];
  try {
    for (let i = 0; i < total; i++) {
      const { image, ...row } = await page.evaluate(() => window.capturePace());
      assert.equal(row.scale, 1);
      assert(row.calls > 0 && row.calls <= 100);
      assert(row.backend === 'WebGPU');
      if (i > 0) assert.equal(row.tick, rows[i - 1]!.tick + 2);
      const data = Buffer.from(image, 'base64');
      assert(data.length > 25000, 'Missing rendered frame');
      if (i === 0 || i === total / 2 - 1 || i === total - 1)
        writeFileSync(path + '-' + i + '.png', data);
      if (!proc.stdin.write(data)) await once(proc.stdin, 'drain');
      rows.push(row);
    }
  } finally {
    proc.stdin.end();
    await page.close();
  }
  assert.equal((await encoded)[0], 0);
  assert.deepEqual(errors, []);
  const stream = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=width,height,nb_frames,r_frame_rate',
        '-of',
        'json',
        path + '.mp4',
      ],
      { encoding: 'utf8' },
    ),
  ).streams;
  assert.deepEqual(stream, [{ ...viewport, nb_frames: String(total), r_frame_rate: '60/1' }]);
  const travel = rows.at(-1)!.travel - rows[0]!.travel;
  assert(Math.abs(travel - ((speed / 3.6) * (total - 1)) / 60) < 0.25);
  const summary = {
    clip,
    speed,
    frames: total,
    travel,
    peak: Math.max(...rows.map((x) => x.calls)),
    maxError: Math.max(...rows.map((x) => Math.abs(x.kmh - speed))),
    maxOffset: Math.max(...rows.map((x) => Math.abs(x.lateral))),
  };
  console.log(summary);
  writeFileSync(
    path + '.json',
    JSON.stringify({ summary, chrome: browser.version(), viewport, rows }, null, 2) + '\n',
  );
}

try {
  if (!stills) for (const tool of ['ffmpeg', 'ffprobe']) execFileSync(tool, ['-version']);
  await build({
    build: { outDir },
    plugins: [
      {
        name: 'drive-pace',
        transformIndexHtml: {
          order: 'pre',
          handler: (html) =>
            html.replace(
              '/src/main.ts',
              wall ? '/dev/art/wall-scene.ts' : '/dev/browser/pace-scene.ts',
            ),
        },
      },
    ],
  });
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const base = server.resolvedUrls?.local[0];
    assert(base);
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      if (wall) await wallStills(browser, base, dir);
      else if (stills) await paceStills(browser, base, dir);
      else for (const clip of clips) await capture(browser, base, clip);
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
