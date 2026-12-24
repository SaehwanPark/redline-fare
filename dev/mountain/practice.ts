import assert from 'node:assert/strict';
import { lab } from './lab';
import type {} from './probe';

const { page, errors, url, close } = await lab();
async function enter(mode: string, up = false) {
  await page.goto(url);
  await page.locator('.title-pass').waitFor();
  await page.keyboard.press('h');
  if (up) await page.getByText('업힐', { exact: true }).click();
  await page.locator('.mp-mode').selectOption(mode);
  await page.locator('.mp-go').press('Enter');
  await page.locator('.mp-tip').waitFor();
}
try {
  for (const up of [false, true]) {
    await enter(up ? 'switchbacks' : 'entry', up);
    const first = await page.evaluate(() => window.mountDrive(5));
    console.log(up, first);
    assert(first.entry && first.wheels === 4 && !first.fault);
    await page.keyboard.press('r');
    const second = await page.evaluate(() => window.mountDrive(5));
    assert.deepEqual(second, first);
  }
  await enter('full');
  // Simulate a reload before the IndexedDB open callback runs.
  await page.evaluate("Object.defineProperty(indexedDB, 'open', { value: () => ({}) })");
  const record = await page.evaluate(() => window.mountDrive(10000));
  assert(record.valid === 1 && record.best && record.done);

  await enter('full');
  const loaded = await page.evaluate(() => window.mountDrive(100));

  assert.equal(loaded.ghost, record.best);
  assert.equal(loaded.best, record.best);
  assert.equal(
    await page.evaluate(() => Object.keys(sessionStorage).some((k) => k.includes(':mountain:'))),
    false,
  );
  await enter('full');
  assert.equal((await page.evaluate(() => window.mountDrive(10))).ghost, record.best);
  console.log('restored', loaded.ghost);
  await page.keyboard.press('g');
  assert.equal((await page.evaluate(() => window.mountDrive(110))).ghost, undefined);
  assert.deepEqual(errors, []);
} finally {
  await close();
}
