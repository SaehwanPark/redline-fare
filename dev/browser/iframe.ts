import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import type { Browser } from 'playwright';

declare global {
  interface Window {
    observedAudioContext?: AudioContext;
  }
}

// Cross-origin embed with the same browser restrictions that can affect a hosted game.
export async function checkEmbed(browser: Browser, url: string, allowLock: boolean) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 620 } });
  await page.addInitScript(() => {
    const createGain = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () {
      window.observedAudioContext = this;
      return createGain.call(this);
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  const lockPermission = allowLock ? ' allow-pointer-lock' : '';
  const host = createServer((_, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end(
      `<link rel="icon" href="data:,"><iframe src="${url}" width="960" height="540" sandbox="allow-scripts allow-same-origin${lockPermission}" allow="gamepad 'none'; autoplay"></iframe>`,
    );
  });
  await new Promise<void>((resolve, reject) =>
    host.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  try {
    const addr = host.address();
    assert(addr && typeof addr === 'object');
    await page.goto('http://127.0.0.1:' + addr.port + '/');
  } finally {
    host.close();
  }
  const frame = page.frames().find((f) => f !== page.mainFrame());
  assert(frame);
  await frame.locator('.hud-pill').first().waitFor();
  await frame.evaluate(() => {
    document.addEventListener('pointerlockchange', () => {
      document.body.dataset.lockState = document.pointerLockElement ? 'held' : 'released';
    });
    document.addEventListener('pointerlockerror', () => {
      document.body.dataset.lockState = 'denied';
    });
  });
  const expectLock = async () =>
    frame.waitForFunction(
      (allowed) =>
        allowed
          ? !!document.pointerLockElement && document.body.dataset.lockState === 'held'
          : !document.pointerLockElement && document.body.dataset.lockState === 'denied',
      allowLock,
    );
  const expectReleased = async () =>
    frame.waitForFunction(
      (allowed) =>
        !document.pointerLockElement &&
        (!allowed || document.body.dataset.lockState === 'released'),
      allowLock,
    );
  await frame.getByRole('button', { name: 'KB', exact: true }).click();
  await frame.locator('#canvas-root canvas').click({ position: { x: 480, y: 285 } });
  await frame.waitForFunction(() => window.observedAudioContext?.state === 'running');
  await expectLock();
  await page.keyboard.press('g');
  await frame.getByRole('dialog').waitFor();
  await expectReleased();
  await frame.getByRole('button', { name: 'Close (G)', exact: true }).click();
  await frame.getByRole('dialog').waitFor({ state: 'hidden' });
  await expectLock();
  await page.keyboard.press('p');
  await frame.getByRole('button', { name: 'Resume' }).waitFor();
  await expectReleased();
  await frame.evaluate(() => window.observedAudioContext?.suspend());
  await frame.waitForFunction(() => window.observedAudioContext?.state === 'suspended');
  await frame.getByRole('button', { name: 'Resume' }).click();
  await frame.waitForFunction(() => window.observedAudioContext?.state === 'running');
  await expectLock();
  if (allowLock) {
    await frame.evaluate(() => document.exitPointerLock());
    await frame.getByText('Pointer Lock Released').waitFor();
    await frame.getByRole('button', { name: 'Resume' }).click();
    await expectLock();
  }
  await page.keyboard.down('w');
  await frame.waitForFunction(() => Number(document.querySelector('.hud-speed')?.textContent) > 5);
  await page.keyboard.up('w');
  if (allowLock) await frame.evaluate(() => document.exitPointerLock());
  else await page.keyboard.press('p');
  await frame.getByRole('button', { name: 'Use Keyboard' }).click();
  await frame.getByRole('button', { name: 'KB', exact: true }).waitFor();
  await page.keyboard.press('f');
  await frame.locator('.hud-ride-card').waitFor();
  await page.keyboard.down('w');
  await frame.waitForFunction(() => Number(document.querySelector('.hud-speed')?.textContent) > 20);
  await page.keyboard.up('w');
  assert.deepEqual(errors, []);
  console.log(
    'Cross-origin iframe:',
    allowLock ? 'lock and release,' : 'lock denied,',
    'pause, audio resume, input and keyboard fallback passed',
  );
  await page.close();
}
