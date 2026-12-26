import { graphicsError } from '../browser/graphics-errors';
import { chromium, type Browser } from 'playwright';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withPreview } from './preview';
import type {} from './film-probe';
import type { VehicleId } from '../../src/shared/presets';
import { courses, type CourseId } from '../../src/shared/circuit/setup';
import type { TimeOfDay } from '../../src/shared/phase2-types';
import { sourceRevision } from '../headless/revision';
import { version } from '../../package.json';

const shots: readonly [CourseId, VehicleId, TimeOfDay, number, number, boolean, boolean, number][] =
  [
    ['gp', 'fr_coupe', 'morning_rush', 4980, 5, false, true, 1],
    ['north', 'rr_classic', 'midday', 11946, 7, false, true, 1],
    ['south', 'awd_hatch', 'evening_rush', 5365, 5, false, false, 1],
    ['gp', 'awd_rally', 'midday', 4345, 5, true, true, 1],
    ['north', 'fr_grand', 'late_night', 15120, 5, false, true, 1],
    ['south', 'ff_exec', 'morning_rush', 6145, 4, false, true, 1],
    ['north', 'rr_targa', 'evening_rush', 19100, 5, true, false, 1],
    ['gp', 'ff_compact', 'midday', 36, 6, false, true, 2],
  ];
const quick = process.argv.includes('--quick');
const fullHD = process.argv.includes('--1080p');
const dir = 'artifacts/browser/circuit-film' + (quick ? '-preview' : '');
const scratch = mkdtempSync(join(tmpdir(), 'drive-takes-'));
const viewport = fullHD ? { width: 1920, height: 1080 } : { width: 1600, height: 900 };
mkdirSync(dir, { recursive: true });
const path = join(dir, 'drive-lets-drive-' + version + (fullHD ? '-1080p' : ''));

async function shoot(browser: Browser, url: string, i: number) {
  const [track, car, time, s, seconds, hood, guide, lap] = shots[i]!;
  const count = quick ? 24 : seconds * 60;
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (graphicsError.test(m.text())) errors.push(m.text());
  });
  await page.goto(url);
  await page.click('.title-track');
  await page
    .locator('.ct-routes button')
    .nth(courses.findIndex((c) => c.id === track))
    .click();
  await page.locator('.ct-selects select').first().selectOption(car);
  await page.locator('.ct-selects select').last().selectOption(time);
  if (!guide) await page.locator('.ct-driver-options input').last().uncheck();
  await page.click('.ct-go');
  await page.waitForSelector('.ct-live');
  if (hood) await page.keyboard.press('v');
  await page.mouse.move(0, 0);
  const start = await page.evaluate(
    ({ s, lap, count }) => window.circuitFootage.prepare(lap, s, count),
    { s, lap, count },
  );
  assert.equal(start.car, car);
  assert.equal(start.lap, lap);
  assert(start.s >= s && start.s - s < (lap === 2 ? 145 : 75));
  const encoder = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-loglevel',
      'error',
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
      'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      join(scratch, i + '.mp4'),
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const finished = once(encoder, 'close');
  const rows = [];
  try {
    for (let n = 0; n < count; n++) {
      const item = await page.evaluate(() => window.circuitFootage.next());
      assert.equal(item.tick, start.tick + 2 * n + 2);
      assert(item.calls > 0 && item.calls <= 100 && item.scale === 1);
      rows.push(item);
      const image = await page.screenshot({ type: 'jpeg', quality: 95 });
      assert(image.length > 25000);
      if (!encoder.stdin.write(image)) await once(encoder.stdin, 'drain');
      if (n === 0 || n === Math.floor(count / 2))
        writeFileSync(join(dir, i + '-' + n + '.jpg'), image);
    }
  } finally {
    encoder.stdin.end();
  }
  assert.equal((await finished)[0], 0);
  const bytes = Buffer.from(
    await page.evaluate(() => window.circuitFootage.soundtrack()),
    'base64',
  );
  assert.equal(bytes.length, count * 800 * 8);
  appendFileSync(join(scratch, 'drive.f32'), bytes);
  assert.deepEqual(errors, []);
  console.log(track, car, Math.round(start.s), Math.round(rows.at(-1)!.s), count + ' frames');
  await page.close();
  return { track, car, time, hood, guide, start, rows };
}
try {
  for (const tool of ['ffmpeg', 'ffprobe']) execFileSync(tool, ['-version']);
  await withPreview(async (url) => {
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      const takes = [];
      for (let i = 0; i < shots.length; i++) takes.push(await shoot(browser, url, i));
      writeFileSync(
        join(scratch, 'cuts.txt'),
        shots.map((_, i) => 'file ' + i + '.mp4').join('\n'),
      );
      execFileSync('ffmpeg', [
        '-nostdin',
        '-y',
        '-loglevel',
        'error',
        '-f',
        'concat',
        '-i',
        join(scratch, 'cuts.txt'),
        '-f',
        'f32le',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-i',
        join(scratch, 'drive.f32'),
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        path + '.mp4',
      ]);
      const streams = JSON.parse(
        execFileSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'stream=width,height,nb_frames,r_frame_rate,channels,duration',
            '-of',
            'json',
            path + '.mp4',
          ],
          { encoding: 'utf8' },
        ),
      ).streams;
      assert.equal(streams[0].width, viewport.width);
      assert.equal(streams[0].height, viewport.height);
      assert.equal(streams[0].r_frame_rate, '60/1');
      assert.equal(
        Number(streams[0].nb_frames),
        takes.reduce((sum, t) => sum + t.rows.length, 0),
      );
      assert.equal(streams[1].channels, 2);
      assert(Math.abs(streams[0].duration - streams[1].duration) < 0.03);
      writeFileSync(
        path + '.json',
        JSON.stringify({
          version,
          revision: sourceRevision(),
          chrome: browser.version(),
          streams,
          takes,
        }),
      );
      console.log(path + '.mp4', streams);
    } finally {
      await browser.close();
    }
  }, true);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
