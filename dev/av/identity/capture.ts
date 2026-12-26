// Camera and route draws are held separately from the development shots.
// The driver, UI and answer key are never passed to the search program.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomInt } from 'node:crypto';
import { type JSHandle } from 'playwright';
import { modelFor } from '../../../src/shared/vehicle-media';
import { isCar } from '../../../src/shared/fleet';
import { session, game } from '../cars/browser';
import type { studio, View } from '../cars/studio';
import { gzipSync } from 'node:zlib';

const [, , id, dest] = process.argv;
assert(isCar(id) && dest);
const model = modelFor(id);
assert(model);
const dir = join(dest, 'capture');
mkdirSync(dir, { recursive: true });
const dev = process.argv.includes('--development');
const cases: { tag: string; [key: string]: unknown }[] = [];
function store(tag: string, which: string, base64: string) {
  writeFileSync(join(dir, tag + '-' + which + '.png'), Buffer.from(base64, 'base64'));
}
await session('identity', async (open) => {
  const page = await open();
  const lab: JSHandle<Awaited<ReturnType<typeof studio>>> = await page.evaluateHandle(
    async ({ id, file, src }): ReturnType<typeof studio> =>
      (await import(src)).studio(id, file, false),
    { id, file: '/' + model.shell.path, src: '/dev/av/cars/studio.ts' },
  );
  const proof = process.argv.includes('--proof');
  for (const view of (proof ? ['level', 'lock'] : ['front', 'back', 'side']) as (
    View | 'level' | 'lock'
  )[])
    for (let i = 0; i < 2; i++) {
      const yaw = dev ? 45 : randomInt(4200, 4851) / 100;
      const pose: [number, number] = [
        (i ? 1 : -1) * (view === 'front' ? 180 - yaw : view === 'back' ? yaw : 90),
        view === 'level'
          ? i
            ? 1.9
            : 0.57
          : view === 'side' && !dev
            ? randomInt(620, 1800) / 1000
            : 0,
      ];
      const target: View = view === 'level' ? 'side' : view === 'lock' ? 'turn' : view;
      const tag = view + i;
      const image = await lab.evaluate((l, { view, pose }) => l.draw(view, pose), {
        view: target,
        pose,
      });
      const mask = await lab.evaluate((l, { view, pose }) => l.draw(view, pose, false, true), {
        view: target,
        pose,
      });
      store(tag, 'image', image);
      store(tag, 'mask', mask);
      cases.push({ tag, pose });
    }
  await lab.evaluate((l) => l.dispose());
  await page.close();
  if (proof) return;
  for (const night of [false, true])
    for (let i = 0; i < 2; i++) {
      const tag = (night ? 'night' : 'day') + i;
      const page = await open();
      const at = dev ? (i ? 3075 : 0) : i ? randomInt(3028, 3060) : randomInt(2885, 2994);
      const g = await game(page, id, at, night);
      const ticks = dev ? 342 : 2 * randomInt(137, 181),
        brake = dev ? 18 : 2 * randomInt(4, 13);
      const { picture, mask, status, data } = await g.evaluate(
        (g, { ticks, brake }) => g.chase(ticks, brake),
        { ticks, brake },
      );
      store(tag, 'image', picture);
      store(tag, 'mask', mask);
      assert(
        status.brake && status.grounded === 4 && !status.inside && status.body && data.span > 125,
      );
      const result = await g.evaluate((l) => l.finish());
      cases.push({ tag, at, ticks, brake, status, data, ...result });
      await page.close();
    }
});
writeFileSync(join(dir, 'cases.json.gz'), gzipSync(JSON.stringify({ dev, id, model, cases })));
console.log('captured', cases.length);
