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
  }
  await start(page, url);
  const changes = await page.evaluate(() => {
    const transitions = [];
    let prev = false;
    for (let i = 0; i < 120; i++) {
      window.replayKeys([i < 65 ? 'W' : '']);
      const sample = window.readSkid();
      if (sample.hud !== sample.audio) throw Error(JSON.stringify(sample));
      if (sample.hud !== prev) transitions.push(sample);
      prev = sample.hud;
    }
    return transitions;
  });
  console.log('Skid', changes);
  assert.equal(changes.length, 2);
  writeFileSync(base + '.json', JSON.stringify(rows, null, 2));
  if (!process.argv.includes('--measure-only'))
    for (const { entry, exit, outside } of rows) {
      assert(Math.abs(entry.z - 228.08) < 0.05);
      assert(!outside && !exit.sidewalk && exit.contacts === 0 && Math.abs(exit.yaw - 90) < 8);
    }
});
