import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { checkChrome, start } from './quality-run';
await checkChrome('turns', async (page, url, backend, base) => {
  const rows = [];
  for (const [gas, left] of [
    ['ArrowUp', 'ArrowLeft'],
    ['w', 'a'],
  ] as const) {
    await start(page, url);
    await page.keyboard.down(gas);
    const advance = (n: number) =>
      page.evaluate((count) => {
        window.replayKeys(Array(count).fill(''));
        return window.readTurn();
      }, n);
    let entry = await advance(30);
    while (entry.speed < 40 && entry.tick < 800) entry = await advance(1);
    console.log('entry', entry);
    assert(entry.speed >= 40 && entry.speed < 41);
    await page.keyboard.down(left);
    let exit = await advance(30);
    while (exit.yaw < 84 && exit.tick < entry.tick + 480) exit = await advance(1);
    await page.keyboard.up(left);
    exit = await advance(12);
    await page.keyboard.up(gas);
    console.log('exit', exit);
    await page.screenshot({ path: base + '-' + gas + '.png' });
    rows.push({ gas, entry, exit, outside: Math.abs(exit.z - 211.8) > 1.8 || exit.x >= -7.8 });
    assert(exit.backend.endsWith(backend));
    assert(exit.peak <= 100);
    assert.equal(exit.lowWarnings, 0);
    assert(entry.pedal > 0.45 && entry.pedal < 0.85);
  }
  await start(page, url);
  const braking = await page.evaluate(() => {
    const changes = [];
    let prev = false,
      braking = false,
      samples = 0,
      straight = 0,
      pedal70 = 0,
      pedal95 = 0;
    for (let i = 0; i < 270; i++) {
      window.replayKeys([braking ? 'S' : 'W']);
      const car = window.readTurn();
      const sample = window.readSkid();
      if (sample.hud !== sample.audio) throw Error(JSON.stringify({ car, sample }));
      if (!braking && car.speed > 65.5) {
        straight++;
        const status = document.querySelector('.hud-status-row')?.textContent;
        if (status !== '' || car.cue !== 'quiet' || sample.audio || sample.scrub)
          throw Error('Straight acceleration ' + JSON.stringify({ car, sample, status }));
        if (!pedal70 && car.speed >= 70) pedal70 = car.pedal;
        if (car.speed >= 95) pedal95 = car.pedal;
      }
      if (Math.round(car.speed) <= 65) {
        samples++;
        if (sample.hud || sample.scrub || car.cue !== 'quiet' || car.lowWarnings)
          throw Error('Unexpected low-speed feedback ' + JSON.stringify({ car, sample }));
      }
      if (sample.hud !== prev) changes.push({ ...sample, speed: car.speed, cue: car.cue });
      prev = sample.hud;
      if (car.speed >= 95) braking = true;
      if (braking && car.speed <= 30) return { changes, samples, straight, pedal70, pedal95 };
    }
    throw Error('Acceleration or braking timed out');
  });
  console.log('Braking', braking);
  assert(braking.samples > 65);
  assert(braking.straight > 40 && braking.pedal70 > 0.9 && braking.pedal70 < 0.98);
  assert.equal(braking.pedal95, 1);
  assert.deepEqual(
    braking.changes.map((s) => s.hud),
    [true, false],
  );
  assert.equal(braking.changes[0]!.cue, 'lock');
  writeFileSync(base + '.json', JSON.stringify({ rows, braking }, null, 2));
  if (!process.argv.includes('--measure-only'))
    for (const { entry, exit, outside } of rows) {
      assert(Math.abs(entry.z - 227.41) < 0.05);
      assert(!outside && !exit.sidewalk && exit.contacts === 0 && Math.abs(exit.yaw - 90) < 8);
    }
});
