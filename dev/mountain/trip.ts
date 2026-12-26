import assert from 'node:assert/strict';
import { lab } from './lab';
import type {} from './probe';
import { FIXED_DT } from '../../src/shared/types';
import { formatTime } from '../../src/shared/circuit/timing';

const { page, errors, url, close } = await lab();
const english = process.argv.includes('--en');
const probe = (distance: number) => page.evaluate((d) => window.mountDrive(d), distance);
async function checkStart(stage: string) {
  await page.locator('.mp-tip').waitFor({ timeout: 12000 });
  const { trip, speed, s, ghost } = await probe(-1000);
  assert(
    trip &&
      trip.stage === stage &&
      trip.car === 'ff_compact' &&
      trip.at === 0 &&
      speed === 0 &&
      s < 0 &&
      ghost === undefined,
    JSON.stringify({ trip, speed, s }),
  );
  return trip;
}
async function finish(stage: string) {
  const { trip, fault, done, wheels, speed } = await probe(10000);
  console.log(stage, trip, { wheels, speed, fault });
  assert(trip && trip.stage === stage && done && !fault);
  assert(Math.abs(trip.elapsed * FIXED_DT - trip.seconds) < 1e-7);
  if (stage === 'turn') assert(wheels === 4 && speed < 0.47 && trip.at > trip.end && trip.gear > 0);
  return trip;
}
try {
  if (english)
    await page.addInitScript(() => {
      localStorage.setItem('drive-lets-drive:settings:v1', JSON.stringify({ language: 'en' }));
      Object.defineProperty(navigator, 'gpu', { value: undefined });
    });
  await page.goto(url);
  await page.locator('.title-pass').waitFor();
  await page.keyboard.press('h');
  await page.locator('.mp-rule').selectOption('trip');
  await page.locator('.mp-go').press('Enter');
  await checkStart('down');
  const down = await finish('turn');
  await page.locator('.mp-next').waitFor();
  await page.keyboard.press('Escape');
  await page.getByText(english ? 'Paused' : '일시정지', { exact: true }).waitFor();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.mp-next').count(), 0);
  await page.keyboard.press('Escape');
  await page.locator('.mp-next').waitFor();
  await page.screenshot({ path: 'artifacts/mountain/turn.png' });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  const upStart = await checkStart('up');
  assert(Math.abs(upStart.total - down.elapsed) < 1e-5);
  if (english) {
    await page.keyboard.press('r');
    const fresh = await checkStart('down');
    assert.equal(fresh.total, 0);
    assert.equal(fresh.best, null);
    assert.deepEqual(errors, []);
    console.log('Turn and reset on WebGL2');
  } else {
    const up = await finish('complete');
    const sum = down.elapsed + up.elapsed;
    assert(Math.abs(sum - up.total) < 1e-5);
    assert.equal(up.best, up.total);
    const formatted = formatTime(sum * FIXED_DT);
    assert.equal(await page.locator('.mp-total').textContent(), formatted);
    await page.screenshot({ path: 'artifacts/mountain/trip.png' });
    await page.keyboard.press('r');
    const restarted = await checkStart('down');
    assert.equal(restarted.total, 0);
    assert.equal(restarted.best, up.total);
    await page.keyboard.press('Escape');
    await page.getByText(english ? 'Menu' : '산길 메뉴').press('Enter');
    await page.locator('.mp-rule').waitFor();
    assert.equal(await page.locator('.mp-rule').inputValue(), 'trip');
    assert.deepEqual(errors, []);
    console.log('total ticks and time', sum, formatted);
  }
} finally {
  await close();
}
