import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { clips } from './scenes';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 920 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  const url = pathToFileURL(resolve('dev/av/reader.html')).href;
  const video = page.locator('video');
  const audio = page.locator('audio');
  const buttons = page.locator('nav button');
  const play = page.locator('#toggle');
  let count = 0;
  await page.goto(url + '#south');
  assert.match((await video.getAttribute('src')) ?? '', /south\.mp4/);
  for (let i = 0; i < clips.length; i++) {
    await buttons.nth(i).click();
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll<HTMLMediaElement>('video,audio')).every(
        (m) => m.readyState >= 2 && m.duration === 4,
      ),
    );
    const src = await video.getAttribute('src');
    const c = clips.find((x) => src?.endsWith('/' + x.id + '.mp4'));
    assert(c);
    assert((await audio.getAttribute('src'))?.endsWith(c.id + '.wav'));
    for (const cue of (await page.locator('#marks button').all()).slice(1)) {
      const tick = Number((await cue.innerText()).split(' ').at(-1));
      await cue.click();
      await page.waitForFunction(() => !document.querySelector('video')!.seeking);
      const expected = Math.floor((tick - 1 - c.start) / 2);
      const [a, b] = await page.evaluate(
        () =>
          [
            document.querySelector('video')!.currentTime,
            document.querySelector('audio')!.currentTime,
          ] as const,
      );
      assert.equal(Math.floor(a * 60), expected);
      assert(Math.abs(a - b) < 1 / 48000);
      assert((await page.locator('output').innerText()).includes(String(tick)));
      count++;
    }
    if (c.id === 'south') {
      await page.locator('#marks button').nth(3).click();
      await page.waitForFunction(() => !document.querySelector('video')!.seeking);
      await page.screenshot({ path: 'artifacts/av/reader.jpg', quality: 94 });
      await page.locator('#sound').check();
      await play.click();
      await page.waitForFunction(() => document.querySelector('audio')!.currentTime > 2.35);
      await play.click();
      const delta = await page.evaluate(() =>
        Math.abs(
          document.querySelector('video')!.currentTime -
            document.querySelector('audio')!.currentTime,
        ),
      );
      assert(delta < 1 / 48000, String(delta));
      console.log('Pause skew', delta);
    }
  }
  for (const target of [video, audio]) {
    await target.evaluate((node) =>
      node.setAttribute('src', 'data:application/octet-stream;base64,ZmF1bHQ='),
    );
    await page.waitForFunction(() => !!document.getElementById('error')!.textContent);
    if (target === video) assert(await play.isDisabled());
    else assert((await page.locator('#sound').isDisabled()) && (await play.isEnabled()));
    await buttons.nth(0).click();
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll<HTMLMediaElement>('video,audio')).every(
        (m) => m.readyState >= 2 && !m.error,
      ),
    );
    assert((await play.isEnabled()) && (await page.locator('#sound').isEnabled()));
    assert.equal(await page.innerText('#error'), '');
  }
  assert.equal(count, 24);
  assert.deepEqual(errors, []);
  console.log('7 pairs,', count, 'cue seeks, 2 failed files and 2 recoveries');
} finally {
  await browser.close();
}
