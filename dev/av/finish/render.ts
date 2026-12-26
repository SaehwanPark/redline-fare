import { mkdirSync, writeFileSync } from 'node:fs';
import { session } from '../cars/browser';
import type { bench, Sample } from './lab';
import type { TimeOfDay } from '../../../src/shared/phase2-types';

const [dir, ...styles] = process.argv.slice(2);
if (!dir || !styles.length) throw Error('output and studies required');
const times: TimeOfDay[] = ['midday', 'evening_rush', 'late_night'];
const samples: Sample[] = ['r32', 'nsx'];
await session('finish', async (open) => {
  for (const style of styles)
    for (const id of samples)
      for (const stage of times) {
        const page = await open();
        page.on('console', (e) => {
          if (e.type() === 'error') console.error(e.text().slice(0, 400));
        });
        const game = await page.evaluateHandle(
          async ({ src, id, stage, style }): ReturnType<typeof bench> =>
            (await import(src)).bench(id, stage, style),
          { src: '/dev/av/finish/lab.ts', id, stage, style },
        );
        const data = await game.evaluate((g) => g.study());
        const folder = dir + '/' + style + '/' + id + '/' + stage;
        mkdirSync(folder, { recursive: true });
        for (const [name, frame] of Object.entries(data))
          writeFileSync(folder + '/' + name + '.jpg', Buffer.from(frame, 'base64'));
        await game.evaluate((g) => g.close());
        await page.close();
        console.log(folder);
      }
});
