import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { build, preview } from 'vite';

async function check(browser: Browser, url: string) {
  const page = await browser.newPage();
  const errors: string[] = [];
  const radio: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (r.url().endsWith('.ogg')) radio.push(r.url());
  });
  await page.goto(url);
  const button = page.getByRole('button', { name: 'Start' });
  await button.waitFor({ timeout: 12000 });
  assert.equal(radio.length, 0);
  await button.click();
  const read = async (delay: number, duration = 0.24) => {
    await page.waitForTimeout(delay);
    return page.evaluate((seconds) => window.measureStreetAudio.read(seconds), duration);
  };
  const road = await read(690);
  assert.equal(radio.length, 0, 'radio requested while its volume was zero');
  await page.evaluate(() => window.measureStreetAudio.setMix({ radio: 0.45 }));
  await page.waitForFunction(() => window.measureStreetAudio.read(0.01).playhead > 0.2);
  const busy = await read(410);
  await page.evaluate(() => window.measureStreetAudio.turn('left'));
  const left = await read(400, 0.43);
  await page.evaluate(() => window.measureStreetAudio.turn('right'));
  const right = await read(400, 0.43);
  await page.evaluate(() => window.measureStreetAudio.grip(0.93));
  const scrub = await read(460);
  await page.evaluate(() => window.measureStreetAudio.grip(1.21));
  const skid = await read(430);
  await page.evaluate(() => {
    window.measureStreetAudio.grip(0.55);
    window.measureStreetAudio.setMix({ drive: 0, traffic: 0, radio: 0 });
  });
  const zero = await read(590);
  await page.evaluate(() => window.measureStreetAudio.door());
  const latch = await read(455, 0.47);
  await page.evaluate(() => window.measureStreetAudio.settle());
  const fare = await read(583, 0.58);
  await page.evaluate(() => {
    const a = window.measureStreetAudio;
    a.setMix({ drive: 0.78, traffic: 0.65, radio: 0.45 });
    a.grip(1.22);
    a.crowded();
    a.turn('right');
  });
  const peak = await read(480, 0.5);
  await page.evaluate(() => window.measureStreetAudio.mute(true));
  const muted = await read(500);
  await page.evaluate(() => window.measureStreetAudio.mute(false));
  const unmuted = await read(490);
  await page.evaluate(() => window.measureStreetAudio.pause(true));
  const paused = await read(520);
  await page.evaluate(() => window.measureStreetAudio.pause(false));
  const back = await read(480);
  await page.evaluate(() => {
    window.measureStreetAudio.grip(0.1);
    window.measureStreetAudio.setMix({ drive: 0, traffic: 0 });
  });
  const music = await read(850);
  await page.evaluate(() => {
    window.measureStreetAudio.setMix({ traffic: 1, radio: 0 });
    window.measureStreetAudio.pass(-4);
  });
  const passingLeft = await read(1110);
  await page.evaluate(() => window.measureStreetAudio.pass(4));
  const passingRight = await read(540);
  await page.evaluate(() => window.measureStreetAudio.close());
  const readings = {
    road,
    busy,
    left,
    right,
    scrub,
    skid,
    zero,
    latch,
    fare,
    peak,
    muted,
    unmuted,
    paused,
    back,
    music,
    passingLeft,
    passingRight,
  };
  mkdirSync('artifacts/browser', { recursive: true });
  writeFileSync(
    'artifacts/browser/audio.json',
    JSON.stringify({ chrome: browser.version(), radio, readings }, null, 2) + '\n',
  );
  for (const [name, r] of Object.entries(readings))
    console.log(
      name,
      'L/R',
      r.left.rms.toFixed(4),
      r.right.rms.toFixed(4),
      'band',
      r.tire.rms.toFixed(4),
      'peak',
      Math.max(r.left.peak, r.right.peak).toFixed(3),
      'radio',
      r.playhead.toFixed(2),
      'voices',
      r.voices,
    );
  assert.deepEqual(errors, []);
  assert(radio.length > 0);
  assert(music.left.rms > 0.005 && music.right.rms > 0.005 && !music.paused);
  assert(passingLeft.left.rms > passingLeft.right.rms * 4 && passingLeft.left.rms > 0.01);
  assert(passingRight.right.rms > passingRight.left.rms * 4 && passingRight.right.rms > 0.01);
  assert(road.left.rms > 0.01 && road.paused && !busy.paused);
  assert(left.left.rms > left.right.rms * 1.25, 'left cue masked');
  assert(right.right.rms > right.left.rms * 1.25, 'right cue masked');
  assert(scrub.tire.rms > road.tire.rms * 1.35, 'scrub band masked');
  assert(skid.tire.rms > scrub.tire.rms * 1.4, 'skid band masked');
  assert(zero.left.peak < 0.0001 && latch.left.peak > 0.04 && fare.right.peak > 0.04);
  for (const r of [paused, muted])
    assert(r.left.peak < 0.0001 && r.right.peak < 0.0001 && r.paused);
  assert(
    unmuted.playhead > muted.playhead && back.playhead > paused.playhead && back.left.rms > 0.01,
  );
  for (const entry of Object.values(readings)) {
    assert.deepEqual(entry.nodes, { loop: 11, oscillator: 4, media: 1, spatial: 3 });
    assert(entry.left.peak < 1 && entry.right.peak < 1 && entry.voices <= 16);
  }
  await page.close();
}

const outDir = mkdtempSync(join(tmpdir(), 'redline-audio-'));
try {
  await build({
    build: { outDir },
    plugins: [
      {
        name: 'redline-audio',
        transformIndexHtml: {
          order: 'pre',
          handler: (html) => html.replace('/src/main.ts', '/dev/browser/audio-scene.ts'),
        },
      },
    ],
  });
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const url = server.resolvedUrls?.local[0];
    assert(url);
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      await check(browser, url);
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
