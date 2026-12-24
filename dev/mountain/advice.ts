import assert from 'node:assert/strict';
import { lab } from './lab';

const { page, url, errors, close } = await lab(true);
try {
  await page.goto(url);
  await page.locator('.title-pass').waitFor();
  await page.keyboard.press('h');
  await page.locator('.mp-mode').selectOption('switchbacks');
  await page.locator('.mp-go').press('Enter');
  await page.locator('.mp-tip').waitFor();
  await page.keyboard.down('w');
  await page.locator('.mp-turn').waitFor({ timeout: 4000 });
  const table = page.locator('.mp-hud output');
  assert.match(await table.innerText(), /89\.21/);
  await page.screenshot({ path: 'artifacts/mountain/advice.png' });
  await page.keyboard.press('n');
  await page.locator('.mp-turn').waitFor({ state: 'detached', timeout: 2000 });
  await page.keyboard.press('n');
  await page.locator('.mp-turn').waitFor({ timeout: 2000 });
  await page.keyboard.up('w');
  assert.deepEqual(errors, []);
  console.log('Chrome comparison and N toggle passed');
} finally {
  await close();
}
