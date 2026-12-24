import { preview } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const server = await preview({
  build: { outDir: process.env.REDLINE_BUILD_DIR ?? 'dist' },
  preview: { host: '127.0.0.1', port: 4195 },
});
const gl = process.argv.includes('--gl');
const dir = 'artifacts/mountain/' + (gl ? 'gl' : 'gpu');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 250));
  });
  if (gl)
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const shot = (id: string) => page.screenshot({ path: dir + '/' + id + '.png' });
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.locator('.title-pass').waitFor();
  await shot('title');
  await page.keyboard.press('h');
  await page.locator('.mp-go').waitFor();
  await shot('menu');
  if (gl) {
    await page.getByText('업힐', { exact: true }).click();
    await page.locator('.mp-go').focus();
  }
  await page.keyboard.press('Enter');
  await page.locator('.mp-tip').waitFor({ timeout: 15000 });
  await page.keyboard.down('w');
  await page.waitForFunction(
    () => Number(document.querySelector('.mp-speed b')?.textContent?.split(' ')[0]) > 15,
  );
  await shot('road');
  await page.keyboard.up('w');
  await page.keyboard.press('r');
  await page.locator('.mp-tip').waitFor();
  await page.keyboard.press('Escape');
  await page.getByText('산길 메뉴').click();
  await page.getByText('돌아가기').click();
  await page.locator('.title-pass').waitFor();
  assert.deepEqual(errors, []);
  console.log(dir, 'drive, recover and return');
} finally {
  await browser.close();
  await server.close();
}
