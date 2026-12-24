import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { candidateRun } from '../art/served';
import { mountainOrder } from '../../src/shared/mountain-cars';
import { SETTINGS_KEY } from '../../src/settings-store';
import { verifiedSite, viewport, folder } from './site';

// The rival selector was added after the two-leg verification. Exercise only
// that shared menu and restart route against the same extracted application.
const { manifest, serve } = verifiedSite();
const server = await serve();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const collect = candidateRun(page, server.url)!;
  await page.addInitScript(
    (k) => localStorage.setItem(k, JSON.stringify({ muted: true, mix: { radio: 0 } })),
    SETTINGS_KEY,
  );
  await page.goto(server.url);
  await page.locator('.title-pass').waitFor();
  await page.keyboard.press('h');
  const rule = page.locator('.mp-rule'),
    car = page.locator('.mp-car');
  await page.getByText('업힐', { exact: true }).press('Enter');
  await page.locator('.mp-mode').selectOption('complex');
  await rule.selectOption('rival');
  await page.locator('.mp-opponent').selectOption('r32');
  const roster = await car
    .locator('option')
    .evaluateAll((items) => items.map((o) => (o as HTMLOptionElement).value));
  assert.equal(roster.length, 13);
  assert.deepEqual(roster, mountainOrder);
  for (const id of roster) {
    await car.selectOption(id);
    assert.equal(await car.inputValue(), id);
  }
  await car.selectOption('nsx');
  await rule.selectOption('trip');
  assert.equal(await car.inputValue(), 'nsx');
  assert.equal(await page.locator('.mp-opponent,.mp-mode,.mp-role').count(), 0);
  const route = page.locator('.mp-route');
  await page.locator('.mp-go').press('Enter');
  await page.locator('.mp-tip').waitFor();
  const down = await route.innerText();
  assert.match(down, /1 \/ 2.+다운힐/);
  await page.keyboard.down('w');
  await page.waitForFunction(
    () => parseFloat(document.querySelector('.mp-speed b')?.textContent ?? '0') >= 8,
  );
  await page.keyboard.up('w');
  await page.keyboard.press('r');
  await page.locator('.mp-tip').waitFor();
  assert.equal(await route.innerText(), down);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '산길 메뉴' }).press('Enter');
  assert.equal(await rule.inputValue(), 'trip');
  await rule.selectOption('solo');
  assert.equal(await page.locator('.mp-mode').inputValue(), 'full');
  assert.equal(await car.inputValue(), 'nsx');
  assert.deepEqual(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('mountain'))),
    [],
  );
  const receipt = await collect();
  assert(receipt.files['circuits/haruna.json'] && receipt.zip === manifest.zip);
  assert.deepEqual(errors, []);
  writeFileSync(
    join(folder, 'selection.json'),
    JSON.stringify({ roster, down, car: await car.inputValue(), receipt, errors }),
  );
  console.log('Rival to round trip, restart and return to solo', roster.length, down);
} finally {
  await browser.close();
  await server.close();
}
